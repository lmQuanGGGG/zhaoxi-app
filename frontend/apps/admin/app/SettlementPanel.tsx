"use client";
import { useCallback, useMemo, useState } from "react";
import { useZhaoXiLocale, type ZhaoXiLocale } from "@zhaoxi/i18n";
import { useClientSWR } from "./_lib/client-cache";
import { formatMoney, formatNumber } from "./_lib/admin-copy";
import CommissionPolicyPanel from "./CommissionPolicyPanel";
import {
  Badge,
  Button,
  CellTitle,
  DataTable,
  DetailList,
  Drawer,
  DrawerSection,
  Field,
  FilterBar,
  FilterSelect,
  FormGrid,
  InlineStatus,
  KpiRow,
  Page,
  PageHeader,
  RefreshButton,
  matchesQuery,
  type BadgeTone,
  type Column,
} from "./_components/panel-kit";
import { SkeletonRows } from "./_components/ui";

type Status = "draft" | "ready" | "confirmed" | "paid";
type Stage = "open" | Status;
type Money = { orderCount: number; foodRevenue: number; deliverySubsidy: number; customerPaid: number; partnerPayable: number; platformCommission?: number };
type Settlement = Money & { id: string; status: Status; periodStart: string; periodEnd: string; platformCommission: number; adjustments: number };
type Row = { organization: { id: string; name: string }; preview: Money; settlements?: Settlement[] };
type OrderLine = { requestId: string; requestCode: string; foodRevenue: number; promotionDiscount: number; couponDiscount: number; deliverySubsidy: number; customerPaid: number };
type Detail = Settlement & {
  commissionPolicy?: { enabled: boolean; percentageBps: number; fixedPerOrder: number };
  orders: OrderLine[];
  adjustmentEntries: Array<{ id: string; amount: number; reason: string; createdAt: string }>;
  paymentHistory: Array<{ id: string; action: string; createdAt: string }>;
};

