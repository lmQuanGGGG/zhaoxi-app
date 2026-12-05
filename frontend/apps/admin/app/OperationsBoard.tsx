"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createZhaoXiSdk, type ServiceRequestRow } from "@zhaoxi/sdk";
import { localizeOrganizationName, localizeServiceModuleName, statusLabels, useZhaoXiLocale, type ZhaoXiLocale } from "@zhaoxi/i18n";
import { paymentMethodLabel, paymentStatusLabel } from "@zhaoxi/payment";
import { LiveDeliveryPanel } from "@zhaoxi/driver";
import { useClientSWR } from "./_lib/client-cache";
import { formatMoney, formatTime } from "./_lib/admin-copy";
import {
  Badge,
  Button,
  CellTitle,
  DataTable,
  DetailList,
  Drawer,
  DrawerSection,
  FilterBar,
  FilterSelect,
  InlineStatus,
  KpiRow,
  Notice,
  Page,
  PageHeader,
  RefreshButton,
  matchesQuery,
  type BadgeTone,
  type Column,
} from "./_components/panel-kit";

const sdk = createZhaoXiSdk();

type Alert = { id: string; requestCode: string; status: string; customerName: string; title: string; createdAt: string };
type Feed = { rows: ServiceRequestRow[]; alerts: Alert[] };
/** Status groups the admin thinks in, instead of the nine raw request states. */
type Stage = "waiting" | "active" | "done" | "closed" | "attention";
type StageFilter = "all" | Stage | "slow";

const vi = {
  title: "Vận hành",
  purpose: "Mọi đơn giữa khách và đối tác. Theo dõi đơn chậm, đơn chưa có đối tác và hủy khi cần.",
  waiting: "Chờ đối tác nhận",
  active: "Đang xử lý",
  attention: "Cần chú ý",
  attentionNote: "Chưa có đối tác, mới tạo hoặc bị từ chối",
  done: "Hoàn thành",
  closed: "Đã hủy / từ chối",
  slow: "Quá 10 phút chưa nhận",
  slowNotice: "{n} đơn quá 10 phút mà đối tác chưa nhận.",
  showSlow: "Xem các đơn này",
  search: "Tìm mã đơn, khách, số điện thoại, đối tác, dịch vụ",
  allStages: "Mọi trạng thái",
  stage: "Trạng thái",
  allModules: "Mọi dịch vụ",
  module: "Dịch vụ",
  service: "Dịch vụ",
  customer: "Khách",
  partner: "Đối tác",
  status: "Trạng thái",
  amount: "Tổng tiền",
  created: "Tạo lúc",
  empty: "Chưa có đơn nào.",
  noPartner: "Chưa có đối tác",
  other: "Dịch vụ khác",
  orderCode: "Mã đơn",
  address: "Địa chỉ",
  noAddress: "Chưa có địa chỉ",
  quantity: "Số lượng",
  deliveryFee: "Phí giao hàng",
  payment: "Thanh toán",
  note: "Ghi chú của khách",
  order: "Đơn hàng",
  delivery: "Giao hàng",
  cancel: "Hủy đơn này",
  cancelNote: "Admin hủy",
  confirmCancel: "Hủy đơn này? Khách và đối tác sẽ được báo.",
  cancelled: "Đã hủy đơn",
  failed: "Không hủy được, thử lại sau.",
};
type Copy = typeof vi;
const C: Record<ZhaoXiLocale, Copy> = {
  "vi-VN": vi,
  "zh-CN": {
    title: "运营",
    purpose: "客户与合作伙伴之间的全部订单。关注超时、未分配的订单，必要时取消。",
    waiting: "等待商家接单",
    active: "处理中",
    attention: "需关注",
    attentionNote: "未分配、新建或被拒绝",
    done: "已完成",
    closed: "已取消 / 已拒绝",
    slow: "超过 10 分钟未接单",
    slowNotice: "{n} 个订单超过 10 分钟商家仍未接单。",
    showSlow: "查看这些订单",
    search: "搜索订单号、客户、电话、商家、服务",
    allStages: "全部状态",
    stage: "状态",
    allModules: "全部服务",
    module: "服务",
    service: "服务",
    customer: "客户",
    partner: "合作伙伴",
    status: "状态",
    amount: "金额",
    created: "创建时间",
    empty: "还没有订单。",
    noPartner: "未分配",
    other: "其他服务",
    orderCode: "订单号",
    address: "地址",
    noAddress: "无地址",
    quantity: "数量",
    deliveryFee: "配送费",
    payment: "支付",
    note: "客户备注",
    order: "订单",
    delivery: "配送",
    cancel: "取消此订单",
    cancelNote: "管理员取消",
    confirmCancel: "确定取消此订单？客户和商家会收到通知。",
    cancelled: "订单已取消",
    failed: "取消失败，请稍后重试。",
  },
  "zh-TW": {
    title: "營運",
    purpose: "客戶與合作夥伴之間的全部訂單。關注逾時、未分配的訂單，必要時取消。",
    waiting: "等待商家接單",
    active: "處理中",
    attention: "需關注",
    attentionNote: "未分配、新建或被拒絕",
    done: "已完成",
    closed: "已取消 / 已拒絕",
    slow: "超過 10 分鐘未接單",
    slowNotice: "{n} 筆訂單超過 10 分鐘商家仍未接單。",
    showSlow: "查看這些訂單",
    search: "搜尋訂單號、客戶、電話、商家、服務",
    allStages: "全部狀態",
    stage: "狀態",
    allModules: "全部服務",
    module: "服務",
    service: "服務",
    customer: "客戶",
    partner: "合作夥伴",
    status: "狀態",
    amount: "金額",
    created: "建立時間",
    empty: "還沒有訂單。",
    noPartner: "未分配",
    other: "其他服務",
    orderCode: "訂單號",
    address: "地址",
    noAddress: "無地址",
    quantity: "數量",
    deliveryFee: "配送費",
    payment: "付款",
    note: "客戶備註",
    order: "訂單",
    delivery: "配送",
    cancel: "取消此訂單",
    cancelNote: "管理員取消",
    confirmCancel: "確定取消此訂單？客戶和商家會收到通知。",
    cancelled: "訂單已取消",
    failed: "取消失敗，請稍後重試。",
  },
  "en-US": {
    title: "Operations",
    purpose: "Every order between customers and partners. Watch slow and unassigned orders, cancel when needed.",
    waiting: "Waiting for partner",
    active: "In progress",
    attention: "Needs attention",
    attentionNote: "No partner, new or rejected",
    done: "Completed",
    closed: "Cancelled / rejected",
    slow: "Not accepted after 10 min",
    slowNotice: "{n} orders not accepted by the partner after 10 minutes.",
    showSlow: "Show these orders",
    search: "Search order no., customer, phone, partner, service",
    allStages: "All statuses",
    stage: "Status",
    allModules: "All services",
    module: "Service",
    service: "Service",
    customer: "Customer",
    partner: "Partner",
    status: "Status",
    amount: "Total",
    created: "Created",
    empty: "No orders yet.",
    noPartner: "No partner",
    other: "Other services",
    orderCode: "Order no.",
    address: "Address",
    noAddress: "No address",
    quantity: "Quantity",
    deliveryFee: "Delivery fee",
    payment: "Payment",
    note: "Customer note",
    order: "Order",
    delivery: "Delivery",
    cancel: "Cancel this order",
    cancelNote: "Cancelled by admin",
    confirmCancel: "Cancel this order? The customer and partner will be told.",
    cancelled: "Order cancelled",
    failed: "Could not cancel, try again later.",
  },
};

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));
const OPEN = new Set(["new", "reviewing", "assigned", "accepted", "in_progress", "waiting_customer"]);

