"use client";
import { useCallback, useMemo, useState } from "react";
import type { ServiceArtCode } from "@zhaoxi/ui";
import { useZhaoXiLocale, type ZhaoXiLocale } from "@zhaoxi/i18n";
import { useClientSWR } from "../_lib/client-cache";
import { adminCopy, formatMoney, formatMoneyShort, formatNumber, formatTime } from "../_lib/admin-copy";
import { loadOverview, moduleName, ModuleIcon, SERVICE_ART, type PlatformOverview } from "./AdminOverview";
import { Trend } from "./ui";
import {
  Badge,
  CellTitle,
  DataTable,
  DetailList,
  Drawer,
  DrawerSection,
  FilterBar,
  FilterSelect,
  KpiRow,
  Page,
  PageHeader,
  RefreshButton,
  matchesQuery,
  type BadgeTone,
  type Column,
  type PanelIcon,
} from "./panel-kit";

type RequestRow = {
  id: string;
  requestCode: string;
  status: string;
  title: string;
  customerName: string;
  organizationName: string | null;
  moduleCode: string;
  details: Record<string, unknown> | null;
  createdAt: string;
};
type ModuleRow = PlatformOverview["modules"][number];

/** Modules that have a page of their own in the admin; the rest are listed under "other services". */
export const MODULES_WITH_PAGE = ["food", "housing", "travel", "car-rental", "visa", "translation"];

const OPEN = new Set(["new", "reviewing", "assigned", "accepted", "in_progress", "waiting_customer"]);
const WAITING = new Set(["new", "reviewing"]);
const TONE: Record<string, BadgeTone> = { new: "amber", reviewing: "amber", assigned: "blue", accepted: "blue", in_progress: "blue", waiting_customer: "violet", completed: "green", cancelled: "grey", rejected: "red" };
type Filter = "all" | "open" | "waiting" | "unassigned" | "completed" | "closed";

const vi = {
  waiting: "Yêu cầu mới chưa xử lý",
  unassigned: "Chưa có đối tác nhận",
  open: "Đang mở",
  search: "Tìm yêu cầu, khách hoặc đối tác",
  filter: "Lọc yêu cầu",
  all: "Mọi yêu cầu",
  completed: "Đã hoàn thành",
  closed: "Đã hủy / từ chối",
  request: "Yêu cầu",
  partner: "Đối tác",
  status: "Trạng thái",
  amount: "Giá trị",
  created: "Gửi lúc",
  customer: "Khách hàng",
  details: "Thông tin yêu cầu",
  last30: "30 ngày qua",
  service: "Dịch vụ",
  orders: "Đơn",
  gmv: "Giá trị giao dịch",
  searchServices: "Tìm dịch vụ",
};
type Copy = typeof vi;
const zhCN: Copy = { waiting: "未处理的新需求", unassigned: "无合作伙伴接单", open: "进行中", search: "搜索需求、客户或合作伙伴", filter: "筛选需求", all: "全部需求", completed: "已完成", closed: "已取消 / 已拒绝", request: "需求", partner: "合作伙伴", status: "状态", amount: "金额", created: "提交时间", customer: "客户", details: "需求信息", last30: "近 30 天", service: "服务", orders: "订单", gmv: "交易额", searchServices: "搜索服务" };
const C: Record<ZhaoXiLocale, Copy> = {
  "vi-VN": vi,
  "zh-CN": zhCN,
  "zh-TW": { ...zhCN, waiting: "未處理的新需求", unassigned: "無合作夥伴接單", open: "進行中", search: "搜尋需求、客戶或合作夥伴", filter: "篩選需求", all: "全部需求", partner: "合作夥伴", status: "狀態", created: "提交時間", customer: "客戶", details: "需求資訊", gmv: "交易額", searchServices: "搜尋服務", orders: "訂單" },
  "en-US": { waiting: "New, not handled yet", unassigned: "No partner yet", open: "Open", search: "Search request, customer or partner", filter: "Filter requests", all: "All requests", completed: "Completed", closed: "Cancelled / rejected", request: "Request", partner: "Partner", status: "Status", amount: "Value", created: "Sent", customer: "Customer", details: "Request", last30: "Last 30 days", service: "Service", orders: "Orders", gmv: "Transaction value", searchServices: "Search services" },
};

function amountOf(details: Record<string, unknown> | null) {
  const d = details || {};
  for (const key of ["totalAmount", "quotedAmount", "itemSubtotal"]) {
    const v = Number(d[key]);
    if (d[key] !== undefined && d[key] !== null && d[key] !== "" && Number.isFinite(v)) return v;
  }
  return null;
}

