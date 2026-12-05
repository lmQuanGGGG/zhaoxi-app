"use client";
import { useState } from "react";
import { useClientSWR } from "./_lib/client-cache";
import { useZhaoXiLocale, type ZhaoXiLocale } from "@zhaoxi/i18n";
import { formatMoney } from "./_lib/admin-copy";
import { Badge, Button, DataTable, Drawer, DrawerSection, Field, FormGrid, InlineStatus, Notice, type Column } from "./_components/panel-kit";
import { SkeletonRows } from "./_components/ui";

type Mode = "percentage" | "fixed" | "hybrid";
type Policy = { enabled: boolean; mode: Mode; percentageBps: number; fixedPerBooking: number; minimumFee: number; maximumFee: number; note?: string };
type Entry = { requestId: string; requestCode: string; stage: string; quotedAmount: number; platformFee: number; feeStatus: string; confirmedAt: string | null; completedAt: string | null };
export type TravelFeeRow = {
  organization: { id: string; name: string };
  policy: Policy;
  ledger: { entries: Entry[]; summary: { bookingCount: number; platformFeeDue: number; platformFeePaid: number } };
};

const vi = {
  title: "Phí nền tảng du lịch",
  sub: "Khách trả tiền thẳng cho đối tác; ZhaoXi chỉ thu phí sử dụng nền tảng trên mỗi booking.",
  partner: "Đối tác",
  none: "Chưa có đối tác du lịch nào bật phí hoặc có booking.",
  mode: "Cách tính",
  percentage: "Theo % giá trị booking",
  fixed: "Cố định mỗi booking",
  hybrid: "% + cố định mỗi booking",
  rate: "Tỷ lệ (%)",
  fixedFee: "Phí mỗi booking (₫)",
  min: "Phí tối thiểu (₫)",
  max: "Phí tối đa (₫)",
  maxHint: "Để 0 nếu không giới hạn",
  enable: "Bật thu phí",
  save: "Lưu mức phí",
  saved: "Đã lưu",
  failed: "Không thực hiện được, thử lại sau.",
  due: "Cần thu",
  paid: "Đã thu",
  dueList: "Phí chưa thu",
  noDue: "Không có khoản phí nào đang chờ thu.",
  booking: "Booking",
  value: "Giá trị",
  fee: "Phí",
  markPaid: "Đã thu",
};
type Copy = typeof vi;
const zhCN: Copy = {
  title: "旅游平台费", sub: "客户直接付款给合作伙伴；ZhaoXi 只按每笔预约收取平台使用费。", partner: "合作伙伴", none: "还没有开启收费或有预约的旅游合作伙伴。",
  mode: "计费方式", percentage: "按预约金额百分比", fixed: "每笔预约固定", hybrid: "百分比 + 每笔固定", rate: "费率 (%)", fixedFee: "每笔费用 (₫)", min: "最低费用 (₫)", max: "最高费用 (₫)", maxHint: "填 0 表示不设上限",
  enable: "启用收费", save: "保存费率", saved: "已保存", failed: "操作失败，请稍后重试。", due: "待收", paid: "已收", dueList: "未收费用", noDue: "没有待收的费用。", booking: "预约", value: "金额", fee: "费用", markPaid: "已收",
};
const C: Record<ZhaoXiLocale, Copy> = {
  "vi-VN": vi,
  "zh-CN": zhCN,
  "zh-TW": { ...zhCN, title: "旅遊平台費", sub: "客戶直接付款給合作夥伴；ZhaoXi 只按每筆預約收取平台使用費。", partner: "合作夥伴", none: "還沒有開啟收費或有預約的旅遊合作夥伴。", mode: "計費方式", percentage: "按預約金額百分比", fixed: "每筆預約固定", hybrid: "百分比 + 每筆固定", fixedFee: "每筆費用 (₫)", min: "最低費用 (₫)", max: "最高費用 (₫)", maxHint: "填 0 表示不設上限", enable: "啟用收費", save: "儲存費率", saved: "已儲存", failed: "操作失敗，請稍後重試。", dueList: "未收費用", noDue: "沒有待收的費用。", booking: "預約", value: "金額", fee: "費用" },
  "en-US": {
    title: "Travel platform fee", sub: "Customers pay partners directly; ZhaoXi only charges a platform fee per booking.", partner: "Partner", none: "No travel partner charges a fee or has bookings yet.",
    mode: "Charging mode", percentage: "% of booking value", fixed: "Fixed per booking", hybrid: "% + fixed per booking", rate: "Rate (%)", fixedFee: "Fee per booking (₫)", min: "Minimum fee (₫)", max: "Maximum fee (₫)", maxHint: "0 means no cap",
    enable: "Charge the fee", save: "Save fee", saved: "Saved", failed: "That did not work, try again later.", due: "Due", paid: "Collected", dueList: "Fees not collected yet", noDue: "No fees waiting to be collected.", booking: "Booking", value: "Value", fee: "Fee", markPaid: "Collected",
  },
};

/** Loads the travel fee overview; shared by the screen's KPI and the drawer below. */
async function loadFees(): Promise<TravelFeeRow[]> {
  const r = await fetch("/api/admin-travel-fees", { cache: "no-store" });
  const j = await r.json().catch(() => null);
  return j?.ok ? (j.data as TravelFeeRow[]) : [];
}
export function useTravelFees() {
  const fees = useClientSWR<TravelFeeRow[]>("admin-travel-fees", loadFees, { ttlMs: 30000 });
  return { rows: fees.data, reload: async () => { await fees.revalidate(); } };
}

