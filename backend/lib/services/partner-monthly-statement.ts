// Monthly statement of one store (any module): what it sold, who holds the money, the platform
// commission, and the net amount the platform owes the store or the store owes the platform.
//
// Who holds the money depends on how the customer paid:
// - PayOS QR (and WeChat Pay) lands on the platform's bank account → the platform owes the store
//   its share (sale + the delivery fee the customer paid, minus commission).
// - Cash, or a transfer to the store's own QR, is collected by the store → the store owes the
//   platform the commission (and, for legacy platform-dispatched deliveries, the delivery money).
//
// Pure functions only (no database access): the service loads the rows, this computes the figures,
// so tests can pin every rule. Amounts are whole VND.

import { completionTime, revenueLine, zonedDayStart, DEFAULT_REVENUE_TIME_ZONE } from "@/lib/services/partner-revenue";
import { calculateCommission, type ResolvedCommissionPolicy } from "@/lib/services/restaurant-commission-policy-service";

type Details = Record<string, unknown>;

/** How the customer paid, as the statement groups it. */
export type StatementChannel = "payos" | "wechat_pay" | "cash" | "store_qr";
/** Who received the customer's money. */
export type MoneyHolder = "platform" | "partner";
export type ExclusionReason = "payment_not_received" | "refunded";

export const PLATFORM_CHANNELS: readonly StatementChannel[] = ["payos", "wechat_pay"];
export const STATEMENT_CHANNELS: readonly StatementChannel[] = ["payos", "wechat_pay", "cash", "store_qr"];

export type StatementMonth = {
  /** YYYY-MM */
  month: string;
  timeZone: string;
  /** First instant of the month in the store time zone. */
  start: Date;
  /** First instant of the next month (exclusive end). */
  end: Date;
  /** The month is over: its figures can no longer grow. */
  closed: boolean;
};

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

function monthKey(year: number, month: number) {
  const y = year + Math.floor((month - 1) / 12);
  const m = ((month - 1) % 12 + 12) % 12 + 1;
  return `${y}-${String(m).padStart(2, "0")}`;
}

/** Current month in the store time zone. */
export function currentMonth(now = new Date(), timeZone = DEFAULT_REVENUE_TIME_ZONE): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit" }).format(now).slice(0, 7);
}

/** Validates `YYYY-MM` (defaults to the current month) and returns its bounds in the store time zone. */
export function resolveStatementMonth(month?: string | null, now = new Date(), timeZone = DEFAULT_REVENUE_TIME_ZONE): StatementMonth {
  const key = month ? String(month).trim() : currentMonth(now, timeZone);
  const m = MONTH_RE.exec(key);
  if (!m) throw new Error("STATEMENT_MONTH_INVALID");
  const year = Number(m[1]), mon = Number(m[2]);
  if (year < 2020 || key > currentMonth(now, timeZone)) throw new Error("STATEMENT_MONTH_INVALID");
  const start = zonedDayStart(`${key}-01`, timeZone);
  const end = zonedDayStart(`${monthKey(year, mon + 1)}-01`, timeZone);
  return { month: key, timeZone, start, end, closed: now >= end };
}

export type StatementPayment = { id: string; method: string; status: string; amount: number; createdAt: Date };
export type StatementPayosLink = { status: string; amountPaid: number | null; amount: number };

/** One completed order and the payment facts the database holds for it. */
export type StatementOrderInput = {
  id: string;
  requestCode: string;
  organizationId: string;
  title: string;
  details: Details | null;
  updatedAt: Date;
  /** First status-history entry into `completed`, when there is one. */
  completedAt: Date | null;
  /** All payment_transactions rows of the order. */
  payments: StatementPayment[];
  /** PayOS links (purpose `order`) of those payments. */
  payosLinks: StatementPayosLink[];
};

