"use client";
import { useState } from "react";
import { useClientSWR } from "./_lib/client-cache";
import { useZhaoXiLocale, type ZhaoXiLocale } from "@zhaoxi/i18n";
import { formatMoney } from "./_lib/admin-copy";
import { Badge, Button, Drawer, DrawerSection, Field, FormGrid, InlineStatus } from "./_components/panel-kit";
import { SkeletonRows } from "./_components/ui";

type Mode = "percentage" | "fixed_per_order" | "hybrid";
type Policy = { id: string; organizationId: string | null; mode: Mode; percentageBps: number; fixedPerOrder: number | string; enabled: boolean };

const vi = {
  title: "Mức phí nền tảng",
  sub: "Phần ZhaoXi thu trên doanh thu món của nhà hàng. Chỉ áp dụng cho kỳ đối soát tạo sau khi lưu.",
  current: "Đang áp dụng",
  none: "Chưa đặt mức phí nào.",
  global: "Tất cả nhà hàng",
  set: "Đặt mức phí",
  scope: "Áp dụng cho",
  mode: "Cách tính",
  percentage: "Theo % doanh thu món",
  fixed_per_order: "Cố định mỗi đơn",
  hybrid: "% + cố định mỗi đơn",
  rate: "Tỷ lệ (%)",
  perOrder: "Phí mỗi đơn (₫)",
  perOrderUnit: "{v}/đơn",
  enabled: "Bật thu phí",
  on: "Đang thu",
  off: "Tạm tắt",
  note: "Ghi chú (không bắt buộc)",
  save: "Lưu mức phí",
  saved: "Đã lưu",
  failed: "Không lưu được, thử lại sau.",
};
type Copy = typeof vi;
const C: Record<ZhaoXiLocale, Copy> = {
  "vi-VN": vi,
  "zh-CN": { title: "平台费率", sub: "从餐厅餐品收入中收取的平台费。只影响保存后新建的结算单。", current: "当前生效", none: "尚未设置费率。", global: "全部餐厅", set: "设置费率", scope: "适用范围", mode: "计费方式", percentage: "按餐品收入百分比", fixed_per_order: "每单固定", hybrid: "百分比 + 每单固定", rate: "费率 (%)", perOrder: "每单费用 (₫)", perOrderUnit: "{v}/单", enabled: "启用收费", on: "收费中", off: "已关闭", note: "备注（可选）", save: "保存费率", saved: "已保存", failed: "保存失败，请稍后重试。" },
  "zh-TW": { title: "平台費率", sub: "從餐廳餐點收入中收取的平台費。只影響儲存後新建的結算單。", current: "目前生效", none: "尚未設定費率。", global: "全部餐廳", set: "設定費率", scope: "適用範圍", mode: "計費方式", percentage: "按餐點收入百分比", fixed_per_order: "每單固定", hybrid: "百分比 + 每單固定", rate: "費率 (%)", perOrder: "每單費用 (₫)", perOrderUnit: "{v}/單", enabled: "啟用收費", on: "收費中", off: "已關閉", note: "備註（選填）", save: "儲存費率", saved: "已儲存", failed: "儲存失敗，請稍後重試。" },
  "en-US": { title: "Platform fee", sub: "ZhaoXi's share of each restaurant's food revenue. Applies to settlements created after saving.", current: "In effect", none: "No fee set yet.", global: "All restaurants", set: "Set a fee", scope: "Applies to", mode: "Charging mode", percentage: "% of food revenue", fixed_per_order: "Fixed per order", hybrid: "% + fixed per order", rate: "Rate (%)", perOrder: "Fee per order (₫)", perOrderUnit: "{v}/order", enabled: "Charge the fee", on: "Charging", off: "Off", note: "Note (optional)", save: "Save fee", saved: "Saved", failed: "Could not save, try again later." },
};

async function loadPolicies(): Promise<Policy[]> {
  const r = await fetch("/api/admin-commission-policies", { cache: "no-store" });
  const j = await r.json().catch(() => null);
  return j?.ok ? (j.data as Policy[]) : [];
}