/** Per-partner platform fee rules and the fees still to collect, in a side panel opened from the travel screen. */
export default function TravelPlatformFeePanel({ open, onClose, rows, reload }: { open: boolean; onClose: () => void; rows: TravelFeeRow[] | null; reload: () => Promise<void> }) {
  const { locale } = useZhaoXiLocale();
  const t = C[locale] ?? vi;
  const [orgId, setOrgId] = useState("");
  const [draft, setDraft] = useState<Policy | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<boolean | null>(null);
  const current = rows?.find((x) => x.organization.id === orgId) ?? rows?.[0] ?? null;
  const policy = draft ?? current?.policy ?? null;
  const set = (patch: Partial<Policy>) => policy && setDraft({ ...policy, ...patch });

  async function send(url: string, body: unknown) {
    setBusy(true);
    setResult(null);
    try {
      const r = await fetch(url, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => null);
      if (!r.ok || j?.ok === false) throw new Error();
      setResult(true);
      setDraft(null);
      await reload();
    } catch {
      setResult(false);
    } finally {
      setBusy(false);
    }
  }

  const due = (current?.ledger.entries ?? []).filter((e) => e.feeStatus === "due");
  const dateOf = (e: Entry) => {
    const at = e.completedAt || e.confirmedAt;
    return at ? new Date(at).toLocaleDateString(locale) : t.booking;
  };
  const dueColumns: Column<Entry>[] = [
    { key: "date", header: t.booking, label: t.booking, primary: true, sortValue: (e) => e.completedAt || e.confirmedAt || "", render: (e) => dateOf(e) },
    { key: "value", header: t.value, label: t.value, align: "end", sortValue: (e) => e.quotedAmount, render: (e) => formatMoney(e.quotedAmount, locale) },
    { key: "fee", header: t.fee, label: t.fee, align: "end", sortValue: (e) => e.platformFee, render: (e) => <b>{formatMoney(e.platformFee, locale)}</b> },
  ];

  return (
    <Drawer
      open={open}
      wide
      onClose={() => { setResult(null); setDraft(null); onClose(); }}
      title={t.title}
      subtitle={t.sub}
      footer={current && (
        <>
          {result !== null && <InlineStatus tone={result ? "ok" : "error"}>{result ? t.saved : t.failed}</InlineStatus>}
          <span className="zx-grow" />
          <Button tone="primary" disabled={busy || !draft} onClick={() => policy && void send(`/api/admin-travel-fees/${current.organization.id}`, policy)}>{t.save}</Button>
        </>
      )}
    >
      {rows === null ? (
        <SkeletonRows rows={3} height={40} />
      ) : !current || !policy ? (
        <Notice tone="blue">{t.none}</Notice>
      ) : (
        <>
          <Field label={t.partner}>
            <select value={current.organization.id} onChange={(e) => { setOrgId(e.target.value); setDraft(null); setResult(null); }}>
              {rows.map((x) => <option key={x.organization.id} value={x.organization.id}>{x.organization.name}</option>)}
            </select>
          </Field>
          <DrawerSection title={t.mode} aside={<Badge tone={policy.enabled ? "green" : "grey"}>{policy.enabled ? t.enable : "—"}</Badge>}>
            <FormGrid>
              <Field label={t.mode} wide>
                <select value={policy.mode} onChange={(e) => set({ mode: e.target.value as Mode })}>
                  <option value="percentage">{t.percentage}</option>
                  <option value="fixed">{t.fixed}</option>
                  <option value="hybrid">{t.hybrid}</option>
                </select>
              </Field>
              {policy.mode !== "fixed" && <Field label={t.rate}><input type="number" min="0" max="100" step=".01" value={policy.percentageBps / 100} onChange={(e) => set({ percentageBps: Math.round(Number(e.target.value || 0) * 100) })} /></Field>}
              {policy.mode !== "percentage" && <Field label={t.fixedFee}><input type="number" min="0" value={policy.fixedPerBooking} onChange={(e) => set({ fixedPerBooking: Number(e.target.value || 0) })} /></Field>}
              <Field label={t.min}><input type="number" min="0" value={policy.minimumFee} onChange={(e) => set({ minimumFee: Number(e.target.value || 0) })} /></Field>
              <Field label={t.max} hint={t.maxHint}><input type="number" min="0" value={policy.maximumFee} onChange={(e) => set({ maximumFee: Number(e.target.value || 0) })} /></Field>
            </FormGrid>
            <label className="zx-check"><input type="checkbox" checked={policy.enabled} onChange={(e) => set({ enabled: e.target.checked })} /> {t.enable}</label>
          </DrawerSection>
          <DrawerSection title={t.dueList} aside={<span className="zx-muted">{t.due} <b>{formatMoney(current.ledger.summary.platformFeeDue, locale)}</b> · {t.paid} <b>{formatMoney(current.ledger.summary.platformFeePaid, locale)}</b></span>}>
            <div className="zx-table--plain">
              <DataTable
                rows={due}
                columns={dueColumns}
                rowKey={(e) => e.requestId}
                initialSort={{ key: "date", dir: "asc" }}
                emptyMessage={t.noDue}
                emptyIcon="wallet"
                rowActions={(e) => <Button size="sm" tone="primary" disabled={busy} onClick={() => void send(`/api/admin-travel-fees/bookings/${e.requestId}`, { action: "paid" })}>{t.markPaid}</Button>}
              />
            </div>
          </DrawerSection>
        </>
      )}
    </Drawer>
  );
}