export type StatementLine = {
  requestId: string;
  requestCode: string;
  title: string;
  completedAt: string;
  channel: StatementChannel;
  holder: MoneyHolder;
  /** What the customer paid for the order (GMV). */
  customerPaid: number;
  /** Store sale: items/service after discounts, without delivery. Commission is charged on it. */
  storeRevenue: number;
  /** Delivery money that belongs to the store: the customer's delivery fee when the store ships
   *  (external_manual), minus its delivery subsidy when the platform dispatched the courier. */
  deliveryToStore: number;
  commission: number;
  /** What the store keeps from this order: storeRevenue + deliveryToStore − commission. */
  partnerShare: number;
  /** What the platform keeps: customerPaid − partnerShare. */
  platformShare: number;
  /** Signed: > 0 the platform owes the store, < 0 the store owes the platform. */
  netToPartner: number;
  /** Money PayOS actually reported, when it differs from customerPaid. */
  collectedAmount: number | null;
};

export type ExcludedOrder = { requestId: string; requestCode: string; completedAt: string; channel: StatementChannel; reason: ExclusionReason; customerPaid: number };

export type ChannelTotals = { orders: number; customerPaid: number; storeRevenue: number; commission: number; partnerShare: number };

export type StatementTotals = {
  orderCount: number;
  customerPaid: number;
  storeRevenue: number;
  deliveryToStore: number;
  commission: number;
  partnerShare: number;
  /** Customer money on the platform's account (PayOS, WeChat Pay). */
  heldByPlatform: number;
  /** Customer money the store collected itself (cash, its own QR). */
  heldByPartner: number;
  /** Signed net: > 0 the platform pays the store, < 0 the store pays the platform. */
  netToPartner: number;
  direction: "platform_to_partner" | "partner_to_platform" | "none";
  /** |netToPartner| */
  amountDue: number;
  byChannel: Record<StatementChannel, ChannelTotals>;
  excludedCount: number;
};

export type PartnerStatement = { totals: StatementTotals; lines: StatementLine[]; excluded: ExcludedOrder[] };

const money = (value: number) => Math.round(Number.isFinite(value) ? value : 0);

function channelOf(method: string): StatementChannel {
  if (method === "payos_qr") return "payos";
  if (method === "wechat_pay") return "wechat_pay";
  if (method === "bank_transfer") return "store_qr";
  return "cash";
}

/** The payment the order points at (details.paymentId), else its latest one. */
function currentPayment(order: StatementOrderInput): StatementPayment | null {
  const id = typeof order.details?.paymentId === "string" ? order.details.paymentId : "";
  const pinned = id ? order.payments.find((p) => p.id === id) : undefined;
  if (pinned) return pinned;
  return [...order.payments].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] || null;
}

/**
 * Delivery is the store's job (checkout writes `deliveryFulfillmentMode: "external_manual"`: the store
 * books Xanh SM / Grab and pays the courier), so the customer's delivery fee is the store's money.
 * Only an order that explicitly asked the platform to dispatch a driver keeps it on the platform side.
 */
function storeShips(details: Details): boolean {
  return details.driverDispatchRequired !== true;
}

export type ClassifiedOrder =
  | { include: true; channel: StatementChannel; holder: MoneyHolder; collectedAmount: number | null }
  | { include: false; channel: StatementChannel; reason: ExclusionReason };

/**
 * Decides whether a completed order counts and who holds its money, from the payment rows only
 * (never from what a client wrote into details):
 * - refunded (payment or order) → excluded;
 * - PayOS / WeChat Pay → counted only once the payment (or the PayOS link) is paid;
 * - cash / the store's own QR → counted (the store collected it).
 */
export function classifyOrder(order: StatementOrderInput): ClassifiedOrder {
  const details = order.details || {};
  const payment = currentPayment(order);
  const method = payment?.method || (typeof details.paymentMethod === "string" ? details.paymentMethod : "cash_on_delivery");
  const channel = channelOf(method);
  if (payment?.status === "refunded" || details.paymentStatus === "refunded") return { include: false, channel, reason: "refunded" };
  if (!PLATFORM_CHANNELS.includes(channel)) return { include: true, channel, holder: "partner", collectedAmount: null };
  const paidLink = order.payosLinks.find((l) => l.status === "paid");
  const paid = payment?.status === "paid" || Boolean(paidLink);
  if (!paid) return { include: false, channel, reason: "payment_not_received" };
  const collected = paidLink ? Number(paidLink.amountPaid ?? paidLink.amount) : Number(payment?.amount ?? NaN);
  return { include: true, channel, holder: "platform", collectedAmount: Number.isFinite(collected) ? money(collected) : null };
}

