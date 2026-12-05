import { and, asc, eq, gte, inArray, isNotNull, lt, or } from "drizzle-orm";
import { getDb } from "@/db";
import {
  operationsAuditLogs,
  organizationMembers,
  organizations,
  partnerMonthlyPayouts,
  paymentTransactions,
  payosPaymentLinks,
  restaurantCommissionPolicies,
  serviceRequestStatusHistory,
  serviceRequests,
} from "@/db/schema";
import { PAYOS_PURPOSES } from "@/lib/payments/payos/registry";
import { COMPLETED_STATUS } from "@/lib/services/partner-revenue";
import {
  buildPartnerStatement,
  resolveStatementMonth,
  type PartnerStatement,
  type StatementMonth,
  type StatementOrderInput,
  type StatementTotals,
} from "@/lib/services/partner-monthly-statement";
import { pickCommissionPolicy, type ResolvedCommissionPolicy } from "@/lib/services/restaurant-commission-policy-service";

// Monthly revenue and payouts per store, for the admin (every store) and for a store (its own,
// read-only). Figures come from service_requests, payment_transactions and payos_payment_links
// only; nothing a client sends is trusted. Only admins write (mark paid / unpaid).

const CHUNK = 500;
type PayoutRow = typeof partnerMonthlyPayouts.$inferSelect;
type OrganizationInfo = { id: string; code: string; name: string; type: string; status: string };

export type PayoutView = {
  status: "paid" | "unpaid";
  paidOn: string | null;
  note: string | null;
  markedAt: string | null;
  /** Net recorded when it was marked paid. */
  recordedNetToPartner: number | null;
  /** Marked paid, but orders changed since (late completion, refund): recheck the transfer. */
  changedSinceMarked: boolean;
};

export type StatementSummaryRow = { organization: OrganizationInfo; totals: StatementTotals; payout: PayoutView; commissionPolicy: ResolvedCommissionPolicy };

function chunks<T>(items: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) out.push(items.slice(i, i + CHUNK));
  return out;
}

/** The instant whose commission policy describes the month: its last moment, or now while it runs. */
function policyMoment(m: StatementMonth) {
  return m.closed ? new Date(m.end.getTime() - 1) : new Date();
}

function monthView(m: StatementMonth) {
  return { month: m.month, timeZone: m.timeZone, start: m.start.toISOString(), end: m.end.toISOString(), closed: m.closed };
}

function payoutView(row: PayoutRow | undefined, totals: StatementTotals): PayoutView {
  if (!row || row.status !== "paid") {
    return { status: "unpaid", paidOn: null, note: row?.note || null, markedAt: null, recordedNetToPartner: null, changedSinceMarked: false };
  }
  return {
    status: "paid",
    paidOn: row.paidOn,
    note: row.note,
    markedAt: row.markedAt ? row.markedAt.toISOString() : null,
    recordedNetToPartner: Number(row.netToPartner),
    changedSinceMarked: Number(row.netToPartner) !== totals.netToPartner || row.orderCount !== totals.orderCount,
  };
}

function cleanNote(value: unknown): string | null {
  const text = String(value ?? "").trim().slice(0, 1000);
  return text || null;
}