/** Fee rules for restaurant settlements, edited in a side panel opened from the settlement screen. */
export default function CommissionPolicyPanel({ open, onClose, organizations = [] }: { open: boolean; onClose: () => void; organizations?: Array<{ id: string; name: string }> }) {
  const { locale } = useZhaoXiLocale();
  const t = C[locale] ?? vi;
  const [org, setOrg] = useState("");
  const [mode, setMode] = useState<Mode>("percentage");
  const [pct, setPct] = useState("0");
  const [fixed, setFixed] = useState("0");
  const [enabled, setEnabled] = useState(true);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<boolean | null>(null);

  const policies = useClientSWR<Policy[]>(open ? "admin-commission-policies" : null, loadPolicies, { ttlMs: 10000 });
  const rows = policies.data;
  const load = () => policies.revalidate();

  /** Picking a scope pre-fills the form with the rule already in force there. */
  function pickScope(id: string) {
    setOrg(id);
    const p = rows?.find((x) => (x.organizationId ?? "") === id);
    if (p) {
      setMode(p.mode);
      setPct(String(p.percentageBps / 100));
      setFixed(String(Number(p.fixedPerOrder) || 0));
      setEnabled(p.enabled);
    }
  }

  async function save() {
    setSaving(true);
    setResult(null);
    try {
      const r = await fetch("/api/admin-commission-policies", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ organizationId: org || null, mode, percentageBps: Math.round(Number(pct || 0) * 100), fixedPerOrder: Number(fixed || 0), enabled, note }),
      });
      const j = await r.json().catch(() => null);
      setResult(Boolean(r.ok && j?.ok !== false));
      await load();
    } catch {
      setResult(false);
    } finally {
      setSaving(false);
    }
  }

  const orgName = (id: string | null) => (id ? organizations.find((o) => o.id === id)?.name || "—" : t.global);
  const describe = (p: Policy) =>
    [
      p.mode !== "fixed_per_order" && `${(p.percentageBps / 100).toLocaleString(locale, { maximumFractionDigits: 2 })}%`,
      p.mode !== "percentage" && t.perOrderUnit.replace("{v}", formatMoney(Number(p.fixedPerOrder) || 0, locale)),
    ]
      .filter(Boolean)
      .join(" + ");

  return (
    <Drawer
      open={open}
      onClose={() => { setResult(null); onClose(); }}
      title={t.title}
      subtitle={t.sub}
      footer={
        <>
          {result !== null && <InlineStatus tone={result ? "ok" : "error"}>{result ? t.saved : t.failed}</InlineStatus>}
          <span className="zx-grow" />
          <Button tone="primary" disabled={saving} onClick={() => void save()}>{t.save}</Button>
        </>
      }
    >
      <DrawerSection title={t.current}>
        {rows === null ? (
          <SkeletonRows rows={2} height={36} />
        ) : rows.length === 0 ? (
          <p className="zx-muted" style={{ margin: 0 }}>{t.none}</p>
        ) : (
          <ul className="zx-rows">
            {rows.map((p) => (
              <li key={p.id}>
                <span><b>{orgName(p.organizationId)}</b><br /><span className="zx-muted">{describe(p)}</span></span>
                <Badge tone={p.enabled ? "green" : "grey"}>{p.enabled ? t.on : t.off}</Badge>
              </li>
            ))}
          </ul>
        )}
      </DrawerSection>
      <DrawerSection title={t.set}>
        <FormGrid>
          <Field label={t.scope} wide>
            <select value={org} onChange={(e) => pickScope(e.target.value)}>
              <option value="">{t.global}</option>
              {organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </Field>
          <Field label={t.mode} wide>
            <select value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
              <option value="percentage">{t.percentage}</option>
              <option value="fixed_per_order">{t.fixed_per_order}</option>
              <option value="hybrid">{t.hybrid}</option>
            </select>
          </Field>
          {mode !== "fixed_per_order" && <Field label={t.rate}><input type="number" min="0" max="100" step=".01" value={pct} onChange={(e) => setPct(e.target.value)} /></Field>}
          {mode !== "percentage" && <Field label={t.perOrder}><input type="number" min="0" value={fixed} onChange={(e) => setFixed(e.target.value)} /></Field>}
          <Field label={t.note} wide><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        </FormGrid>
        <label className="zx-check"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> {t.enabled}</label>
      </DrawerSection>
    </Drawer>
  );
}