function emptyChannel(): ChannelTotals {
  return { orders: 0, customerPaid: 0, storeRevenue: 0, commission: 0, partnerShare: 0 };
}

/**
 * Builds the statement of one store for one month. `policyAt` returns the commission policy in
 * force at an instant (policies may change mid-month), so each order uses its own.
 */
export function buildPartnerStatement(input: {
  orders: StatementOrderInput[];
  month: Pick<StatementMonth, "start" | "end">;
  policyAt: (at: Date) => ResolvedCommissionPolicy;
}): PartnerStatement {
  const lines: StatementLine[] = [];
  const excluded: ExcludedOrder[] = [];
  const byChannel = Object.fromEntries(STATEMENT_CHANNELS.map((c) => [c, emptyChannel()])) as Record<StatementChannel, ChannelTotals>;
  const seen = new Set<string>();

  for (const order of input.orders) {
    if (seen.has(order.id)) continue;
    seen.add(order.id);
    const details = order.details || {};
    const at = completionTime({ details, updatedAt: order.updatedAt }, order.completedAt);
    if (at < input.month.start || at >= input.month.end) continue;
    const amounts = revenueLine(details);
    const customerPaid = money(amounts.customerPaid);
    const verdict = classifyOrder(order);
    if (!verdict.include) {
      excluded.push({ requestId: order.id, requestCode: order.requestCode, completedAt: at.toISOString(), channel: verdict.channel, reason: verdict.reason, customerPaid });
      continue;
    }
    const storeRevenue = money(amounts.itemRevenue);
    const deliveryToStore = storeShips(details) ? money(amounts.customerDeliveryFee) : -money(amounts.deliverySubsidy);
    const commission = Math.min(Math.max(0, storeRevenue), calculateCommission(input.policyAt(at), storeRevenue, 1));
    const partnerShare = storeRevenue + deliveryToStore - commission;
    const platformShare = customerPaid - partnerShare;
    const netToPartner = verdict.holder === "platform" ? partnerShare : -platformShare;
    lines.push({
      requestId: order.id,
      requestCode: order.requestCode,
      title: order.title,
      completedAt: at.toISOString(),
      channel: verdict.channel,
      holder: verdict.holder,
      customerPaid,
      storeRevenue,
      deliveryToStore,
      commission,
      partnerShare,
      platformShare,
      netToPartner,
      collectedAmount: verdict.collectedAmount !== null && verdict.collectedAmount !== customerPaid ? verdict.collectedAmount : null,
    });
    const c = byChannel[verdict.channel];
    c.orders++;
    c.customerPaid += customerPaid;
    c.storeRevenue += storeRevenue;
    c.commission += commission;
    c.partnerShare += partnerShare;
  }

  lines.sort((a, b) => a.completedAt.localeCompare(b.completedAt) || a.requestCode.localeCompare(b.requestCode));
  excluded.sort((a, b) => a.completedAt.localeCompare(b.completedAt));
  const sum = (pick: (l: StatementLine) => number, rows = lines) => rows.reduce((s, l) => s + pick(l), 0);
  const netToPartner = sum((l) => l.netToPartner);
  return {
    lines,
    excluded,
    totals: {
      orderCount: lines.length,
      customerPaid: sum((l) => l.customerPaid),
      storeRevenue: sum((l) => l.storeRevenue),
      deliveryToStore: sum((l) => l.deliveryToStore),
      commission: sum((l) => l.commission),
      partnerShare: sum((l) => l.partnerShare),
      heldByPlatform: sum((l) => l.customerPaid, lines.filter((l) => l.holder === "platform")),
      heldByPartner: sum((l) => l.customerPaid, lines.filter((l) => l.holder === "partner")),
      netToPartner,
      direction: netToPartner > 0 ? "platform_to_partner" : netToPartner < 0 ? "partner_to_platform" : "none",
      amountDue: Math.abs(netToPartner),
      byChannel,
      excludedCount: excluded.length,
    },
  };
}
