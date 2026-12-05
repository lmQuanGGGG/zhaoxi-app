// Platform overview for the admin home: customers, partners, service transactions and GMV for a
// period of calendar days (Vietnam time), compared with the period right before it, plus the top
// partners and every service module. Money follows partner-revenue: GMV is what customers paid for
// completed orders, counted on the day the order was completed.
//
// Pure functions only (no database access) so the aggregation can be unit tested.

import {
  COMPLETED_STATUS,
  completionTime,
  dateKey,
  resolveRevenueWindow,
  revenueLine,
  type RevenueWindow,
} from "@/lib/services/partner-revenue";

export const OVERVIEW_PERIODS = [7, 30, 90] as const;
export type OverviewPeriod = (typeof OVERVIEW_PERIODS)[number];
export const OVERVIEW_TIME_ZONE = "Asia/Ho_Chi_Minh";
const TOP_PARTNERS = 5;

export function overviewPeriod(raw: unknown): OverviewPeriod {
  const value = Number(raw);
  return (OVERVIEW_PERIODS as readonly number[]).includes(value) ? (value as OverviewPeriod) : 7;
}

export type OverviewOrderRow = {
  id: string;
  moduleId: string;
  organizationId: string | null;
  status: string;
  details: Record<string, unknown> | null;
  createdAt: Date;
  updatedAt: Date;
};
export type OverviewModuleRow = { id: string; code: string; sortOrder: number; names: Record<string, string> };
export type OverviewOrganizationRow = { id: string; code: string; type: string; name: string; status: string; createdAt: Date };
export type OverviewCustomerRow = { createdAt: Date };

export type OverviewWindows = { current: RevenueWindow; previous: RevenueWindow };

/** The current period (today and the days before it) and the equally long period right before it. */
export function overviewWindows(days: number, now = new Date(), timeZone = OVERVIEW_TIME_ZONE): OverviewWindows {
  const current = resolveRevenueWindow({ period: days, timeZone, now });
  const previous = resolveRevenueWindow({ period: days, timeZone, now: new Date(current.start.getTime() - 1) });
  return { current, previous };
}

type Metric = { value: number; previous: number; daily: number[] };
export type PlatformOverview = {
  generatedAt: string;
  periodDays: number;
  timeZone: string;
  from: string;
  to: string;
  days: string[];
  customers: Metric & { total: number };
  partners: Metric & { total: number; pending: number };
  transactions: Metric & { completed: number };
  gmv: Metric;
  topPartners: { organizationId: string; code: string; name: string; type: string; gmv: number; orders: number }[];
  modules: { code: string; names: Record<string, string>; orders: number; previousOrders: number; gmv: number; previousGmv: number }[];
};

function within(date: Date, window: RevenueWindow) {
  return date >= window.start && date <= window.end;
}

export function summarizePlatformOverview(input: {
  periodDays: number;
  windows: OverviewWindows;
  timeZone?: string;
  customers: OverviewCustomerRow[];
  customerTotal: number;
  organizations: OverviewOrganizationRow[];
  orders: OverviewOrderRow[];
  modules: OverviewModuleRow[];
  now?: Date;
}): PlatformOverview {
  const timeZone = input.timeZone || OVERVIEW_TIME_ZONE;
  const { current, previous } = input.windows;
  const keys = current.dayKeys;
  const slot = new Map(keys.map((key, i) => [key, i]));
  const series = () => keys.map(() => 0);
  const bump = (daily: number[], date: Date, by = 1) => {
    const i = slot.get(dateKey(date, timeZone));
    if (i !== undefined) daily[i] += by;
  };

  const customers: Metric & { total: number } = { total: input.customerTotal, value: 0, previous: 0, daily: series() };
  for (const row of input.customers) {
    if (within(row.createdAt, current)) {
      customers.value += 1;
      bump(customers.daily, row.createdAt);
    } else if (within(row.createdAt, previous)) customers.previous += 1;
  }

  const partners: Metric & { total: number; pending: number } = { total: 0, pending: 0, value: 0, previous: 0, daily: series() };
  const orgById = new Map(input.organizations.map((row) => [row.id, row]));
  for (const row of input.organizations) {
    if (row.status === "active") partners.total += 1;
    if (row.status === "pending") partners.pending += 1;
    if (within(row.createdAt, current)) {
      partners.value += 1;
      bump(partners.daily, row.createdAt);
    } else if (within(row.createdAt, previous)) partners.previous += 1;
  }

  const moduleStats = new Map(
    input.modules.map((row) => [row.id, { code: row.code, names: row.names, orders: 0, previousOrders: 0, gmv: 0, previousGmv: 0 }]),
  );
  const transactions: Metric & { completed: number } = { value: 0, previous: 0, completed: 0, daily: series() };
  const gmv: Metric = { value: 0, previous: 0, daily: series() };
  const partnerStats = new Map<string, { gmv: number; orders: number }>();

  for (const row of input.orders) {
    const stats = moduleStats.get(row.moduleId);
    if (within(row.createdAt, current)) {
      transactions.value += 1;
      bump(transactions.daily, row.createdAt);
      if (stats) stats.orders += 1;
      if (row.organizationId) {
        const p = partnerStats.get(row.organizationId) || { gmv: 0, orders: 0 };
        p.orders += 1;
        partnerStats.set(row.organizationId, p);
      }
    } else if (within(row.createdAt, previous)) {
      transactions.previous += 1;
      if (stats) stats.previousOrders += 1;
    }
    if (row.status !== COMPLETED_STATUS) continue;
    const completedAt = completionTime(row);
    const paid = revenueLine(row.details).customerPaid;
    if (within(completedAt, current)) {
      transactions.completed += 1;
      gmv.value += paid;
      bump(gmv.daily, completedAt, paid);
      if (stats) stats.gmv += paid;
      if (row.organizationId) {
        const p = partnerStats.get(row.organizationId) || { gmv: 0, orders: 0 };
        p.gmv += paid;
        partnerStats.set(row.organizationId, p);
      }
    } else if (within(completedAt, previous)) {
      gmv.previous += paid;
      if (stats) stats.previousGmv += paid;
    }
  }

  const topPartners = [...partnerStats.entries()]
    .filter(([id, p]) => orgById.has(id) && p.gmv > 0)
    .sort((a, b) => b[1].gmv - a[1].gmv || b[1].orders - a[1].orders)
    .slice(0, TOP_PARTNERS)
    .map(([id, p]) => {
      const org = orgById.get(id) as OverviewOrganizationRow;
      return { organizationId: id, code: org.code, name: org.name, type: org.type, gmv: Math.round(p.gmv), orders: p.orders };
    });

  const sortOrder = (code: string) => input.modules.find((row) => row.code === code)?.sortOrder ?? 0;
  const modules = [...moduleStats.values()]
    .map((m) => ({ ...m, gmv: Math.round(m.gmv), previousGmv: Math.round(m.previousGmv) }))
    .filter((m) => m.orders + m.previousOrders > 0)
    .sort((a, b) => b.gmv - a.gmv || b.orders - a.orders || sortOrder(a.code) - sortOrder(b.code));

  gmv.value = Math.round(gmv.value);
  gmv.previous = Math.round(gmv.previous);
  gmv.daily = gmv.daily.map(Math.round);

  return {
    generatedAt: (input.now || new Date()).toISOString(),
    periodDays: input.periodDays,
    timeZone,
    from: current.start.toISOString(),
    to: current.end.toISOString(),
    days: keys,
    customers,
    partners,
    transactions,
    gmv,
    topPartners,
    modules,
  };
}
