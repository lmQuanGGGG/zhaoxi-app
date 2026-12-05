"use client";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useZhaoXiLocale, type ZhaoXiLocale } from "@zhaoxi/i18n";
import { formatMoney, formatNumber } from "./_lib/admin-copy";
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
  FormGrid,
  InlineStatus,
  KpiRow,
  Notice,
  Page,
  PageHeader,
  RefreshButton,
  Segmented,
  matchesQuery,
  type Column,
} from "./_components/panel-kit";
import { SkeletonRows } from "./_components/ui";

// Monthly revenue of every store, who holds the customers' money (PayOS → platform account;
// cash / the store's own QR → the store), the commission, and the net to transfer either way.
// Figures are computed by the backend from orders and payments; this panel only reads them and
// records "paid on <date>, <note>" for a closed month.

type Channel = "payos" | "wechat_pay" | "cash" | "store_qr";
type ChannelTotals = { orders: number; customerPaid: number; storeRevenue: number; commission: number; partnerShare: number };
type Totals = {
  orderCount: number; customerPaid: number; storeRevenue: number; deliveryToStore: number; commission: number; partnerShare: number;
  heldByPlatform: number; heldByPartner: number; netToPartner: number; direction: "platform_to_partner" | "partner_to_platform" | "none";
  amountDue: number; byChannel: Record<Channel, ChannelTotals>; excludedCount: number;
};
type Payout = { status: "paid" | "unpaid"; paidOn: string | null; note: string | null; markedAt: string | null; recordedNetToPartner: number | null; changedSinceMarked: boolean };
type Organization = { id: string; code: string; name: string; type: string; status: string };
type Policy = { id: string | null; source: "organization" | "global" | "default"; mode: string; percentageBps: number; fixedPerOrder: number; enabled: boolean };
type SummaryRow = { organization: Organization; totals: Totals; payout: Payout; commissionPolicy: Policy };
type MonthSummary = {
  month: string; closed: boolean; rows: SummaryRow[]; platformPolicy: Policy; currentPlatformPolicy: Policy;
  totals: { stores: number; allStores?: number; orderCount: number; customerPaid: number; storeRevenue: number; commission: number; heldByPlatform: number; heldByPartner: number; platformOwesOpen: number; partnersOweOpen: number; paidStores: number };
};
type Line = { requestId: string; requestCode: string; title: string; completedAt: string; channel: Channel; holder: "platform" | "partner"; customerPaid: number; storeRevenue: number; deliveryToStore: number; commission: number; partnerShare: number; netToPartner: number; collectedAmount: number | null };
type Excluded = { requestId: string; requestCode: string; completedAt: string; channel: Channel; reason: "payment_not_received" | "refunded"; customerPaid: number };
type StoreMonth = { month: string; closed: boolean; organization: Organization; commissionPolicy: Policy; currentCommissionPolicy: Policy; totals: Totals; lines: Line[]; excluded: Excluded[]; payout: Payout };
type Envelope<T> = { ok: true; data: T } | { ok: false; error?: { code?: string } };
type Show = "all" | "active" | "unpaid";
type Direction = Totals["direction"];