const vi = {
  title: "Đối soát nhà hàng",
  purpose: "Chốt kỳ, xác nhận số tiền và đánh dấu đã trả cho từng nhà hàng.",
  fees: "Mức phí nền tảng",
  open: "Chưa chốt kỳ",
  openNote: "Có đơn trong 30 ngày qua",
  inProgress: "Đang chốt",
  inProgressNote: "Bản nháp hoặc chờ xác nhận",
  toPay: "Chờ trả tiền",
  toPayAmount: "Số tiền chờ trả",
  draft: "Bản nháp",
  ready: "Chờ xác nhận",
  confirmed: "Đã xác nhận",
  paid: "Đã trả",
  search: "Tìm nhà hàng",
  allStatus: "Mọi trạng thái",
  status: "Trạng thái",
  restaurant: "Nhà hàng",
  period: "Kỳ",
  last30: "30 ngày gần nhất",
  orders: "Đơn",
  food: "Doanh thu món",
  fee: "Phí ZhaoXi",
  payable: "Phải trả",
  empty: "Chưa có nhà hàng nào cần đối soát.",
  create: "Tạo kỳ",
  markReady: "Sẵn sàng",
  confirm: "Xác nhận",
  markPaid: "Đã trả tiền",
  reopen: "Mở lại",
  detail: "Chi tiết",
  export: "Tải CSV",
  summary: "Tổng kỳ",
  subsidy: "Trợ giá giao hàng",
  customer: "Khách đã trả",
  adjustments: "Điều chỉnh",
  feeRule: "Mức phí kỳ này",
  feeOff: "không thu phí",
  perOrder: "{v}/đơn",
  addAdjust: "Thêm điều chỉnh",
  amount: "Số tiền (+ cộng / − trừ)",
  reason: "Lý do",
  add: "Thêm",
  ledger: "Đơn trong kỳ",
  orderCode: "Mã đơn",
  promo: "Khuyến mãi",
  coupon: "Mã giảm giá",
  history: "Lịch sử",
  noHistory: "Chưa có thao tác nào.",
  act_create: "Tạo kỳ",
  act_adjustment: "Thêm điều chỉnh",
  act_ready: "Đánh dấu sẵn sàng",
  act_confirm: "Xác nhận",
  act_paid: "Đánh dấu đã trả",
  act_reopen: "Mở lại",
  act_other: "Cập nhật",
  failed: "Không thực hiện được, thử lại sau.",
  done: "Đã cập nhật",
};
type Copy = typeof vi;
const C: Record<ZhaoXiLocale, Copy> = {
  "vi-VN": vi,
  "zh-CN": {
    title: "餐厅结算", purpose: "为每家餐厅结账、确认金额并标记已付款。", fees: "平台费率",
    open: "未结算", openNote: "近 30 天有订单", inProgress: "结算中", inProgressNote: "草稿或待确认", toPay: "待付款", toPayAmount: "待付金额",
    draft: "草稿", ready: "待确认", confirmed: "已确认", paid: "已付款",
    search: "搜索餐厅", allStatus: "全部状态", status: "状态", restaurant: "餐厅", period: "账期", last30: "近 30 天", orders: "订单", food: "餐品收入", fee: "平台费", payable: "应付", empty: "暂无需要结算的餐厅。",
    create: "创建账期", markReady: "准备好", confirm: "确认", markPaid: "已付款", reopen: "重新打开", detail: "详情", export: "下载 CSV",
    summary: "本期合计", subsidy: "配送补贴", customer: "客户实付", adjustments: "调整", feeRule: "本期费率", feeOff: "不收费", perOrder: "{v}/单",
    addAdjust: "添加调整", amount: "金额（+ 增加 / − 扣减）", reason: "原因", add: "添加", ledger: "本期订单", orderCode: "订单号", promo: "促销", coupon: "优惠券",
    history: "记录", noHistory: "暂无操作。", act_create: "创建账期", act_adjustment: "添加调整", act_ready: "标记准备好", act_confirm: "确认", act_paid: "标记已付款", act_reopen: "重新打开", act_other: "更新",
    failed: "操作失败，请稍后重试。", done: "已更新",
  },
  "zh-TW": {
    title: "餐廳結算", purpose: "為每家餐廳結帳、確認金額並標記已付款。", fees: "平台費率",
    open: "未結算", openNote: "近 30 天有訂單", inProgress: "結算中", inProgressNote: "草稿或待確認", toPay: "待付款", toPayAmount: "待付金額",
    draft: "草稿", ready: "待確認", confirmed: "已確認", paid: "已付款",
    search: "搜尋餐廳", allStatus: "全部狀態", status: "狀態", restaurant: "餐廳", period: "帳期", last30: "近 30 天", orders: "訂單", food: "餐點收入", fee: "平台費", payable: "應付", empty: "暫無需要結算的餐廳。",
    create: "建立帳期", markReady: "準備好", confirm: "確認", markPaid: "已付款", reopen: "重新開啟", detail: "詳情", export: "下載 CSV",
    summary: "本期合計", subsidy: "配送補貼", customer: "客戶實付", adjustments: "調整", feeRule: "本期費率", feeOff: "不收費", perOrder: "{v}/單",
    addAdjust: "新增調整", amount: "金額（+ 增加 / − 扣減）", reason: "原因", add: "新增", ledger: "本期訂單", orderCode: "訂單號", promo: "促銷", coupon: "優惠券",
    history: "紀錄", noHistory: "暫無操作。", act_create: "建立帳期", act_adjustment: "新增調整", act_ready: "標記準備好", act_confirm: "確認", act_paid: "標記已付款", act_reopen: "重新開啟", act_other: "更新",
    failed: "操作失敗，請稍後重試。", done: "已更新",
  },
  "en-US": {
    title: "Restaurant settlements", purpose: "Close a period, confirm the amount and mark it paid for each restaurant.", fees: "Platform fee",
    open: "Not settled", openNote: "Had orders in the last 30 days", inProgress: "Being settled", inProgressNote: "Draft or awaiting confirmation", toPay: "To pay", toPayAmount: "Amount to pay",
    draft: "Draft", ready: "Awaiting confirmation", confirmed: "Confirmed", paid: "Paid",
    search: "Search restaurants", allStatus: "All statuses", status: "Status", restaurant: "Restaurant", period: "Period", last30: "Last 30 days", orders: "Orders", food: "Food revenue", fee: "ZhaoXi fee", payable: "Payable", empty: "No restaurant to settle yet.",
    create: "Create period", markReady: "Mark ready", confirm: "Confirm", markPaid: "Mark paid", reopen: "Reopen", detail: "Details", export: "Download CSV",
    summary: "Period totals", subsidy: "Delivery subsidy", customer: "Customers paid", adjustments: "Adjustments", feeRule: "Fee this period", feeOff: "no fee", perOrder: "{v}/order",
    addAdjust: "Add an adjustment", amount: "Amount (+ add / − deduct)", reason: "Reason", add: "Add", ledger: "Orders in this period", orderCode: "Order no.", promo: "Promotion", coupon: "Coupon",
    history: "History", noHistory: "Nothing done yet.", act_create: "Period created", act_adjustment: "Adjustment added", act_ready: "Marked ready", act_confirm: "Confirmed", act_paid: "Marked paid", act_reopen: "Reopened", act_other: "Updated",
    failed: "That did not work, try again later.", done: "Updated",
  },
};

