import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPartnerStatement, classifyOrder, resolveStatementMonth, type StatementOrderInput } from "@/lib/services/partner-monthly-statement";
import { calculateCommission, pickCommissionPolicy, type ResolvedCommissionPolicy } from "@/lib/services/restaurant-commission-policy-service";

const NOW = new Date("2026-12-06T05:00:00Z");
const november = resolveStatementMonth("2026-11", NOW);
const tenPercent: ResolvedCommissionPolicy = { id: "p", source: "organization", mode: "percentage", percentageBps: 1000, fixedPerOrder: 0, enabled: true, note: "" };

let seq = 0;
function order(o: Partial<StatementOrderInput> & { method?: string; paymentStatus?: string; total?: number }): StatementOrderInput {
  seq++;
  const id = o.id || `o${seq}`;
  const method = o.method || "cash_on_delivery";
  return {
    id,
    requestCode: `ZX-${seq}`,
    organizationId: "org",
    title: "Đơn",
    details: { totalAmount: o.total ?? 100_000, paymentMethod: method, paymentId: `pay-${id}`, ...(o.details || {}) },
    updatedAt: new Date("2026-11-10T05:00:00Z"),
    completedAt: o.completedAt === undefined ? new Date("2026-11-10T04:00:00Z") : o.completedAt,
    payments: o.payments || [{ id: `pay-${id}`, method, status: o.paymentStatus || (method === "cash_on_delivery" ? "cash_due" : "paid"), amount: o.total ?? 100_000, createdAt: new Date("2026-11-10T01:00:00Z") }],
    payosLinks: o.payosLinks || [],
  };
}

describe("statement month", () => {
  it("uses the Vietnam calendar month", () => {
    assert.equal(november.start.toISOString(), "2026-10-31T17:00:00.000Z");
    assert.equal(november.end.toISOString(), "2026-11-30T17:00:00.000Z");
    assert.equal(november.closed, true);
    assert.equal(resolveStatementMonth(undefined, NOW).month, "2026-12");
    assert.equal(resolveStatementMonth("2026-12", NOW).closed, false);
  });
  it("rejects malformed and future months", () => {
    for (const bad of ["2026-13", "2026-1", "abc", "2027-01", "2019-12"]) assert.throws(() => resolveStatementMonth(bad, NOW), /STATEMENT_MONTH_INVALID/);
  });
});

describe("who holds the money", () => {
  it("PayOS counts only once paid, on the platform side", () => {
    assert.deepEqual(classifyOrder(order({ method: "payos_qr", paymentStatus: "awaiting_payment" })), { include: false, channel: "payos", reason: "payment_not_received" });
    const paid = classifyOrder(order({ method: "payos_qr", paymentStatus: "paid" }));
    assert.equal(paid.include && paid.holder, "platform");
  });
  it("a paid PayOS link is enough even if the payment row lags", () => {
    const v = classifyOrder(order({ method: "payos_qr", paymentStatus: "awaiting_payment", payosLinks: [{ status: "paid", amount: 100_000, amountPaid: 100_000 }] }));
    assert.equal(v.include, true);
  });
  it("a client-written paymentStatus cannot make a PayOS order count", () => {
    const v = classifyOrder(order({ method: "payos_qr", paymentStatus: "awaiting_payment", details: { paymentStatus: "paid" } }));
    assert.equal(v.include, false);
  });
  it("refunds are excluded whatever the channel", () => {
    assert.equal(classifyOrder(order({ method: "payos_qr", paymentStatus: "refunded" })).include, false);
    assert.equal(classifyOrder(order({ method: "cash_on_delivery", details: { paymentStatus: "refunded" } })).include, false);
  });
  it("cash and the store's own QR are held by the store", () => {
    const cash = classifyOrder(order({ method: "cash_on_delivery" }));
    const qr = classifyOrder(order({ method: "bank_transfer", paymentStatus: "awaiting_payment" }));
    assert.equal(cash.include && cash.holder, "partner");
    assert.equal(qr.include && qr.channel === "store_qr" && qr.holder, "partner");
  });
});