const COPY = {
  "vi-VN": {
    title: "Doanh thu đối tác theo tháng", sub: "Doanh thu đơn hoàn thành của từng gian hàng, tiền đang ở đâu, hoa hồng và số tiền phải chuyển. Tính từ đơn và giao dịch thanh toán thật.",
    month: "Tháng", csv: "Xuất CSV", revenue: "Tổng khách trả", heldAdmin: "Tiền ở admin", heldPartner: "Tiền ở đối tác", commission: "Hoa hồng",
    owePartner: "Admin còn phải trả", partnerOwes: "Đối tác còn phải nộp", store: "Gian hàng", orders: "Đơn", payos: "PayOS QR", wechat_pay: "WeChat Pay",
    cash: "Tiền mặt", store_qr: "QR cửa hàng", selfCollected: "Tiền mặt / QR riêng", status: "Trạng thái", paid: "Đã trả", unpaid: "Chưa trả", noOrders: "Chưa có đơn",
    changed: "Số liệu đổi sau khi trả", payPartner: "Admin trả đối tác", partnerPays: "Đối tác nộp admin", settled: "Không phát sinh", empty: "Chưa có gian hàng nào.",
    retry: "Thử lại", loadError: "Không tải được số liệu.", storeRevenue: "Doanh thu gian hàng", delivery: "Phí ship về cửa hàng",
    completed: "Hoàn thành", method: "Thanh toán", customerPaid: "Khách trả", excluded: "Đơn không tính", notReceived: "PayOS chưa nhận tiền", refunded: "Đã hoàn tiền",
    payout: "Thanh toán tháng", paidOn: "Ngày chuyển", note: "Ghi chú", notePlaceholder: "Mã giao dịch, ngân hàng…", markPaid: "Đánh dấu đã trả", unmark: "Bỏ đánh dấu",
    openMonth: "Tháng chưa kết thúc, chưa thể đánh dấu đã trả.", paidAt: "Ghi nhận lúc", recorded: "Số đã ghi khi trả", policyOff: "Không thu hoa hồng",
    perOrder: "/đơn", stores: "gian hàng", paidStores: "đã trả", collected: "PayOS báo nhận", saveError: "Không lưu được. Kiểm tra ngày chuyển.", saving: "Đang lưu…",
    fee: "Phí nền tảng", feeSub: "Mức chung áp dụng cho mọi gian hàng (đồ ăn, thuê xe, nhà ở…). Mức mới tính cho đơn hoàn thành từ lúc lưu; các tháng trước giữ nguyên.",
    feeGlobal: "Mức chung", feeSave: "Lưu", feeMonth: "Tháng đang xem", feeOwn: "Mức riêng", feeShared: "Mức chung", feeDefault: "Mặc định",
    feeStoreSub: "Đặt mức riêng nếu gian hàng này có thoả thuận khác mức chung. Áp dụng cho đơn hoàn thành từ lúc lưu.", feeOwnSave: "Lưu mức riêng",
    feeUseShared: "Dùng mức chung", feeNow: "Đang áp dụng", feeError: "Không lưu được mức phí.", feePercent: "% doanh thu", saved: "Đã lưu",
    feeConfirm: "Đổi phí nền tảng thành {pct}%? Áp dụng cho đơn hoàn thành từ bây giờ.",
    rule: "Đơn PayOS: tiền về tài khoản admin, admin trả đối tác phần của họ (doanh thu + phí ship − hoa hồng). Đơn tiền mặt / QR riêng: đối tác đã giữ tiền, nộp lại hoa hồng.",
    how: "Cách tính", search: "Tìm gian hàng", all: "Tất cả", active: "Có đơn", unpaidTab: "Chưa thanh toán", due: "Cần chuyển", lines: "Đơn trong tháng",
    noLines: "Không có đơn hoàn thành trong tháng này.",
  },
  "en-US": {
    title: "Partner revenue by month", sub: "Completed-order revenue of each store, where the money is, commission and the amount to settle. Computed from real orders and payments.",
    month: "Month", csv: "Export CSV", revenue: "Customer paid", heldAdmin: "Held by admin", heldPartner: "Held by partner", commission: "Commission",
    owePartner: "Admin still owes", partnerOwes: "Partners still owe", store: "Store", orders: "Orders", payos: "PayOS QR", wechat_pay: "WeChat Pay",
    cash: "Cash", store_qr: "Store QR", selfCollected: "Cash / own QR", status: "Status", paid: "Paid", unpaid: "Unpaid", noOrders: "No orders",
    changed: "Changed after payout", payPartner: "Admin pays partner", partnerPays: "Partner pays admin", settled: "Nothing due", empty: "No stores yet.",
    retry: "Retry", loadError: "Could not load figures.", storeRevenue: "Store revenue", delivery: "Delivery to store",
    completed: "Completed", method: "Payment", customerPaid: "Customer paid", excluded: "Not counted", notReceived: "PayOS not received", refunded: "Refunded",
    payout: "Monthly payout", paidOn: "Transfer date", note: "Note", notePlaceholder: "Transaction ref, bank…", markPaid: "Mark as paid", unmark: "Undo",
    openMonth: "The month is not over yet; it cannot be marked paid.", paidAt: "Recorded at", recorded: "Amount recorded", policyOff: "No commission",
    perOrder: "/order", stores: "stores", paidStores: "paid", collected: "PayOS received", saveError: "Could not save. Check the transfer date.", saving: "Saving…",
    fee: "Platform fee", feeSub: "The shared rate applies to every store (food, car rental, housing…). A new rate applies to orders completed after saving; past months keep theirs.",
    feeGlobal: "Shared rate", feeSave: "Save", feeMonth: "Month shown", feeOwn: "Own rate", feeShared: "Shared rate", feeDefault: "Default",
    feeStoreSub: "Set an own rate when this store agreed to something other than the shared rate. Applies to orders completed after saving.", feeOwnSave: "Save own rate",
    feeUseShared: "Use shared rate", feeNow: "In force", feeError: "Could not save the fee.", feePercent: "% of revenue", saved: "Saved",
    feeConfirm: "Change the platform fee to {pct}%? It applies to orders completed from now on.",
    rule: "PayOS orders: money lands on the admin account, admin pays the partner its share (revenue + delivery − commission). Cash / own QR: the partner kept the money and pays the commission.",
    how: "How it is computed", search: "Search stores", all: "All", active: "With orders", unpaidTab: "Not settled", due: "To transfer", lines: "Orders this month",
    noLines: "No completed orders this month.",
  },
  "zh-CN": {
    title: "商家月度营收", sub: "各商家已完成订单营收、资金所在、佣金及应结算金额，基于真实订单与支付数据。",
    month: "月份", csv: "导出 CSV", revenue: "顾客实付", heldAdmin: "平台账户", heldPartner: "商家自收", commission: "佣金",
    owePartner: "平台待付", partnerOwes: "商家待缴", store: "商家", orders: "订单", payos: "PayOS 扫码", wechat_pay: "微信支付",
    cash: "现金", store_qr: "商家收款码", selfCollected: "现金/自有收款码", status: "状态", paid: "已结清", unpaid: "未结清", noOrders: "本月无订单",
    changed: "结清后数据有变", payPartner: "平台付商家", partnerPays: "商家付平台", settled: "无应付", empty: "还没有商家。",
    retry: "重试", loadError: "无法加载数据。", storeRevenue: "商家营收", delivery: "归商家的配送费",
    completed: "完成时间", method: "支付方式", customerPaid: "顾客实付", excluded: "未计入订单", notReceived: "PayOS 未到账", refunded: "已退款",
    payout: "月度结算", paidOn: "转账日期", note: "备注", notePlaceholder: "交易号、银行…", markPaid: "标记已结清", unmark: "撤销",
    openMonth: "本月尚未结束，暂不能标记结清。", paidAt: "记录时间", recorded: "结清时金额", policyOff: "不收佣金",
    perOrder: "/单", stores: "家商家", paidStores: "已结清", collected: "PayOS 到账", saveError: "保存失败，请检查转账日期。", saving: "保存中…",
    fee: "平台费", feeSub: "统一费率适用于所有商家（餐饮、租车、住房等）。新费率从保存起对完成的订单生效，以往月份不变。",
    feeGlobal: "统一费率", feeSave: "保存", feeMonth: "所选月份", feeOwn: "专属费率", feeShared: "统一费率", feeDefault: "默认",
    feeStoreSub: "如该商家另有约定，可设置专属费率，从保存起生效。", feeOwnSave: "保存专属费率",
    feeUseShared: "改用统一费率", feeNow: "当前生效", feeError: "费率保存失败。", feePercent: "% 营收", saved: "已保存",
    feeConfirm: "将平台费改为 {pct}%？从现在起对完成的订单生效。",
    rule: "PayOS 订单：款项进入平台账户，平台支付商家所得（营收+配送费−佣金）。现金/自有收款码：商家已收款，需缴纳佣金。",
    how: "计算方式", search: "搜索商家", all: "全部", active: "有订单", unpaidTab: "未结清", due: "应转账", lines: "本月订单",
    noLines: "本月无已完成订单。",
  },
  "zh-TW": {
    title: "商家月度營收", sub: "各商家已完成訂單營收、資金所在、佣金及應結算金額，基於真實訂單與支付資料。",
    month: "月份", csv: "匯出 CSV", revenue: "顧客實付", heldAdmin: "平台帳戶", heldPartner: "商家自收", commission: "佣金",
    owePartner: "平台待付", partnerOwes: "商家待繳", store: "商家", orders: "訂單", payos: "PayOS 掃碼", wechat_pay: "微信支付",
    cash: "現金", store_qr: "商家收款碼", selfCollected: "現金/自有收款碼", status: "狀態", paid: "已結清", unpaid: "未結清", noOrders: "本月無訂單",
    changed: "結清後資料有變", payPartner: "平台付商家", partnerPays: "商家付平台", settled: "無應付", empty: "還沒有商家。",
    retry: "重試", loadError: "無法載入資料。", storeRevenue: "商家營收", delivery: "歸商家的配送費",
    completed: "完成時間", method: "支付方式", customerPaid: "顧客實付", excluded: "未計入訂單", notReceived: "PayOS 未到帳", refunded: "已退款",
    payout: "月度結算", paidOn: "轉帳日期", note: "備註", notePlaceholder: "交易號、銀行…", markPaid: "標記已結清", unmark: "撤銷",
    openMonth: "本月尚未結束，暫不能標記結清。", paidAt: "記錄時間", recorded: "結清時金額", policyOff: "不收佣金",
    perOrder: "/單", stores: "家商家", paidStores: "已結清", collected: "PayOS 到帳", saveError: "儲存失敗，請檢查轉帳日期。", saving: "儲存中…",
    fee: "平台費", feeSub: "統一費率適用於所有商家（餐飲、租車、住房等）。新費率從儲存起對完成的訂單生效，以往月份不變。",
    feeGlobal: "統一費率", feeSave: "儲存", feeMonth: "所選月份", feeOwn: "專屬費率", feeShared: "統一費率", feeDefault: "預設",
    feeStoreSub: "如該商家另有約定，可設定專屬費率，從儲存起生效。", feeOwnSave: "儲存專屬費率",
    feeUseShared: "改用統一費率", feeNow: "目前生效", feeError: "費率儲存失敗。", feePercent: "% 營收", saved: "已儲存",
    feeConfirm: "將平台費改為 {pct}%？從現在起對完成的訂單生效。",
    rule: "PayOS 訂單：款項進入平台帳戶，平台支付商家所得（營收+配送費−佣金）。現金/自有收款碼：商家已收款，需繳納佣金。",
    how: "計算方式", search: "搜尋商家", all: "全部", active: "有訂單", unpaidTab: "未結清", due: "應轉帳", lines: "本月訂單",
    noLines: "本月無已完成訂單。",
  },
} satisfies Record<ZhaoXiLocale, Record<string, string>>;
type Copy = (typeof COPY)["vi-VN"];

