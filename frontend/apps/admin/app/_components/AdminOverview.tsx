"use client";
import { useCallback, useState } from "react";
import { Art3D, ServiceArt3D, type Art3DKind, type ServiceArtCode } from "@zhaoxi/ui";
import { useZhaoXiLocale, type ZhaoXiLocale } from "@zhaoxi/i18n";
import { useZhaoXiSession } from "@zhaoxi/auth";
import { useClientSWR } from "../_lib/client-cache";
import { adminCopy, fill, formatMoney, formatMoneyShort, formatNumber, formatTime } from "../_lib/admin-copy";
import { ErrorState, SkeletonRows, Trend } from "./ui";
import { Badge, Button, DataTable, KpiRow, Notice, Page, PageHeader, PeriodSwitch, RefreshButton, Section, type Column, type Period } from "./panel-kit";

type Metric = { value: number; previous: number; daily: number[] };
export type PlatformOverview = {
  generatedAt: string;
  periodDays: number;
  days: string[];
  customers: Metric & { total: number };
  partners: Metric & { total: number; pending: number };
  transactions: Metric & { completed: number };
  gmv: Metric;
  topPartners: { organizationId: string; code: string; name: string; type: string; gmv: number; orders: number }[];
  modules: { code: string; names: Record<string, string>; orders: number; previousOrders: number; gmv: number; previousGmv: number }[];
};

export const SERVICE_ART: readonly string[] = ["food", "housing", "visa", "car-rental", "translation", "travel", "payment", "community", "market", "emergency"];
const ORG_ART: Record<string, ServiceArtCode> = { restaurant: "food", food: "food", "real-estate": "housing", housing: "housing", travel: "travel", "car-rental": "car-rental", translation: "translation", visa: "visa", market: "market" };

export async function loadOverview(days: number): Promise<PlatformOverview> {
  const response = await fetch(`/api/admin-overview?days=${days}`, { cache: "no-store" });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.ok) throw new Error(body?.error?.code || `HTTP_${response.status}`);
  return body.data as PlatformOverview;
}

export function moduleName(m: { code: string; names: Record<string, string> }, locale: ZhaoXiLocale) {
  return m.names[locale] || m.names["en-US"] || m.names["zh-CN"] || m.code;
}

export function ModuleIcon({ code, size = 34 }: { code: string; size?: number }) {
  return SERVICE_ART.includes(code) ? <ServiceArt3D code={code as ServiceArtCode} size={size} /> : <Art3D kind="store" size={size} />;
}

type Todo = { key: string; icon: Art3DKind; count: number; tab: string; critical?: boolean };
type TodoCounts = { overdueTasks: number; criticalRecovery: number; listingsToReview: number; settlementsToPay: number };

const OV = {
  "vi-VN": { todo: "Cần xử lý", allClear: "Không có việc gì đang chờ. Mọi thứ ổn.", open: "Mở", pendingPartnersTodo: "Đối tác chờ duyệt hồ sơ", overdueTasks: "Việc chăm sóc khách quá hạn", criticalRecovery: "Ca khách phàn nàn nghiêm trọng", listingsToReview: "Tin nhà ở chờ duyệt", settlementsToPay: "Kỳ đối soát chờ trả tiền đối tác", partner: "Đối tác", service: "Dịch vụ", orders: "Đơn", gmv: "Giá trị", newCount: "+{n} mới trong kỳ" },
  "zh-CN": { todo: "待处理", allClear: "没有待处理的事项。", open: "打开", pendingPartnersTodo: "待审核的合作伙伴", overdueTasks: "逾期的客户跟进任务", criticalRecovery: "严重的客户投诉", listingsToReview: "待审核的房源", settlementsToPay: "待付款的结算单", partner: "合作伙伴", service: "服务", orders: "订单", gmv: "金额", newCount: "本期新增 {n}" },
  "zh-TW": { todo: "待處理", allClear: "沒有待處理的事項。", open: "開啟", pendingPartnersTodo: "待審核的合作夥伴", overdueTasks: "逾期的客戶跟進任務", criticalRecovery: "嚴重的客戶投訴", listingsToReview: "待審核的房源", settlementsToPay: "待付款的結算單", partner: "合作夥伴", service: "服務", orders: "訂單", gmv: "金額", newCount: "本期新增 {n}" },
  "en-US": { todo: "Needs attention", allClear: "Nothing is waiting. All good.", open: "Open", pendingPartnersTodo: "Partners waiting for approval", overdueTasks: "Overdue customer follow-ups", criticalRecovery: "Serious customer complaints", listingsToReview: "Housing listings to review", settlementsToPay: "Settlements to pay out", partner: "Partner", service: "Service", orders: "Orders", gmv: "Value", newCount: "+{n} new this period" },
} as const;