const TONE: Record<Stage, BadgeTone> = { open: "grey", draft: "amber", ready: "blue", confirmed: "violet", paid: "green" };
const latest = (r: Row): Settlement | undefined => r.settlements?.[0];
const stageOf = (r: Row): Stage => latest(r)?.status ?? "open";
const amounts = (r: Row): Money => latest(r) ?? r.preview;

async function loadRows(): Promise<Row[]> {
  const r = await fetch("/api/admin-settlements", { cache: "no-store" });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.ok) throw new Error(j?.error?.code || `HTTP_${r.status}`);
  return j.data as Row[];
}
async function send(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (!r.ok || j?.ok === false) throw new Error(j?.error?.code || `HTTP_${r.status}`);
  return j?.data;
}

export default function SettlementPanel() {
  const { locale } = useZhaoXiLocale();
  const t = C[locale] ?? vi;
  const list = useClientSWR<Row[]>("admin-settlements", loadRows, { ttlMs: 20000 });
  const all = useMemo(() => list.data ?? [], [list.data]);
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState<"all" | Stage | "working">("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [feesOpen, setFeesOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const money = (v: number) => formatMoney(v || 0, locale);
  const dateFmt = new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit" });
  const periodText = (s?: Settlement) => (s ? `${dateFmt.format(new Date(s.periodStart))} – ${dateFmt.format(new Date(s.periodEnd))}` : t.last30);

  const stats = useMemo(() => {
    let open = 0, working = 0, toPay = 0, toPayAmount = 0;
    for (const r of all) {
      const s = stageOf(r);
      if (s === "open" && r.preview.orderCount > 0) open += 1;
      if (s === "draft" || s === "ready") working += 1;
      if (s === "confirmed") { toPay += 1; toPayAmount += latest(r)?.partnerPayable ?? 0; }
    }
    return { open, working, toPay, toPayAmount };
  }, [all]);
  const rows = useMemo(
    () => all.filter((r) => {
      const s = stageOf(r);
      if (stage === "working" ? s !== "draft" && s !== "ready" : stage !== "all" && s !== stage) return false;
      return matchesQuery(query, r.organization.name);
    }),
    [all, stage, query],
  );
  const toggle = (s: typeof stage) => setStage((cur) => (cur === s ? "all" : s));

  async function step(r: Row) {
    const s = latest(r);
    setBusy(r.organization.id);
    try {
      if (!s) await send("/api/admin-settlements", "POST", { organizationId: r.organization.id });
      else if (s.status === "draft") await send(`/api/admin-settlements/${s.id}`, "PATCH", { action: "ready" });
      else if (s.status === "ready") await send(`/api/admin-settlements/${s.id}`, "PATCH", { action: "confirm" });
      else if (s.status === "confirmed") await send(`/api/admin-settlements/${s.id}`, "PATCH", { action: "paid" });
      await list.revalidate();
    } catch {
      window.alert(t.failed);
    } finally {
      setBusy("");
    }
  }
  const nextLabel = (r: Row) => {
    const s = latest(r)?.status;
    return !s ? t.create : s === "draft" ? t.markReady : s === "ready" ? t.confirm : s === "confirmed" ? t.markPaid : null;
  };

  const columns: Column<Row>[] = [
    { key: "name", header: t.restaurant, label: t.restaurant, primary: true, sortValue: (r) => r.organization.name, render: (r) => <CellTitle title={r.organization.name} sub={periodText(latest(r))} /> },
    { key: "status", header: t.status, label: t.status, sortValue: (r) => stageOf(r), render: (r) => <Badge tone={TONE[stageOf(r)]}>{t[stageOf(r)]}</Badge> },
    { key: "orders", header: t.orders, label: t.orders, align: "end", sortValue: (r) => amounts(r).orderCount, render: (r) => formatNumber(amounts(r).orderCount, locale) },
    { key: "food", header: t.food, label: t.food, align: "end", hideOnPhone: true, sortValue: (r) => amounts(r).foodRevenue, render: (r) => <span className="zx-num">{money(amounts(r).foodRevenue)}</span> },
    { key: "fee", header: t.fee, label: t.fee, align: "end", hideOnPhone: true, sortValue: (r) => latest(r)?.platformCommission ?? null, render: (r) => { const s = latest(r); return s ? <span className="zx-num">{money(s.platformCommission)}</span> : <span className="zx-muted">—</span>; } },
    { key: "payable", header: t.payable, label: t.payable, align: "end", sortValue: (r) => amounts(r).partnerPayable, render: (r) => <b className="zx-num">{money(amounts(r).partnerPayable)}</b> },
  ];

  const selectedRow = all.find((r) => r.organization.id === selected) ?? null;
  return (
    <Page>
      <PageHeader
        icon="wallet"
        title={t.title}
        purpose={t.purpose}
        aside={<><Button tone="secondary" onClick={() => setFeesOpen(true)}>{t.fees}</Button><RefreshButton onClick={() => void list.revalidate()} busy={list.loading} /></>}
      />
      <KpiRow
        items={[
          { icon: "clipboard", label: t.open, value: stats.open, note: t.openNote, onClick: () => toggle("open"), active: stage === "open" },
          { icon: "hourglass", label: t.inProgress, value: stats.working, note: t.inProgressNote, onClick: () => toggle("working"), active: stage === "working" },
          { icon: "attention", label: t.toPay, value: stats.toPay, alert: stats.toPay > 0, onClick: () => toggle("confirmed"), active: stage === "confirmed" },
          { icon: "wallet", label: t.toPayAmount, value: money(stats.toPayAmount) },
        ]}
      />
      <FilterBar query={query} onQuery={setQuery} placeholder={t.search} count={rows.length} total={all.length} onClear={query || stage !== "all" ? () => { setQuery(""); setStage("all"); } : undefined}>
        <FilterSelect
          label={t.status}
          value={stage}
          onChange={setStage}
          options={[
            { value: "all", label: t.allStatus },
            { value: "open", label: t.open },
            { value: "draft", label: t.draft },
            { value: "ready", label: t.ready },
            { value: "confirmed", label: t.confirmed },
            { value: "paid", label: t.paid },
          ]}
        />
      </FilterBar>
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(r) => r.organization.id}
        onRowClick={(r) => latest(r) && setSelected(r.organization.id)}
        selectedKey={selected}
        rowActions={(r) => {
          const label = nextLabel(r);
          return (
            <>
              {latest(r) && <Button tone="quiet" size="sm" onClick={() => setSelected(r.organization.id)}>{t.detail}</Button>}
              {label && <Button tone={latest(r)?.status === "confirmed" ? "primary" : "secondary"} size="sm" disabled={busy === r.organization.id} onClick={() => void step(r)}>{label}</Button>}
            </>
          );
        }}
        initialSort={{ key: "payable", dir: "desc" }}
        loading={list.loading}
        error={Boolean(list.error)}
        onRetry={() => void list.revalidate()}
        emptyMessage={t.empty}
        emptyIcon="wallet"
        filtered={Boolean(query) || stage !== "all"}
      />
      <SettlementDrawer row={selectedRow} t={t} locale={locale} onClose={() => setSelected(null)} onChanged={() => void list.revalidate()} periodText={periodText} />
      <CommissionPolicyPanel open={feesOpen} onClose={() => setFeesOpen(false)} organizations={all.map((r) => r.organization)} />
    </Page>
  );
}