const shortDay = (iso: string, locale: ZhaoXiLocale) => new Date(iso).toLocaleString(locale, { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const monthLabel = (month: string) => `${month.slice(5)}/${month.slice(0, 4)}`;

function thisMonth() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
}
function previousMonth() {
  const [y, m] = thisMonth().split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}
function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
}

/** A store with no orders (and nothing paid) this month is listed, dimmed, as "no orders". */
const isIdle = (r: { totals: Totals; payout: Payout }) => !r.totals.orderCount && !r.totals.excludedCount && r.payout.status !== "paid";
const owes = (r: SummaryRow) => r.payout.status !== "paid" && r.totals.direction !== "none" && r.totals.amountDue > 0;

function policyText(policy: Policy, t: Copy, locale: ZhaoXiLocale) {
  if (!policy.enabled) return t.policyOff;
  const parts = [
    policy.mode !== "fixed_per_order" ? `${(policy.percentageBps / 100).toLocaleString(locale)}%` : "",
    policy.mode !== "percentage" && policy.fixedPerOrder ? `${formatMoney(policy.fixedPerOrder, locale)}${t.perOrder}` : "",
  ].filter(Boolean);
  return parts.join(" + ") || "0%";
}
function sourceText(policy: Policy, t: Copy) {
  return policy.source === "organization" ? t.feeOwn : policy.source === "global" ? t.feeShared : t.feeDefault;
}