describe("monthly statement", () => {
  it("nets PayOS shares against commission owed on cash orders", () => {
    // Food order shipped by the store: 200k items + 20k delivery paid by the customer, by PayOS.
    const payos = order({ method: "payos_qr", total: 220_000, details: { itemSubtotal: 200_000, deliveryCustomerFee: 20_000, deliveryFulfillmentMode: "external_manual" } });
    // Visa service paid in cash: 100k.
    const cash = order({ method: "cash_on_delivery", total: 100_000 });
    // Unpaid PayOS and a cancelled-then-refunded one are excluded.
    const unpaid = order({ method: "payos_qr", paymentStatus: "awaiting_payment" });
    const refunded = order({ method: "payos_qr", paymentStatus: "refunded" });
    // Completed in October (VN time) → not November.
    const october = order({ completedAt: new Date("2026-10-31T16:59:59Z") });
    const s = buildPartnerStatement({ orders: [payos, cash, unpaid, refunded, october, payos], month: november, policyAt: () => tenPercent });

    assert.equal(s.totals.orderCount, 2);
    const first = s.lines.find((l) => l.requestCode === payos.requestCode)!;
    const second = s.lines.find((l) => l.requestCode === cash.requestCode)!;
    assert.deepEqual([first.storeRevenue, first.deliveryToStore, first.commission, first.partnerShare, first.netToPartner], [200_000, 20_000, 20_000, 200_000, 200_000]);
    assert.deepEqual([second.commission, second.partnerShare, second.platformShare, second.netToPartner], [10_000, 90_000, 10_000, -10_000]);
    assert.equal(s.totals.heldByPlatform, 220_000);
    assert.equal(s.totals.heldByPartner, 100_000);
    assert.equal(s.totals.commission, 30_000);
    assert.equal(s.totals.netToPartner, 190_000);
    assert.equal(s.totals.direction, "platform_to_partner");
    assert.equal(s.totals.byChannel.payos.orders, 1);
    assert.equal(s.totals.byChannel.cash.customerPaid, 100_000);
    assert.deepEqual(s.excluded.map((x) => x.reason).sort(), ["payment_not_received", "refunded"]);
  });

  it("a store paid only in cash owes the platform its commission", () => {
    const s = buildPartnerStatement({ orders: [order({}), order({ method: "bank_transfer", total: 50_000 })], month: november, policyAt: () => ({ ...tenPercent, mode: "hybrid", fixedPerOrder: 2_000 }) });
    assert.equal(s.totals.commission, 12_000 + 7_000);
    assert.equal(s.totals.netToPartner, -19_000);
    assert.equal(s.totals.direction, "partner_to_platform");
    assert.equal(s.totals.amountDue, 19_000);
  });

  it("uses the policy in force when each order completed", () => {
    const early = order({ completedAt: new Date("2026-11-03T03:00:00Z") });
    const late = order({ completedAt: new Date("2026-11-20T03:00:00Z") });
    const change = new Date("2026-11-15T00:00:00Z");
    const s = buildPartnerStatement({ orders: [early, late], month: november, policyAt: (at) => (at < change ? { ...tenPercent, enabled: false } : tenPercent) });
    assert.deepEqual(s.lines.map((l) => l.commission), [0, 10_000]);
  });

  it("keeps the delivery subsidy on the platform side only for platform-dispatched deliveries", () => {
    const dispatched = order({ method: "payos_qr", total: 115_000, details: { itemSubtotal: 100_000, deliveryCustomerFee: 15_000, deliverySubsidy: 5_000, driverDispatchRequired: true } });
    const s = buildPartnerStatement({ orders: [dispatched], month: november, policyAt: () => ({ ...tenPercent, enabled: false }) });
    assert.equal(s.lines[0].deliveryToStore, -5_000);
    assert.equal(s.lines[0].partnerShare, 95_000);
  });

  it("flags a PayOS amount different from the order total", () => {
    const s = buildPartnerStatement({ orders: [order({ method: "payos_qr", payosLinks: [{ status: "paid", amount: 100_000, amountPaid: 120_000 }] })], month: november, policyAt: () => tenPercent });
    assert.equal(s.lines[0].collectedAmount, 120_000);
  });
});

describe("platform commission policy", () => {
  type Row = Parameters<typeof pickCommissionPolicy>[0][number];
  const base = { id: "x", scope: "global", organizationId: null, mode: "percentage", percentageBps: 0, fixedPerOrder: 0, enabled: true, effectiveFrom: null, effectiveTo: null, note: null, updatedByUserId: null, createdAt: new Date("2026-01-01T00:00:00Z"), updatedAt: new Date("2026-01-01T00:00:00Z") } satisfies Row;
  const at = new Date("2026-11-10T00:00:00Z");

  it("charges 25% when no global policy was ever saved", () => {
    const p = pickCommissionPolicy([], "org", at);
    assert.equal(p.source, "default");
    assert.equal(calculateCommission(p, 200_000, 1), 50_000);
  });
  it("a disabled global policy means no fee; a disabled store rate falls back to the global one", () => {
    assert.equal(calculateCommission(pickCommissionPolicy([{ ...base, enabled: false, percentageBps: 2500 }], "org", at), 100_000, 1), 0);
    const rows: Row[] = [{ ...base, percentageBps: 2000 }, { ...base, id: "o", scope: "organization", organizationId: "org", percentageBps: 500, enabled: false }];
    assert.equal(pickCommissionPolicy(rows, "org", at).percentageBps, 2000);
    rows[1] = { ...rows[1], enabled: true };
    assert.equal(pickCommissionPolicy(rows, "org", at).source, "organization");
  });
  it("uses the version in force at the instant, so a later change keeps past months", () => {
    const change = new Date("2026-12-01T00:00:00Z");
    const rows: Row[] = [
      { ...base, id: "old", percentageBps: 2500, effectiveTo: change },
      { ...base, id: "new", percentageBps: 1500, effectiveFrom: change, createdAt: change },
    ];
    assert.equal(pickCommissionPolicy(rows, "org", at).percentageBps, 2500);
    assert.equal(pickCommissionPolicy(rows, "org", new Date("2026-12-02T00:00:00Z")).percentageBps, 1500);
    assert.equal(pickCommissionPolicy(rows, "org", change).percentageBps, 1500, "the boundary belongs to the new version");
  });
});