async function quietly<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url, { cache: "no-store" });
    const j = await r.json().catch(() => null);
    return r.ok && j?.ok ? (j.data as T) : null;
  } catch {
    return null;
  }
}

/** The few counts behind "Needs attention"; each source fails quietly to 0 so one slow screen never blanks the overview. */
async function loadTodoCounts(): Promise<TodoCounts> {
  const [queue, listings, settlements] = await Promise.all([
    quietly<{ summary?: { overdueTasks?: number; criticalRecovery?: number } }>("/api/admin-customer-operations/queue"),
    quietly<{ summary?: { needsReview?: number } }>("/api/admin-housing-listings"),
    quietly<Array<{ settlements?: Array<{ status: string }> }>>("/api/admin-settlements"),
  ]);
  return {
    overdueTasks: queue?.summary?.overdueTasks ?? 0,
    criticalRecovery: queue?.summary?.criticalRecovery ?? 0,
    listingsToReview: listings?.summary?.needsReview ?? 0,
    settlementsToPay: (settlements ?? []).filter((r) => r.settlements?.[0]?.status === "confirmed").length,
  };
}

export default function AdminOverview({ onOpenModule, onNavigate }: { onOpenModule: (code: string) => void; onNavigate: (tab: string) => void }) {
  const { locale } = useZhaoXiLocale();
  const t = adminCopy(locale);
  const o = OV[locale] ?? OV["vi-VN"];
  const session = useZhaoXiSession();
  const [days, setDays] = useState<Period>(7);
  const fetcher = useCallback(() => loadOverview(days), [days]);
  const { data, loading, error, revalidate } = useClientSWR<PlatformOverview>(`admin-overview:${days}`, fetcher, { ttlMs: 30_000, keepPreviousData: true });
  const todo = useClientSWR<TodoCounts>("admin-overview-todo", loadTodoCounts, { ttlMs: 30_000 });
  const n = (v: number) => formatNumber(v, locale);

  const todos: Todo[] = [
    { key: "pendingPartnersTodo", icon: "store", count: data?.partners.pending ?? 0, tab: "trust" },
    { key: "criticalRecovery", icon: "emergency", count: todo.data?.criticalRecovery ?? 0, tab: "customers", critical: true },
    { key: "overdueTasks", icon: "hourglass", count: todo.data?.overdueTasks ?? 0, tab: "customers" },
    { key: "settlementsToPay", icon: "wallet", count: todo.data?.settlementsToPay ?? 0, tab: "settlements" },
    { key: "listingsToReview", icon: "bed", count: todo.data?.listingsToReview ?? 0, tab: "housing" },
  ];
  const pending = todos.filter((x) => x.count > 0);

  const partnerColumns: Column<PlatformOverview["topPartners"][number]>[] = [
    { key: "name", header: o.partner, label: o.partner, primary: true, sortValue: (p) => p.name, render: (p) => <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>{ORG_ART[p.type] ? <ServiceArt3D code={ORG_ART[p.type]} size={28} /> : <Art3D kind="store" size={28} />}<b>{p.name}</b></span> },
    { key: "orders", header: o.orders, label: o.orders, align: "end", sortValue: (p) => p.orders, render: (p) => n(p.orders) },
    { key: "gmv", header: o.gmv, label: o.gmv, align: "end", sortValue: (p) => p.gmv, render: (p) => <b title={formatMoney(p.gmv, locale)}>{formatMoneyShort(p.gmv, locale)}</b> },
  ];
  const moduleColumns: Column<PlatformOverview["modules"][number]>[] = [
    { key: "name", header: o.service, label: o.service, primary: true, sortValue: (m) => moduleName(m, locale), render: (m) => <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}><ModuleIcon code={m.code} size={28} /><b>{moduleName(m, locale)}</b></span> },
    { key: "orders", header: o.orders, label: o.orders, align: "end", sortValue: (m) => m.orders, render: (m) => n(m.orders) },
    { key: "gmv", header: o.gmv, label: o.gmv, align: "end", sortValue: (m) => m.gmv, render: (m) => <><b title={formatMoney(m.gmv, locale)}>{formatMoneyShort(m.gmv, locale)}</b> <Trend value={m.gmv} previous={m.previousGmv} minBase={1_000_000} title={t.vsPrevious} /></> },
  ];

  return (
    <Page>
      <PageHeader
        icon="sparkle"
        title={`${t.hello}${session?.displayName ? `, ${session.displayName}` : ""}`}
        purpose={data ? `${t.sub} ${fill(t.updatedAt, { t: formatTime(data.generatedAt, locale) })}` : t.sub}
        aside={<><PeriodSwitch value={days} onChange={setDays} /><RefreshButton onClick={() => { void revalidate(); void todo.revalidate(); }} busy={loading} /></>}
      />
      {error && !data ? (
        <ErrorState message={t.loadError} retryLabel={t.retry} onRetry={() => void revalidate()} />
      ) : (
        <KpiRow
          items={[
            { icon: "people", label: t.customers, value: data ? n(data.customers.total) : "…", note: data ? fill(o.newCount, { n: n(data.customers.value) }) : undefined },
            { icon: "store", label: t.partners, value: data ? n(data.partners.total) : "…", note: data ? (data.partners.pending ? fill(t.pendingPartners, { n: n(data.partners.pending) }) : fill(o.newCount, { n: n(data.partners.value) })) : undefined, alert: Boolean(data?.partners.pending), onClick: data?.partners.pending ? () => onNavigate("trust") : undefined },
            { icon: "orders", label: t.transactions, value: data ? n(data.transactions.value) : "…", note: data ? <>{fill(t.completedOrders, { n: n(data.transactions.completed) })} <Trend value={data.transactions.value} previous={data.transactions.previous} title={t.vsPrevious} /></> : undefined, onClick: () => onNavigate("operations") },
            { icon: "wallet", label: t.gmv, value: data ? <span title={formatMoney(data.gmv.value, locale)}>{formatMoneyShort(data.gmv.value, locale)}</span> : "…", note: data ? <>{t.gmvNote} <Trend value={data.gmv.value} previous={data.gmv.previous} minBase={1_000_000} title={t.vsPrevious} /></> : undefined },
          ]}
        />
      )}
      <Section title={o.todo}>
        {todo.loading && !todo.data ? (
          <SkeletonRows rows={3} height={36} />
        ) : pending.length === 0 ? (
          <Notice tone="green">{o.allClear}</Notice>
        ) : (
          <ul className="zx-rows">
            {pending.map((x) => (
              <li key={x.key}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                  <Art3D kind={x.icon} size={28} />
                  <span>{o[x.key as keyof typeof o]}</span>
                  <Badge tone={x.critical ? "red" : "amber"}>{n(x.count)}</Badge>
                </span>
                <Button size="sm" onClick={() => onNavigate(x.tab)}>{o.open} ›</Button>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <div className="zx-split">
        <Section title={t.topPartners}>
          <div className="zx-table--plain">
            <DataTable rows={data?.topPartners ?? []} columns={partnerColumns} rowKey={(p) => p.organizationId} initialSort={{ key: "gmv", dir: "desc" }} loading={loading && !data} emptyMessage={t.emptyPartners} emptyIcon="store" pageSize={8} />
          </div>
        </Section>
        <Section title={t.serviceOverview}>
          <div className="zx-table--plain">
            <DataTable rows={data?.modules ?? []} columns={moduleColumns} rowKey={(m) => m.code} onRowClick={(m) => onOpenModule(m.code)} initialSort={{ key: "gmv", dir: "desc" }} loading={loading && !data} emptyMessage={t.emptyServices} emptyIcon="orders" pageSize={8} />
          </div>
        </Section>
      </div>
    </Page>
  );
}