function DueCell({ totals, t, locale }: { totals: Totals; t: Copy; locale: ZhaoXiLocale }) {
  if (totals.direction === "none" || !totals.amountDue) return <span className="zx-muted">—</span>;
  const toPartner = totals.direction === "platform_to_partner";
  return <CellTitle title={<span className="zx-num">{formatMoney(totals.amountDue, locale)}</span>} sub={toPartner ? t.payPartner : t.partnerPays} />;
}

function PayoutBadge({ row, t }: { row: { totals: Totals; payout: Payout }; t: Copy }) {
  if (isIdle(row)) return <Badge tone="grey">{t.noOrders}</Badge>;
  if (row.payout.status !== "paid") return <Badge tone="amber">{t.unpaid}</Badge>;
  const on = row.payout.paidOn;
  return (
    <>
      <Badge tone="green">{t.paid}{on ? ` ${on.slice(8, 10)}/${on.slice(5, 7)}` : ""}</Badge>
      {row.payout.changedSinceMarked && <> <Badge tone="red">{t.changed}</Badge></>}
    </>
  );
}

/** Saves a platform fee version (the shared rate when organizationId is null), keeping that scope's fixed fee per order. */
async function saveFee(organizationId: string | null, percent: number, sameScope: Policy | null, enabled = true) {
  const percentageBps = Math.round(Math.min(100, Math.max(0, percent)) * 100);
  const fixedPerOrder = sameScope && sameScope.mode !== "percentage" ? sameScope.fixedPerOrder : 0;
  const mode = fixedPerOrder ? (percentageBps ? "hybrid" : "fixed_per_order") : "percentage";
  const response = await fetch("/api/admin-commission-policies", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ organizationId, mode, percentageBps, fixedPerOrder, enabled }),
  });
  return (await readJson<unknown>(response)).ok;
}