function stageOf(row: ServiceRequestRow): Stage {
  if (row.status === "completed") return "done";
  if (row.status === "cancelled" || row.status === "rejected") return "closed";
  if (!row.organizationName || row.status === "new" || row.status === "reviewing") return "attention";
  if (row.status === "assigned") return "waiting";
  return "active";
}
const STAGE_TONE: Record<Stage, BadgeTone> = { waiting: "amber", active: "blue", attention: "red", done: "green", closed: "grey" };
const moduleKey = (row: ServiceRequestRow) => (typeof row.details?.moduleCode === "string" && row.details.moduleCode) || row.moduleCode || row.moduleName || "other";
const amountOf = (row: ServiceRequestRow) => {
  const v = row.details?.totalAmount;
  return v === undefined || v === null || v === "" ? null : Number(v);
};

async function loadFeed(locale: ZhaoXiLocale): Promise<Feed> {
  const [requests, notifications] = await Promise.all([
    sdk.listRequests({ scope: "operations", locale }),
    sdk.listNotifications({ audience: "admin", locale }),
  ]);
  return { rows: requests.data || [], alerts: (notifications?.alerts || []) as Alert[] };
}

export default function OperationsBoard() {
  const { locale } = useZhaoXiLocale();
  const t = C[locale] ?? vi;
  const labels = statusLabels[locale];
  const feed = useClientSWR<Feed>(`admin-ops:${locale}`, useCallback(() => loadFeed(locale), [locale]), { ttlMs: 8000, keepPreviousData: true });
  const { revalidate } = feed;
  // Live board: refresh every 10 s while the screen is open.
  useEffect(() => {
    const timer = window.setInterval(() => void revalidate(), 10000);
    return () => window.clearInterval(timer);
  }, [revalidate]);

  const [query, setQuery] = useState("");
  const [stage, setStage] = useState<StageFilter>("all");
  const [module, setModule] = useState("all");
  const [selected, setSelected] = useState<string | null>(null);

  const all = useMemo(() => feed.data?.rows ?? [], [feed.data]);
  const slowCodes = useMemo(() => new Set((feed.data?.alerts ?? []).map((a) => a.requestCode)), [feed.data]);
  const moduleLabel = useCallback((row: ServiceRequestRow) => { const key = moduleKey(row); return key === "other" ? t.other : localizeServiceModuleName(locale, key, row.moduleName); }, [locale, t.other]);
  const modules = useMemo(() => {
    const m = new Map<string, string>();
    for (const row of all) m.set(moduleKey(row), moduleLabel(row));
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [all, moduleLabel]);
  const counts = useMemo(() => {
    const c: Record<Stage, number> = { waiting: 0, active: 0, attention: 0, done: 0, closed: 0 };
    for (const row of all) c[stageOf(row)] += 1;
    return c;
  }, [all]);
  const rows = useMemo(
    () =>
      all.filter((row) => {
        if (stage === "slow" ? !slowCodes.has(row.requestCode) : stage !== "all" && stageOf(row) !== stage) return false;
        if (module !== "all" && moduleKey(row) !== module) return false;
        return matchesQuery(query, row.requestCode, row.customerName, row.customerPhone, row.serviceName, row.title, row.organizationName, moduleLabel(row));
      }),
    [all, stage, module, query, slowCodes, moduleLabel],
  );
  const toggle = (s: StageFilter) => setStage((cur) => (cur === s ? "all" : s));
  const partnerName = (row: ServiceRequestRow) => localizeOrganizationName(locale, row.organizationCode, row.organizationName) || "";

  const columns: Column<ServiceRequestRow>[] = [
    { key: "service", header: t.service, label: t.service, primary: true, sortValue: (r) => r.serviceName || r.title, render: (r) => <CellTitle title={r.serviceName || r.title} sub={moduleLabel(r)} badge={slowCodes.has(r.requestCode) ? <Badge tone="red">{t.slow}</Badge> : undefined} /> },
    { key: "customer", header: t.customer, label: t.customer, sortValue: (r) => r.customerName, render: (r) => <CellTitle title={r.customerName} sub={r.customerPhone} /> },
    { key: "partner", header: t.partner, label: t.partner, sortValue: (r) => partnerName(r), render: (r) => partnerName(r) || <Badge tone="red">{t.noPartner}</Badge> },
    { key: "status", header: t.status, label: t.status, sortValue: (r) => stageOf(r), render: (r) => <Badge tone={STAGE_TONE[stageOf(r)]}>{labels[r.status] || t[stageOf(r)]}</Badge> },
    { key: "amount", header: t.amount, label: t.amount, align: "end", sortValue: (r) => amountOf(r), render: (r) => { const a = amountOf(r); return a === null ? <span className="zx-muted">—</span> : <b className="zx-num">{formatMoney(a, locale)}</b>; } },
    { key: "created", header: t.created, label: t.created, align: "end", hideOnPhone: true, sortValue: (r) => r.createdAt, render: (r) => <span className="zx-num zx-muted">{formatTime(r.createdAt, locale)}</span> },
  ];

  const selectedRow = all.find((r) => r.id === selected) ?? null;
  return (
    <Page>
      <PageHeader icon="orders" title={t.title} purpose={t.purpose} aside={<RefreshButton onClick={() => void feed.revalidate()} busy={feed.loading} />} />
      {slowCodes.size > 0 && (
        <Notice tone="amber" action={<Button size="sm" tone="secondary" onClick={() => setStage("slow")}>{t.showSlow}</Button>}>
          <b>{fill(t.slowNotice, { n: slowCodes.size })}</b>
        </Notice>
      )}
      <KpiRow
        items={[
          { icon: "attention", label: t.attention, value: counts.attention, note: t.attentionNote, alert: counts.attention > 0, onClick: () => toggle("attention"), active: stage === "attention" },
          { icon: "hourglass", label: t.waiting, value: counts.waiting, onClick: () => toggle("waiting"), active: stage === "waiting" },
          { icon: "delivery", label: t.active, value: counts.active, onClick: () => toggle("active"), active: stage === "active" },
          { icon: "check", label: t.done, value: counts.done, onClick: () => toggle("done"), active: stage === "done" },
        ]}
      />
      <FilterBar query={query} onQuery={setQuery} placeholder={t.search} count={rows.length} total={all.length} onClear={query || stage !== "all" || module !== "all" ? () => { setQuery(""); setStage("all"); setModule("all"); } : undefined}>
        <FilterSelect<StageFilter>
          label={t.stage}
          value={stage}
          onChange={setStage}
          options={[
            { value: "all", label: t.allStages },
            { value: "attention", label: t.attention },
            { value: "waiting", label: t.waiting },
            { value: "active", label: t.active },
            { value: "done", label: t.done },
            { value: "closed", label: t.closed },
            ...(slowCodes.size ? [{ value: "slow" as const, label: t.slow }] : []),
          ]}
        />
        <FilterSelect label={t.module} value={module} onChange={setModule} options={[{ value: "all", label: t.allModules }, ...modules.map(([value, label]) => ({ value, label }))]} />
      </FilterBar>
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(r) => r.id}
        onRowClick={(r) => setSelected(r.id)}
        selectedKey={selected}
        initialSort={{ key: "created", dir: "desc" }}
        loading={feed.loading}
        error={Boolean(feed.error)}
        onRetry={() => void feed.revalidate()}
        emptyMessage={t.empty}
        emptyIcon="orders"
        filtered={Boolean(query) || stage !== "all" || module !== "all"}
        rowTone={(r) => (slowCodes.has(r.requestCode) ? "alert" : undefined)}
      />
      <OrderDrawer row={selectedRow} t={t} locale={locale} moduleLabel={selectedRow ? moduleLabel(selectedRow) : ""} partner={selectedRow ? partnerName(selectedRow) : ""} onClose={() => setSelected(null)} onChanged={() => void feed.revalidate()} />
    </Page>
  );
}