function SettlementDrawer({ row, t, locale, onClose, onChanged, periodText }: { row: Row | null; t: Copy; locale: ZhaoXiLocale; onClose: () => void; onChanged: () => void; periodText: (s?: Settlement) => string }) {
  const id = row ? latest(row)?.id ?? null : null;
  const detail = useClientSWR<Detail>(id ? `admin-settlement:${id}` : null, useCallback(async () => {
    const r = await fetch(`/api/admin-settlements/${id}/detail`, { cache: "no-store" });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.ok) throw new Error(j?.error?.code || `HTTP_${r.status}`);
    return j.data as Detail;
  }, [id]), { ttlMs: 10000 });
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<boolean | null>(null);
  const money = (v: number) => formatMoney(v || 0, locale);
  const minus = (v: number) => (Math.round(v || 0) ? `−${money(v)}` : money(0));
  const d = detail.data;

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setResult(null);
    try {
      await fn();
      setResult(true);
      await detail.revalidate();
      onChanged();
    } catch {
      setResult(false);
    } finally {
      setBusy(false);
    }
  }
  const act = (action: "ready" | "confirm" | "paid" | "reopen") => run(() => send(`/api/admin-settlements/${id}`, "PATCH", { action }));
  const adjust = () => run(async () => {
    await send(`/api/admin-settlements/${id}/adjustments`, "POST", { amount: Number(amount), reason });
    setAmount("");
    setReason("");
  });
  const historyLabel = (a: string) => (t as Record<string, string>)[`act_${a}`] ?? t.act_other;
  const rule = d?.commissionPolicy;

  return (
    <Drawer
      open={Boolean(id)}
      onClose={() => { setResult(null); onClose(); }}
      wide
      title={row?.organization.name ?? ""}
      badge={d && <Badge tone={TONE[d.status]}>{t[d.status]}</Badge>}
      subtitle={row ? periodText(latest(row)) : undefined}
      footer={d && (
        <>
          <a className="zx-btn zx-btn--quiet zx-btn--md" href={`/api/admin-settlements/${d.id}/export`} style={{ textDecoration: "none" }}>{t.export}</a>
          {result !== null && <InlineStatus tone={result ? "ok" : "error"}>{result ? t.done : t.failed}</InlineStatus>}
          <span className="zx-grow" />
          {(d.status === "ready" || d.status === "confirmed") && <Button tone="secondary" disabled={busy} onClick={() => void act("reopen")}>{t.reopen}</Button>}
          {d.status === "draft" && <Button tone="primary" disabled={busy} onClick={() => void act("ready")}>{t.markReady}</Button>}
          {d.status === "ready" && <Button tone="primary" disabled={busy} onClick={() => void act("confirm")}>{t.confirm}</Button>}
          {d.status === "confirmed" && <Button tone="primary" disabled={busy} onClick={() => void act("paid")}>{t.markPaid}</Button>}
        </>
      )}
    >
      {!d ? (
        <SkeletonRows rows={5} height={52} />
      ) : (
        <>
          <DrawerSection title={t.summary}>
            <DetailList
              items={[
                [t.payable, <b key="p" style={{ color: "var(--zx-green-strong)" }}>{money(d.partnerPayable)}</b>],
                [t.orders, formatNumber(d.orderCount, locale)],
                [t.food, money(d.foodRevenue)],
                [t.fee, minus(d.platformCommission)],
                [t.subsidy, minus(d.deliverySubsidy)],
                [t.adjustments, money(d.adjustments)],
                [t.customer, money(d.customerPaid)],
                rule && [t.feeRule, rule.enabled ? [rule.percentageBps ? `${(rule.percentageBps / 100).toLocaleString(locale, { maximumFractionDigits: 2 })}%` : "", rule.fixedPerOrder ? t.perOrder.replace("{v}", money(rule.fixedPerOrder)) : ""].filter(Boolean).join(" + ") || "0%" : t.feeOff],
              ]}
            />
          </DrawerSection>
          {d.status === "draft" && (
            <DrawerSection title={t.addAdjust}>
              <FormGrid>
                <Field label={t.amount}><input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
                <Field label={t.reason}><input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
              </FormGrid>
              <div><Button tone="secondary" disabled={busy || !amount || !reason.trim()} onClick={() => void adjust()}>{t.add}</Button></div>
            </DrawerSection>
          )}
          {d.adjustmentEntries.length > 0 && (
            <DrawerSection title={t.adjustments}>
              <ul className="zx-rows">
                {d.adjustmentEntries.map((a) => <li key={a.id}><span>{a.reason}</span><b className="zx-num">{money(a.amount)}</b></li>)}
              </ul>
            </DrawerSection>
          )}
          <DrawerSection title={`${t.ledger} · ${formatNumber(d.orders.length, locale)}`}>
            <div className="zx-table-scroll">
              <table className="zx-table zx-table--plain">
                <thead><tr><th>{t.orderCode}</th><th style={{ textAlign: "right" }}>{t.food}</th><th style={{ textAlign: "right" }}>{t.promo}</th><th style={{ textAlign: "right" }}>{t.coupon}</th><th style={{ textAlign: "right" }}>{t.customer}</th></tr></thead>
                <tbody>
                  {d.orders.map((o) => (
                    <tr key={o.requestId}>
                      <td data-label={t.orderCode}>{o.requestCode}</td>
                      <td data-label={t.food} style={{ textAlign: "right" }}>{money(o.foodRevenue)}</td>
                      <td data-label={t.promo} style={{ textAlign: "right" }}>{minus(o.promotionDiscount)}</td>
                      <td data-label={t.coupon} style={{ textAlign: "right" }}>{minus(o.couponDiscount)}</td>
                      <td data-label={t.customer} style={{ textAlign: "right" }}>{money(o.customerPaid)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </DrawerSection>
          <DrawerSection title={t.history}>
            {d.paymentHistory.length ? (
              <ul className="zx-rows">
                {d.paymentHistory.map((h) => <li key={h.id}><span>{historyLabel(h.action)}</span><span className="zx-muted zx-num">{new Date(h.createdAt).toLocaleString(locale, { dateStyle: "short", timeStyle: "short" })}</span></li>)}
              </ul>
            ) : <p className="zx-muted" style={{ margin: 0 }}>{t.noHistory}</p>}
          </DrawerSection>
        </>
      )}
    </Drawer>
  );
}