async function readJson<T>(response: Response): Promise<Envelope<T>> {
  return (await response.json().catch(() => ({ ok: false }))) as Envelope<T>;
}

/** The rate in force (and the viewed month's, when different), then a percent field and its save button. */
function FeeEditor({ current, monthPolicy, month, label, submit, t, locale, onSave, extra }: {
  current: Policy; monthPolicy: Policy; month: string; label: string; submit: string; t: Copy; locale: ZhaoXiLocale;
  onSave: (percent: number) => Promise<boolean>; extra?: ReactNode;
}) {
  const [value, setValue] = useState(String(current.percentageBps / 100));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<boolean | null>(null);
  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const percent = Number(value);
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) { setResult(false); return; }
    if (!window.confirm(t.feeConfirm.replace("{pct}", percent.toLocaleString(locale)))) return;
    setBusy(true);
    setResult(null);
    try { setResult(await onSave(percent)); } catch { setResult(false); } finally { setBusy(false); }
  }
  const differs = policyText(monthPolicy, t, locale) !== policyText(current, t, locale);
  return (
    <form onSubmit={(e) => void onSubmit(e)} className="zx-stack">
      <DetailList
        items={[
          [t.feeNow, <>{policyText(current, t, locale)} <span className="zx-muted">· {sourceText(current, t)}</span></>],
          differs && [`${t.feeMonth} ${monthLabel(month)}`, <>{policyText(monthPolicy, t, locale)} <span className="zx-muted">· {sourceText(monthPolicy, t)}</span></>],
        ]}
      />
      <FormGrid>
        <Field label={`${label} (${t.feePercent})`}>
          <input type="number" inputMode="decimal" min={0} max={100} step={0.1} required value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
      </FormGrid>
      <div className="zx-row-actions">
        <Button type="submit" tone="primary" disabled={busy}>{busy ? t.saving : submit}</Button>
        {extra}
        {result !== null && <InlineStatus tone={result ? "ok" : "error"}>{result ? t.saved : t.feeError}</InlineStatus>}
      </div>
    </form>
  );
}