function OrderDrawer({ row, t, locale, moduleLabel, partner, onClose, onChanged }: { row: ServiceRequestRow | null; t: Copy; locale: ZhaoXiLocale; moduleLabel: string; partner: string; onClose: () => void; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<boolean | null>(null);
  const d = row?.details ?? {};
  const method = String(d.paymentMethod || "cash_on_delivery");
  const amount = row ? amountOf(row) : null;

  async function cancel() {
    if (!row || !window.confirm(t.confirmCancel)) return;
    setBusy(true);
    setResult(null);
    try {
      await sdk.updateStatus(row.id, "cancelled", t.cancelNote);
      setResult(true);
      onChanged();
    } catch {
      setResult(false);
    } finally {
      setBusy(false);
    }
  }
  const close = () => { setResult(null); onClose(); };
  const stage = row ? stageOf(row) : "active";
  return (
    <Drawer
      open={Boolean(row)}
      onClose={close}
      title={row?.serviceName || row?.title || ""}
      badge={row && <Badge tone={STAGE_TONE[stage]}>{statusLabels[locale][row.status] || t[stage]}</Badge>}
      subtitle={row ? `${moduleLabel} · ${formatTime(row.createdAt, locale)}` : undefined}
      footer={row && OPEN.has(row.status) ? (
        <>
          {result !== null && <InlineStatus tone={result ? "ok" : "error"}>{result ? t.cancelled : t.failed}</InlineStatus>}
          <span className="zx-grow" />
          <Button tone="danger" disabled={busy} onClick={() => void cancel()}>{t.cancel}</Button>
        </>
      ) : undefined}
    >
      {row && (
        <>
          <DrawerSection title={t.order}>
            <DetailList
              items={[
                [t.orderCode, row.requestCode],
                [t.amount, amount === null ? "—" : formatMoney(amount, locale)],
                [t.customer, <>{row.customerName}<br /><span className="zx-muted">{row.customerPhone}</span></>],
                [t.partner, partner || t.noPartner],
                d.quantity != null && [t.quantity, String(d.quantity)],
                d.deliveryFee != null && [t.deliveryFee, formatMoney(Number(d.deliveryFee), locale)],
                Boolean(d.paymentStatus) && [t.payment, `${paymentMethodLabel(method, locale)}${paymentStatusLabel(String(d.paymentStatus), locale) !== paymentMethodLabel(method, locale) ? ` · ${paymentStatusLabel(String(d.paymentStatus), locale)}` : ""}`],
              ]}
            />
            <DetailList items={[[t.address, row.addressText || t.noAddress], row.description ? [t.note, row.description] : null]} />
          </DrawerSection>
          {Boolean(d.deliveryJobId) && (
            <DrawerSection title={t.delivery}>
              <LiveDeliveryPanel requestId={row.id} locale={locale} compact />
            </DrawerSection>
          )}
        </>
      )}
    </Drawer>
  );
}