async function loadRequests(code: string, locale: string): Promise<RequestRow[]> {
  const response = await fetch(`/api/platform-requests?module=${encodeURIComponent(code)}&locale=${locale}`, { cache: "no-store" });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.ok) throw new Error(body?.error?.code || `HTTP_${response.status}`);
  return (body.data || []) as RequestRow[];
}

const moduleIcon = (code: string | null): PanelIcon => (code && SERVICE_ART.includes(code) ? { service: code as ServiceArtCode } : "store");

/** One service module (car rental, visa, interpretation…), or with no code the list of the remaining modules. */
export default function ServiceModulePanel({ code, title, onOpenModule }: { code: string | null; title: string; onOpenModule?: (code: string) => void }) {
  const { locale } = useZhaoXiLocale();
  const a = adminCopy(locale);
  const t = C[locale] ?? vi;
  // Same cache key as the 30-day overview, so switching between them costs no request.
  const overview = useClientSWR<PlatformOverview>("admin-overview:30", useCallback(() => loadOverview(30), []), { ttlMs: 30_000 });
  const stats = code ? overview.data?.modules.find((m) => m.code === code) : undefined;
  const heading = stats ? moduleName(stats, locale) : title;

  return code ? (
    <ModuleRequests code={code} heading={heading} stats={stats} overview={overview} t={t} a={a} locale={locale} />
  ) : (
    <OtherModules heading={heading} overview={overview} t={t} a={a} locale={locale} onOpenModule={onOpenModule} />
  );
}

type OverviewState = { data: PlatformOverview | null; loading: boolean; error: unknown; revalidate: () => Promise<unknown> | void };

function ModuleRequests({ code, heading, stats, overview, t, a, locale }: { code: string; heading: string; stats?: ModuleRow; overview: OverviewState; t: Copy; a: ReturnType<typeof adminCopy>; locale: ZhaoXiLocale }) {
  const requests = useClientSWR<RequestRow[]>(`admin-module-requests:${code}:${locale}`, useCallback(() => loadRequests(code, locale), [code, locale]), { ttlMs: 20_000 });
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<string | null>(null);
  const all = useMemo(() => requests.data ?? [], [requests.data]);
  const waiting = all.filter((r) => WAITING.has(r.status)).length;
  const unassigned = all.filter((r) => OPEN.has(r.status) && !r.organizationName).length;
  const toggle = (f: Filter) => setFilter((cur) => (cur === f ? "all" : f));

  const rows = useMemo(
    () => all.filter((r) => {
      if (filter === "open" && !OPEN.has(r.status)) return false;
      if (filter === "waiting" && !WAITING.has(r.status)) return false;
      if (filter === "unassigned" && (r.organizationName || !OPEN.has(r.status))) return false;
      if (filter === "completed" && r.status !== "completed") return false;
      if (filter === "closed" && r.status !== "cancelled" && r.status !== "rejected") return false;
      return matchesQuery(query, r.title, r.customerName, r.organizationName, r.requestCode);
    }),
    [all, filter, query],
  );
  const statusBadge = (s: string) => <Badge tone={TONE[s] ?? "grey"}>{a.status[s] ?? a.status.in_progress}</Badge>;
  const columns: Column<RequestRow>[] = [
    { key: "title", header: t.request, label: t.request, primary: true, sortValue: (r) => r.title, render: (r) => <CellTitle title={r.title} sub={r.customerName} /> },
    { key: "partner", header: t.partner, label: t.partner, sortValue: (r) => r.organizationName ?? "", render: (r) => r.organizationName || <span className="zx-muted">{a.unassigned}</span> },
    { key: "status", header: t.status, label: t.status, sortValue: (r) => r.status, render: (r) => statusBadge(r.status) },
    { key: "amount", header: t.amount, label: t.amount, align: "end", hideOnPhone: true, sortValue: (r) => amountOf(r.details), render: (r) => { const v = amountOf(r.details); return v === null ? <span className="zx-muted">—</span> : formatMoney(v, locale); } },
    { key: "created", header: t.created, label: t.created, align: "end", sortValue: (r) => r.createdAt, render: (r) => <span className="zx-muted zx-num">{formatTime(r.createdAt, locale)}</span> },
  ];
  const current = all.find((r) => r.id === selected) ?? null;
  const loadingStats = overview.loading && !overview.data;

  return (
    <Page>
      <PageHeader icon={moduleIcon(code)} title={heading} purpose={a.moduleSub} aside={<RefreshButton onClick={() => { void requests.revalidate(); void overview.revalidate(); }} busy={requests.loading} />} />
      <KpiRow
        items={[
          { icon: "hourglass", label: t.waiting, value: waiting, alert: waiting > 0, onClick: () => toggle("waiting"), active: filter === "waiting" },
          { icon: "attention", label: t.unassigned, value: unassigned, alert: unassigned > 0, onClick: () => toggle("unassigned"), active: filter === "unassigned" },
          { icon: "orders", label: a.moduleOrders, value: loadingStats ? "…" : formatNumber(stats?.orders ?? 0, locale), note: <>{t.last30} <Trend value={stats?.orders ?? 0} previous={stats?.previousOrders ?? 0} title={a.vsPrevious} /></> },
          { icon: "wallet", label: a.moduleGmv, value: loadingStats ? "…" : <span title={formatMoney(stats?.gmv ?? 0, locale)}>{formatMoneyShort(stats?.gmv ?? 0, locale)}</span>, note: <>{t.last30} <Trend value={stats?.gmv ?? 0} previous={stats?.previousGmv ?? 0} minBase={1_000_000} title={a.vsPrevious} /></> },
        ]}
      />
      <FilterBar query={query} onQuery={setQuery} placeholder={t.search} count={rows.length} total={all.length} onClear={query || filter !== "all" ? () => { setQuery(""); setFilter("all"); } : undefined}>
        <FilterSelect label={t.filter} value={filter} onChange={setFilter} options={[{ value: "all", label: t.all }, { value: "open", label: t.open }, { value: "waiting", label: t.waiting }, { value: "unassigned", label: t.unassigned }, { value: "completed", label: t.completed }, { value: "closed", label: t.closed }]} />
      </FilterBar>
      <DataTable rows={rows} columns={columns} rowKey={(r) => r.id} onRowClick={(r) => setSelected(r.id)} selectedKey={selected} initialSort={{ key: "created", dir: "desc" }} loading={requests.loading} error={Boolean(requests.error)} onRetry={() => void requests.revalidate()} emptyMessage={a.emptyRequests} emptyIcon="clipboard" filtered={Boolean(query) || filter !== "all"} rowTone={(r) => (WAITING.has(r.status) ? "alert" : undefined)} />
      <Drawer open={Boolean(current)} onClose={() => setSelected(null)} title={current?.title ?? ""} badge={current ? statusBadge(current.status) : null} subtitle={current ? formatTime(current.createdAt, locale) : undefined}>
        {current && (
          <DrawerSection title={t.details}>
            <DetailList
              items={[
                [t.customer, current.customerName],
                [t.partner, current.organizationName || a.unassigned],
                amountOf(current.details) !== null ? [t.amount, formatMoney(amountOf(current.details) ?? 0, locale)] : null,
                [t.created, formatTime(current.createdAt, locale)],
              ]}
            />
          </DrawerSection>
        )}
      </Drawer>
    </Page>
  );
}