export default function PartnerRevenuePanel({ nav }: { nav?: ReactNode }) {
  const { locale } = useZhaoXiLocale();
  const t: Copy = COPY[locale] || COPY["vi-VN"];
  const money = (v: number) => formatMoney(v || 0, locale);
  const [month, setMonth] = useState(previousMonth);
  const [data, setData] = useState<MonthSummary | null>(null);
  const [failedMonth, setFailedMonth] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [feeOpen, setFeeOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [show, setShow] = useState<Show>("all");
  const [direction, setDirection] = useState<Direction | null>(null);

  useEffect(() => {
    let live = true;
    fetch(`/api/admin-partner-statements?month=${month}`, { cache: "no-store" })
      .then((r) => readJson<MonthSummary>(r))
      .then((json) => { if (!live) return; if (json.ok) { setData(json.data); setFailedMonth(null); } else setFailedMonth(month); })
      .catch(() => { if (live) setFailedMonth(month); });
    return () => { live = false; };
  }, [month, reloads]);
  const reload = () => { setFailedMonth(null); setReloads((n) => n + 1); };
  const ready = data?.month === month ? data : null;
  const failed = failedMonth === month;

  const all = useMemo(() => ready?.rows ?? [], [ready]);
  const counts = useMemo(() => ({ all: all.length, active: all.filter((r) => !isIdle(r)).length, unpaid: all.filter(owes).length }), [all]);
  const rows = useMemo(
    () => all.filter((r) => {
      if (show === "active" && isIdle(r)) return false;
      if (show === "unpaid" && !owes(r)) return false;
      if (direction && !(owes(r) && r.totals.direction === direction)) return false;
      return matchesQuery(query, r.organization.name);
    }),
    [all, show, direction, query],
  );
  const toggleDirection = (d: Direction) => setDirection((cur) => (cur === d ? null : d));
  const s = ready?.totals;

  const columns: Column<SummaryRow>[] = [
    // Only a store's own rate is worth a line; the shared rate is the same on every row and sits on the fee button.
    { key: "store", header: t.store, label: t.store, primary: true, sortValue: (r) => r.organization.name, render: (r) => <CellTitle title={r.organization.name} sub={r.commissionPolicy.source === "organization" ? `${t.feeOwn} ${policyText(r.commissionPolicy, t, locale)}` : undefined} /> },
    { key: "orders", header: t.orders, label: t.orders, align: "end", sortValue: (r) => r.totals.orderCount, render: (r) => formatNumber(r.totals.orderCount, locale) },
    { key: "paid", header: t.revenue, label: t.revenue, align: "end", sortValue: (r) => r.totals.customerPaid, render: (r) => money(r.totals.customerPaid) },
    { key: "commission", header: t.commission, label: t.commission, align: "end", hideOnPhone: true, sortValue: (r) => r.totals.commission, render: (r) => money(r.totals.commission) },
    { key: "due", header: t.due, label: t.due, align: "end", sortValue: (r) => (r.totals.direction === "none" ? 0 : r.totals.amountDue), render: (r) => <DueCell totals={r.totals} t={t} locale={locale} /> },
    { key: "status", header: t.status, label: t.status, sortValue: (r) => (isIdle(r) ? 2 : r.payout.status === "paid" ? 1 : 0), render: (r) => <PayoutBadge row={r} t={t} /> },
  ];

  return (
    <Page>
      <PageHeader
        icon="wallet"
        title={t.title}
        purpose={t.sub}
        aside={
          <>
            <a className="zx-btn zx-btn--secondary zx-btn--md" href={`/api/admin-partner-statements?month=${month}&format=csv`}>{t.csv}</a>
            <RefreshButton onClick={reload} busy={!ready && !failed} />
          </>
        }
        primary={ready && <Button tone="secondary" onClick={() => setFeeOpen(true)}>{t.fee} · {policyText(ready.currentPlatformPolicy, t, locale)}</Button>}
      />
      {nav}
      <KpiRow
        items={[
          { icon: "wallet", label: t.owePartner, value: s ? money(s.platformOwesOpen) : "—", note: s ? `${s.paidStores}/${s.stores} ${t.stores} ${t.paidStores}` : undefined, alert: Boolean(s?.platformOwesOpen), onClick: () => toggleDirection("platform_to_partner"), active: direction === "platform_to_partner" },
          { icon: "hourglass", label: t.partnerOwes, value: s ? money(s.partnersOweOpen) : "—", onClick: () => toggleDirection("partner_to_platform"), active: direction === "partner_to_platform" },
          { icon: "chart", label: t.revenue, value: s ? money(s.customerPaid) : "—", note: s ? `${formatNumber(s.orderCount, locale)} ${t.orders.toLowerCase()} · ${s.stores} ${t.stores}` : undefined },
          { icon: "coupons", label: t.commission, value: s ? money(s.commission) : "—", note: s ? `${t.heldAdmin} ${money(s.heldByPlatform)}` : undefined },
        ]}
      />
      <FilterBar
        query={query}
        onQuery={setQuery}
        placeholder={t.search}
        count={rows.length}
        total={all.length}
        onClear={query || show !== "all" || direction ? () => { setQuery(""); setShow("all"); setDirection(null); } : undefined}
        tabs={
          <Segmented
            variant="underline"
            label={t.status}
            value={show}
            onChange={setShow}
            options={[
              { value: "all", label: t.all, count: counts.all },
              { value: "active", label: t.active, count: counts.active },
              { value: "unpaid", label: t.unpaidTab, count: counts.unpaid },
            ]}
          />
        }
      >
        <label className="zx-month-field">
          <span className="zx-visually-hidden">{t.month}</span>
          <input type="month" value={month} max={thisMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label={t.month} />
        </label>
      </FilterBar>
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(r) => r.organization.id}
        onRowClick={(r) => setOpenId(r.organization.id)}
        selectedKey={openId}
        rowTone={(r) => (isIdle(r) ? "muted" : undefined)}
        loading={!ready && !failed}
        error={failed}
        onRetry={reload}
        emptyMessage={t.empty}
        emptyIcon="wallet"
        filtered={Boolean(query) || show !== "all" || Boolean(direction)}
      />
      {ready && (
        <Drawer open={feeOpen} onClose={() => setFeeOpen(false)} title={t.fee} subtitle={t.feeSub}>
          <FeeEditor
            key={`${ready.currentPlatformPolicy.id}:${ready.currentPlatformPolicy.percentageBps}`}
            current={ready.currentPlatformPolicy}
            monthPolicy={ready.platformPolicy}
            month={ready.month}
            label={t.feeGlobal}
            submit={t.feeSave}
            t={t}
            locale={locale}
            onSave={async (percent) => {
              const current = ready.currentPlatformPolicy;
              const ok = await saveFee(null, percent, current.source === "global" ? current : null);
              if (ok) reload();
              return ok;
            }}
          />
          <DrawerSection title={t.how}>
            <p className="zx-muted">{t.rule}</p>
          </DrawerSection>
        </Drawer>
      )}
      <StoreDrawer organizationId={openId} month={month} t={t} locale={locale} onClose={() => setOpenId(null)} onChanged={reload} />
    </Page>
  );
}

function StoreDrawer({ organizationId, month, t, locale, onClose, onChanged }: { organizationId: string | null; month: string; t: Copy; locale: ZhaoXiLocale; onClose: () => void; onChanged: () => void }) {
  const money = (v: number) => formatMoney(v || 0, locale);
  const [data, setData] = useState<StoreMonth | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [paidOn, setPaidOn] = useState(today);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [reloads, setReloads] = useState(0);
  const base = organizationId ? `/api/admin-partner-statements/${encodeURIComponent(organizationId)}` : null;
  const key = base ? `${base}?month=${month}` : null;

  useEffect(() => {
    if (!key) return;
    let live = true;
    fetch(key, { cache: "no-store" })
      .then((r) => readJson<StoreMonth>(r))
      .then((json) => { if (!live) return; if (json.ok) { setData(json.data); setFailed(null); } else setFailed(key); })
      .catch(() => { if (live) setFailed(key); });
    return () => { live = false; };
  }, [key, reloads]);
  const load = () => { setFailed(null); setReloads((n) => n + 1); };
  // Only the fetched store for this month counts; a previous store's figures never show under another name.
  const shown = data && organizationId && data.organization.id === organizationId && data.month === month ? data : null;

  async function save(method: "PUT" | "DELETE", e?: FormEvent) {
    e?.preventDefault();
    if (!base) return;
    setBusy(true);
    setSaveError("");
    try {
      const json = await readJson<Payout>(await fetch(`${base}/payout`, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(method === "PUT" ? { month, paidOn, note } : { month }) }));
      if (!json.ok) { setSaveError(t.saveError); return; }
      setNote("");
      load();
      onChanged();
    } catch { setSaveError(t.saveError); } finally { setBusy(false); }
  }

  // A disabled store rate falls back to the shared rate (from now on, past months keep theirs).
  async function fallBackToShared() {
    if (!shown || !organizationId) return;
    setBusy(true);
    setSaveError("");
    try {
      const current = shown.currentCommissionPolicy;
      if (await saveFee(organizationId, current.percentageBps / 100, current, false)) { load(); onChanged(); }
      else setSaveError(t.feeError);
    } catch { setSaveError(t.feeError); } finally { setBusy(false); }
  }

  const close = () => { setSaveError(""); setNote(""); onClose(); };
  const lineColumns: Column<Line>[] = [
    { key: "code", header: t.lines, label: t.lines, primary: true, sortValue: (l) => l.requestCode, render: (l) => <CellTitle title={l.title || l.requestCode} sub={`${l.requestCode} · ${shortDay(l.completedAt, locale)}`} /> },
    { key: "method", header: t.method, label: t.method, sortValue: (l) => l.channel, render: (l) => <CellTitle title={t[l.channel]} sub={l.collectedAmount !== null ? `${t.collected} ${money(l.collectedAmount)}` : undefined} /> },
    { key: "paid", header: t.customerPaid, label: t.customerPaid, align: "end", sortValue: (l) => l.customerPaid, render: (l) => money(l.customerPaid) },
    { key: "commission", header: t.commission, label: t.commission, align: "end", sortValue: (l) => l.commission, render: (l) => money(l.commission) },
    { key: "net", header: t.due, label: t.due, align: "end", sortValue: (l) => l.netToPartner, render: (l) => <b className={l.netToPartner >= 0 ? undefined : "zx-text-danger"}>{l.netToPartner >= 0 ? "" : "−"}{money(Math.abs(l.netToPartner))}</b> },
  ];
  const directionLabel = shown?.totals.direction === "partner_to_platform" ? t.partnerPays : t.payPartner;

  return (
    <Drawer
      open={Boolean(organizationId)}
      onClose={close}
      wide
      title={shown?.organization.name ?? "…"}
      subtitle={`${t.month} ${monthLabel(month)}`}
      badge={shown ? <PayoutBadge row={shown} t={t} /> : undefined}
      footer={base && <a className="zx-btn zx-btn--secondary zx-btn--md" href={`${base}?month=${month}&format=csv`}>{t.csv}</a>}
    >
      {failed === key ? (
        <Notice tone="red" action={<Button size="sm" onClick={load}>{t.retry}</Button>}>{t.loadError}</Notice>
      ) : !shown ? (
        <SkeletonRows rows={5} height={44} />
      ) : (
        <>
          <DetailList
            items={[
              [t.revenue, `${money(shown.totals.customerPaid)} · ${formatNumber(shown.totals.orderCount, locale)} ${t.orders.toLowerCase()}`],
              [t.commission, money(shown.totals.commission)],
              [t.heldAdmin, money(shown.totals.heldByPlatform)],
              [t.heldPartner, money(shown.totals.heldByPartner)],
              [directionLabel, <b key="due">{shown.totals.direction === "none" ? t.settled : money(shown.totals.amountDue)}</b>],
              shown.totals.deliveryToStore !== 0 && [t.delivery, money(shown.totals.deliveryToStore)],
            ]}
          />

          <DrawerSection title={t.payout}>
            {shown.payout.status === "paid" ? (
              <div className="zx-stack">
                <DetailList
                  items={[
                    [t.paidOn, shown.payout.paidOn],
                    shown.payout.note ? [t.note, shown.payout.note] : null,
                    shown.payout.markedAt ? [t.paidAt, shortDay(shown.payout.markedAt, locale)] : null,
                    shown.payout.changedSinceMarked && shown.payout.recordedNetToPartner !== null && [t.recorded, money(Math.abs(shown.payout.recordedNetToPartner))],
                  ]}
                />
                <div className="zx-row-actions"><Button tone="quiet" disabled={busy} onClick={() => void save("DELETE")}>{t.unmark}</Button></div>
              </div>
            ) : !shown.closed ? (
              <Notice tone="blue">{t.openMonth}</Notice>
            ) : (
              <form className="zx-stack" onSubmit={(e) => void save("PUT", e)}>
                <FormGrid>
                  <Field label={t.paidOn}><input type="date" required value={paidOn} max={today()} onChange={(e) => setPaidOn(e.target.value)} /></Field>
                  <Field label={t.note}><input value={note} maxLength={1000} placeholder={t.notePlaceholder} onChange={(e) => setNote(e.target.value)} /></Field>
                </FormGrid>
                <div className="zx-row-actions"><Button type="submit" tone="primary" disabled={busy || !shown.totals.orderCount}>{busy ? t.saving : t.markPaid}</Button></div>
              </form>
            )}
            {saveError && <InlineStatus tone="error">{saveError}</InlineStatus>}
          </DrawerSection>

          <DrawerSection title={t.fee}>
            <p className="zx-muted">{t.feeStoreSub}</p>
            <FeeEditor
              key={`${shown.currentCommissionPolicy.id}:${shown.currentCommissionPolicy.percentageBps}`}
              current={shown.currentCommissionPolicy}
              monthPolicy={shown.commissionPolicy}
              month={shown.month}
              label={t.feeOwn}
              submit={t.feeOwnSave}
              t={t}
              locale={locale}
              onSave={async (percent) => {
                if (!organizationId) return false;
                const current = shown.currentCommissionPolicy;
                const ok = await saveFee(organizationId, percent, current.source === "organization" ? current : null);
                if (ok) { load(); onChanged(); }
                return ok;
              }}
              extra={shown.currentCommissionPolicy.source === "organization" && <Button tone="quiet" disabled={busy} onClick={() => void fallBackToShared()}>{t.feeUseShared}</Button>}
            />
          </DrawerSection>

          <DrawerSection title={t.lines} aside={<span className="zx-muted">{formatNumber(shown.lines.length, locale)}</span>}>
            <div className="zx-table--plain">
              <DataTable rows={shown.lines} columns={lineColumns} rowKey={(l) => l.requestId} initialSort={{ key: "code", dir: "desc" }} emptyMessage={t.noLines} emptyIcon="receipt" />
            </div>
            {shown.excluded.length > 0 && (
              <details className="zx-details-more">
                <summary>{t.excluded} ({shown.excluded.length})</summary>
                <ul>
                  {shown.excluded.map((x) => (
                    <li key={x.requestId}><b>{x.requestCode}</b> · {t[x.channel]} · {money(x.customerPaid)} · {x.reason === "refunded" ? t.refunded : t.notReceived}</li>
                  ))}
                </ul>
              </details>
            )}
          </DrawerSection>
        </>
      )}
    </Drawer>
  );
}