function validPaidOn(value: unknown, now: Date): string {
  const text = String(value ?? "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const d = m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null;
  if (!d || d.toISOString().slice(0, 10) !== text) throw new Error("PAYOUT_PAID_ON_INVALID");
  // A transfer date cannot be in the future (one day of slack for time zones).
  if (d.getTime() > now.getTime() + 86_400_000) throw new Error("PAYOUT_PAID_ON_INVALID");
  return text;
}

export class PartnerMonthlyStatementService {
  /** Completed orders whose completion may fall in the month, with their payment facts, per store. */
  async loadOrders(month: StatementMonth, organizationId?: string): Promise<Map<string, StatementOrderInput[]>> {
    const db = getDb();
    const where = [
      eq(serviceRequests.status, COMPLETED_STATUS),
      isNotNull(serviceRequests.assignedOrganizationId),
      // Completion lies between creation and the last update.
      gte(serviceRequests.updatedAt, month.start),
      lt(serviceRequests.createdAt, month.end),
    ];
    if (organizationId) where.push(eq(serviceRequests.assignedOrganizationId, organizationId));
    const rows = await db.select({
      id: serviceRequests.id,
      requestCode: serviceRequests.requestCode,
      organizationId: serviceRequests.assignedOrganizationId,
      title: serviceRequests.title,
      details: serviceRequests.details,
      updatedAt: serviceRequests.updatedAt,
    }).from(serviceRequests).where(and(...where));
    const ids = rows.map((r) => r.id);

    const completedAt = new Map<string, Date>();
    const payments = new Map<string, StatementOrderInput["payments"]>();
    const linksByPayment = new Map<string, StatementOrderInput["payosLinks"]>();
    for (const part of chunks(ids)) {
      const [history, pays] = await Promise.all([
        db.select({ requestId: serviceRequestStatusHistory.requestId, createdAt: serviceRequestStatusHistory.createdAt })
          .from(serviceRequestStatusHistory)
          .where(and(inArray(serviceRequestStatusHistory.requestId, part), eq(serviceRequestStatusHistory.toStatus, COMPLETED_STATUS)))
          .orderBy(asc(serviceRequestStatusHistory.createdAt)),
        db.select({ id: paymentTransactions.id, requestId: paymentTransactions.requestId, method: paymentTransactions.method, status: paymentTransactions.status, amount: paymentTransactions.amount, createdAt: paymentTransactions.createdAt })
          .from(paymentTransactions)
          .where(inArray(paymentTransactions.requestId, part)),
      ]);
      for (const h of history) if (!completedAt.has(h.requestId)) completedAt.set(h.requestId, h.createdAt);
      for (const p of pays) {
        const list = payments.get(p.requestId) || [];
        list.push({ id: p.id, method: p.method, status: p.status, amount: Number(p.amount), createdAt: p.createdAt });
        payments.set(p.requestId, list);
      }
    }
    const platformPaymentIds = [...payments.values()].flat().filter((p) => p.method === "payos_qr").map((p) => p.id);
    for (const part of chunks(platformPaymentIds)) {
      const links = await db.select({ referenceId: payosPaymentLinks.referenceId, status: payosPaymentLinks.status, amount: payosPaymentLinks.amount, amountPaid: payosPaymentLinks.amountPaid })
        .from(payosPaymentLinks)
        .where(and(eq(payosPaymentLinks.purpose, PAYOS_PURPOSES.order), inArray(payosPaymentLinks.referenceId, part)));
      for (const l of links) {
        const list = linksByPayment.get(l.referenceId) || [];
        list.push({ status: l.status, amount: Number(l.amount), amountPaid: l.amountPaid === null ? null : Number(l.amountPaid) });
        linksByPayment.set(l.referenceId, list);
      }
    }

    const byOrganization = new Map<string, StatementOrderInput[]>();
    for (const r of rows) {
      if (!r.organizationId) continue;
      const orderPayments = payments.get(r.id) || [];
      const input: StatementOrderInput = {
        id: r.id,
        requestCode: r.requestCode,
        organizationId: r.organizationId,
        title: r.title,
        details: (r.details || {}) as Record<string, unknown>,
        updatedAt: r.updatedAt,
        completedAt: completedAt.get(r.id) || null,
        payments: orderPayments,
        payosLinks: orderPayments.flatMap((p) => linksByPayment.get(p.id) || []),
      };
      const list = byOrganization.get(r.organizationId) || [];
      list.push(input);
      byOrganization.set(r.organizationId, list);
    }
    return byOrganization;
  }

  private async policyResolver() {
    const rows = await getDb().select().from(restaurantCommissionPolicies);
    return (organizationId: string) => (at: Date): ResolvedCommissionPolicy => pickCommissionPolicy(rows, organizationId, at);
  }

  private async payouts(month: string, organizationId?: string) {
    const where = [eq(partnerMonthlyPayouts.periodMonth, month)];
    if (organizationId) where.push(eq(partnerMonthlyPayouts.organizationId, organizationId));
    const rows = await getDb().select().from(partnerMonthlyPayouts).where(and(...where));
    return new Map(rows.map((r) => [r.organizationId, r]));
  }

  private async organization(organizationId: string): Promise<OrganizationInfo> {
    const org = (await getDb().select({ id: organizations.id, code: organizations.code, name: organizations.name, type: organizations.type, status: organizations.status }).from(organizations).where(eq(organizations.id, organizationId)).limit(1))[0];
    if (!org) throw new Error("ORGANIZATION_NOT_FOUND");
    return org;
  }

  /** Every store with orders (or a payout record) in the month, largest amount due first. */
  async adminMonth(monthInput?: string | null) {
    const month = resolveStatementMonth(monthInput);
    const [orders, policyFor, payouts] = await Promise.all([this.loadOrders(month), this.policyResolver(), this.payouts(month.month)]);
    // Every active store is listed, even with no orders this month, so the admin sees the whole
    // partner base; stores that were deactivated still appear if they have orders or a payout.
    const orgIds = [...new Set([...orders.keys(), ...payouts.keys()])];
    const orgFields = { id: organizations.id, code: organizations.code, name: organizations.name, type: organizations.type, status: organizations.status };
    const orgs = await getDb().select(orgFields).from(organizations)
      .where(orgIds.length ? or(eq(organizations.status, "active"), inArray(organizations.id, orgIds)) : eq(organizations.status, "active"));
    const rows: StatementSummaryRow[] = orgs.map((organization) => {
      const policyAt = policyFor(organization.id);
      const { totals } = buildPartnerStatement({ orders: orders.get(organization.id) || [], month, policyAt });
      return { organization, totals, payout: payoutView(payouts.get(organization.id), totals), commissionPolicy: policyAt(policyMoment(month)) };
    });
    const hasActivity = (r: StatementSummaryRow) => r.totals.orderCount > 0 || r.totals.excludedCount > 0 || r.payout.status === "paid";
    // Stores with activity first (largest amount due first), then the quiet ones by name.
    rows.sort((a, b) => Number(hasActivity(b)) - Number(hasActivity(a)) || b.totals.amountDue - a.totals.amountDue || a.organization.name.localeCompare(b.organization.name));
    const active = rows.filter(hasActivity);
    const add = (pick: (t: StatementTotals) => number) => active.reduce((s, r) => s + pick(r.totals), 0);
    const open = active.filter((r) => r.payout.status !== "paid");
    return {
      ...monthView(month),
      currency: "VND",
      /** Global platform rate for this month (what a store without its own rate pays). */
      platformPolicy: policyFor("")(policyMoment(month)),
      /** Global platform rate in force now (what the admin edits). */
      currentPlatformPolicy: policyFor("")(new Date()),
      rows,
      totals: {
        /** Stores with orders (or a payout) this month; `allStores` counts every listed store. */
        stores: active.length,
        allStores: rows.length,
        orderCount: add((t) => t.orderCount),
        customerPaid: add((t) => t.customerPaid),
        storeRevenue: add((t) => t.storeRevenue),
        commission: add((t) => t.commission),
        heldByPlatform: add((t) => t.heldByPlatform),
        heldByPartner: add((t) => t.heldByPartner),
        /** Still to transfer to stores / still to collect from stores (unpaid rows only). */
        platformOwesOpen: open.reduce((s, r) => s + Math.max(0, r.totals.netToPartner), 0),
        partnersOweOpen: open.reduce((s, r) => s + Math.max(0, -r.totals.netToPartner), 0),
        paidStores: active.length - open.length,
      },
    };
  }

  /** One store's month with every order line. */
  async organizationMonth(organizationId: string, monthInput?: string | null) {
    const month = resolveStatementMonth(monthInput);
    const [organization, orders, policyFor, payouts] = await Promise.all([
      this.organization(organizationId),
      this.loadOrders(month, organizationId),
      this.policyResolver(),
      this.payouts(month.month, organizationId),
    ]);
    const policyAt = policyFor(organizationId);
    const statement: PartnerStatement = buildPartnerStatement({ orders: orders.get(organizationId) || [], month, policyAt });
    return {
      ...monthView(month),
      currency: "VND",
      organization,
      commissionPolicy: policyAt(policyMoment(month)),
      /** This store's rate in force now (what the admin edits). */
      currentCommissionPolicy: policyAt(new Date()),
      ...statement,
      payout: payoutView(payouts.get(organizationId), statement.totals),
    };
  }

  /** A store reads its own month. Membership of the store is required. */
  async partnerMonth(userId: string, organizationId: string, monthInput?: string | null) {
    const member = (await getDb().select({ userId: organizationMembers.userId }).from(organizationMembers).where(and(eq(organizationMembers.userId, userId), eq(organizationMembers.organizationId, organizationId), eq(organizationMembers.isActive, true))).limit(1))[0];
    if (!member) throw new Error("PARTNER_FORBIDDEN");
    return this.organizationMonth(organizationId, monthInput);
  }

  /** Admin records that the month was settled (the transfer either way happened on `paidOn`). */
  async markPaid(adminUserId: string, organizationId: string, input: { month?: unknown; paidOn?: unknown; note?: unknown }) {
    const now = new Date();
    const statement = await this.organizationMonth(organizationId, typeof input.month === "string" ? input.month : null);
    if (!statement.closed) throw new Error("PAYOUT_MONTH_NOT_CLOSED");
    if (!statement.totals.orderCount) throw new Error("PAYOUT_NOTHING_TO_SETTLE");
    const paidOn = validPaidOn(input.paidOn, now);
    if (paidOn < statement.month) throw new Error("PAYOUT_PAID_ON_INVALID");
    const note = cleanNote(input.note);
    const { totals } = statement;
    const values = {
      status: "paid",
      netToPartner: totals.netToPartner,
      orderCount: totals.orderCount,
      paidOn,
      note,
      snapshot: { totals, commissionPolicy: statement.commissionPolicy, markedAt: now.toISOString() },
      markedByUserId: adminUserId,
      markedAt: now,
      updatedAt: now,
    };
    const db = getDb();
    return db.transaction(async (tx) => {
      const before = (await tx.select().from(partnerMonthlyPayouts).where(and(eq(partnerMonthlyPayouts.organizationId, organizationId), eq(partnerMonthlyPayouts.periodMonth, statement.month))).for("update").limit(1))[0] || null;
      const [row] = await tx.insert(partnerMonthlyPayouts).values({ organizationId, periodMonth: statement.month, ...values })
        .onConflictDoUpdate({ target: [partnerMonthlyPayouts.organizationId, partnerMonthlyPayouts.periodMonth], set: values })
        .returning();
      await tx.insert(operationsAuditLogs).values({ actorUserId: adminUserId, area: "partner_monthly_payout", action: "mark_paid", targetType: "partner_monthly_payout", targetId: row.id, beforeState: before, afterState: row, metadata: { organizationId, month: statement.month } });
      return payoutView(row, totals);
    });
  }

  /** Admin undoes a "paid" mark (wrong store/month). The history stays in the audit log. */
  async markUnpaid(adminUserId: string, organizationId: string, input: { month?: unknown; note?: unknown }) {
    const month = resolveStatementMonth(typeof input.month === "string" ? input.month : null);
    const db = getDb();
    return db.transaction(async (tx) => {
      const before = (await tx.select().from(partnerMonthlyPayouts).where(and(eq(partnerMonthlyPayouts.organizationId, organizationId), eq(partnerMonthlyPayouts.periodMonth, month.month))).for("update").limit(1))[0];
      if (!before || before.status !== "paid") throw new Error("PAYOUT_NOT_PAID");
      const now = new Date();
      const [row] = await tx.update(partnerMonthlyPayouts).set({ status: "unpaid", paidOn: null, markedAt: null, markedByUserId: adminUserId, note: cleanNote(input.note), updatedAt: now })
        .where(eq(partnerMonthlyPayouts.id, before.id)).returning();
      await tx.insert(operationsAuditLogs).values({ actorUserId: adminUserId, area: "partner_monthly_payout", action: "mark_unpaid", targetType: "partner_monthly_payout", targetId: row.id, beforeState: before, afterState: row, metadata: { organizationId, month: month.month } });
      return { status: "unpaid" as const };
    });
  }
}

export const partnerMonthlyStatementService = new PartnerMonthlyStatementService();

// --- CSV --------------------------------------------------------------------------------------

const cell = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`;
export function toCsv(rows: unknown[][]): string {
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
}

export function summaryCsv(data: Awaited<ReturnType<PartnerMonthlyStatementService["adminMonth"]>>): string {
  return toCsv([
    ["month", "storeCode", "storeName", "orders", "customerPaid", "storeRevenue", "payosQr", "wechatPay", "cash", "storeQr", "heldByPlatform", "heldByPartner", "commission", "partnerShare", "netToPartner", "direction", "payoutStatus", "paidOn", "note"],
    ...data.rows.map((r) => [
      data.month, r.organization.code, r.organization.name, r.totals.orderCount, r.totals.customerPaid, r.totals.storeRevenue,
      r.totals.byChannel.payos.customerPaid, r.totals.byChannel.wechat_pay.customerPaid, r.totals.byChannel.cash.customerPaid, r.totals.byChannel.store_qr.customerPaid,
      r.totals.heldByPlatform, r.totals.heldByPartner, r.totals.commission, r.totals.partnerShare, r.totals.netToPartner, r.totals.direction,
      r.payout.status, r.payout.paidOn || "", r.payout.note || "",
    ]),
  ]);
}

export function ordersCsv(data: Awaited<ReturnType<PartnerMonthlyStatementService["organizationMonth"]>>): string {
  return toCsv([
    ["month", "storeCode", "requestCode", "completedAt", "title", "channel", "moneyHolder", "customerPaid", "storeRevenue", "deliveryToStore", "commission", "partnerShare", "platformShare", "netToPartner", "collectedByPayos"],
    ...data.lines.map((l) => [data.month, data.organization.code, l.requestCode, l.completedAt, l.title, l.channel, l.holder, l.customerPaid, l.storeRevenue, l.deliveryToStore, l.commission, l.partnerShare, l.platformShare, l.netToPartner, l.collectedAmount ?? ""]),
    ...data.excluded.map((x) => [data.month, data.organization.code, x.requestCode, x.completedAt, `EXCLUDED: ${x.reason}`, x.channel, "", x.customerPaid, "", "", "", "", "", "", ""]),
  ]);
}

export function csvResponse(csv: string, filename: string) {
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${filename}"`, "cache-control": "no-store" } });
}