function OtherModules({ heading, overview, t, a, locale, onOpenModule }: { heading: string; overview: OverviewState; t: Copy; a: ReturnType<typeof adminCopy>; locale: ZhaoXiLocale; onOpenModule?: (code: string) => void }) {
  const [query, setQuery] = useState("");
  const others = useMemo(() => (overview.data?.modules ?? []).filter((m) => !MODULES_WITH_PAGE.includes(m.code)), [overview.data]);
  const rows = others.filter((m) => matchesQuery(query, moduleName(m, locale)));
  const columns: Column<ModuleRow>[] = [
    { key: "name", header: t.service, label: t.service, primary: true, sortValue: (m) => moduleName(m, locale), render: (m) => <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}><ModuleIcon code={m.code} size={28} /><b>{moduleName(m, locale)}</b></span> },
    { key: "orders", header: t.orders, label: t.orders, align: "end", sortValue: (m) => m.orders, render: (m) => <>{formatNumber(m.orders, locale)} <Trend value={m.orders} previous={m.previousOrders} title={a.vsPrevious} /></> },
    { key: "gmv", header: t.gmv, label: t.gmv, align: "end", sortValue: (m) => m.gmv, render: (m) => <span title={formatMoney(m.gmv, locale)}>{formatMoneyShort(m.gmv, locale)}</span> },
  ];
  return (
    <Page>
      <PageHeader icon="store" title={heading} purpose={a.otherModulesHint} aside={<RefreshButton onClick={() => void overview.revalidate()} busy={overview.loading} />} />
      <FilterBar query={query} onQuery={setQuery} placeholder={t.searchServices} count={rows.length} total={others.length} onClear={query ? () => setQuery("") : undefined} />
      <DataTable rows={rows} columns={columns} rowKey={(m) => m.code} onRowClick={onOpenModule ? (m) => onOpenModule(m.code) : undefined} initialSort={{ key: "orders", dir: "desc" }} loading={overview.loading} error={Boolean(overview.error)} onRetry={() => void overview.revalidate()} emptyMessage={a.emptyServices} emptyIcon="store" filtered={Boolean(query)} />
    </Page>
  );
}
