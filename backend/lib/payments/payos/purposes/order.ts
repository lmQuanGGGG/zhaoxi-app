import { and, eq, inArray, lt, notExists, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { modules, paymentEvents, paymentTransactions, payosPaymentLinks, serviceRequestStatusHistory, serviceRequests } from "@/db/schema";
import { backendPublicOrigin, payosConfigured, payosOrderExpiryMinutes } from "@/lib/payments/payos/config";
import { closePayosLink, latestPayosLink, openPayosLink, payosCheckoutView, syncPayosLink, type PayosCheckoutView } from "@/lib/payments/payos/links";
import { payosDescription } from "@/lib/payments/payos/order-code";
import { PAYOS_PURPOSES, registerPayosPurpose, type PayosAfterCommit, type PayosTx } from "@/lib/payments/payos/registry";
import { customerMobilePushService } from "@/lib/services/customer-mobile-push-service";
import { partnerWebPushService } from "@/lib/services/partner-web-push-service";
import { paymentService } from "@/lib/services/payment-service";

// Customer orders paid by PayOS QR (payment method "payos_qr").
//
// The order is created as usual ("assigned" to the store) with a payment "awaiting_payment" whose
// expires_at is the payment deadline. The store does not see the order and cannot accept it until
// the payment is "paid" (see the partner queue filter and accept gates); the store is alerted at
// that moment. If the deadline passes or the customer cancels, the payment and the order are
// cancelled. A payment that still arrives after that is recorded as an exception to refund.

export const PAYOS_ORDER_METHOD = "payos_qr";
const CLOSABLE_ORDER_STATUSES = ["new", "reviewing", "assigned"] as const;

type Details = Record<string, unknown>;
type Payment = typeof paymentTransactions.$inferSelect;
type Order = typeof serviceRequests.$inferSelect;

function details(order: Order): Details {
  return (order.details || {}) as Details;
}

async function lockPayment(tx: PayosTx, paymentId: string) {
  return (await tx.select().from(paymentTransactions).where(eq(paymentTransactions.id, paymentId)).for("update").limit(1))[0] || null;
}

async function loadOrder(tx: PayosTx, requestId: string) {
  return (await tx.select().from(serviceRequests).where(eq(serviceRequests.id, requestId)).for("update").limit(1))[0] || null;
}

/** Cancels an unpaid PayOS payment and its order (if the store has not taken it yet). */
async function closeOrderPayment(tx: PayosTx, payment: Payment, reason: "cancelled" | "expired", source: string, actorUserId?: string | null): Promise<PayosAfterCommit> {
  if (!["pending", "awaiting_payment"].includes(payment.status)) return;
  await paymentService.updateStatus(payment.id, "cancelled", `payos:${source}`, { reason }, tx);
  const order = await loadOrder(tx, payment.requestId);
  if (!order || !(CLOSABLE_ORDER_STATUSES as readonly string[]).includes(order.status)) return;
  const note = reason === "expired" ? "PAYMENT_PAYOS_EXPIRED" : "PAYMENT_PAYOS_CANCELLED";
  const now = new Date();
  const current = details(order);
  await tx.update(serviceRequests).set({
    status: "cancelled",
    details: {
      ...current,
      paymentStatus: "cancelled",
      paymentUpdatedAt: now.toISOString(),
      cancelledAt: now.toISOString(),
      cancelReason: note,
      ...(current.fulfillmentStage !== undefined || current.deliveryFulfillmentMode ? { fulfillmentStage: "cancelled", deliveryStage: "cancelled" } : {}),
    },
    updatedAt: now,
  }).where(eq(serviceRequests.id, order.id));
  await tx.insert(serviceRequestStatusHistory).values({ requestId: order.id, fromStatus: order.status, toStatus: "cancelled", changedByUserId: actorUserId || null, note });
  return () => customerMobilePushService.notifyRequestEventAfterResponse({ requestId: order.id, note, toStatus: "cancelled", actorUserId: actorUserId || null });
}

registerPayosPurpose(PAYOS_PURPOSES.order, {
  async onPaid({ tx, link, source, previousStatus }) {
    const payment = await lockPayment(tx, link.referenceId);
    if (!payment) {
      console.error("[payos] paid link for a missing order payment", link.orderCode, link.referenceId);
      return;
    }
    const order = await loadOrder(tx, payment.requestId);
    const now = new Date();
    const facts = { orderCode: link.orderCode, amountPaid: link.amountPaid, source };

    if (payment.status === "paid") return;
    if (["pending", "awaiting_payment"].includes(payment.status)) {
      await paymentService.updateStatus(payment.id, "paid", `payos:${source}`, facts, tx);
      await tx.update(paymentTransactions).set({
        providerReference: String(link.orderCode),
        checkoutPayload: { ...((payment.checkoutPayload || {}) as Details), mode: "payos_paid", orderCode: link.orderCode, paidAt: now.toISOString() },
        updatedAt: now,
      }).where(eq(paymentTransactions.id, payment.id));
      if (!order) return;
      const fresh = (await tx.select().from(serviceRequests).where(eq(serviceRequests.id, order.id)).limit(1))[0] || order;
      await tx.update(serviceRequests).set({
        details: { ...details(fresh), paymentStatus: "paid", paymentPaidAt: now.toISOString(), paymentVerificationStatus: "payos_confirmed", paymentOrderCode: link.orderCode },
        updatedAt: now,
      }).where(eq(serviceRequests.id, order.id));
      await tx.insert(serviceRequestStatusHistory).values({ requestId: order.id, fromStatus: order.status, toStatus: order.status, note: "PAYMENT_PAYOS_PAID" });
      const moduleCode = (await tx.select({ code: modules.code }).from(modules).where(eq(modules.id, order.moduleId)).limit(1))[0]?.code || null;
      return () => {
        customerMobilePushService.notifyRequestEventAfterResponse({ requestId: order.id, note: "PAYMENT_PAYOS_PAID", toStatus: order.status });
        if (order.assignedOrganizationId && !["cancelled", "rejected", "completed"].includes(order.status)) {
          partnerWebPushService.notifyPaidOrderAfterResponse(order.assignedOrganizationId, {
            id: order.id, requestCode: order.requestCode, customerName: order.customerName, amount: String(link.amountPaid || link.amount), currency: "VND", moduleCode,
          });
        }
      };
    }

    // Money arrived for a payment we had already closed (expired/cancelled, previous link status
    // `previousStatus`). Keep it visible for a refund instead of silently reviving the order.
    await tx.insert(paymentEvents).values({ paymentId: payment.id, eventType: "PAYOS_PAID_AFTER_CLOSE", payload: { ...facts, previousLinkStatus: previousStatus, paymentStatus: payment.status } });
    if (!order) return;
    await tx.update(serviceRequests).set({
      details: {
        ...details(order),
        paymentException: { code: "PAYOS_PAID_AFTER_CANCEL", orderCode: link.orderCode, amount: link.amountPaid || link.amount, currency: "VND", at: now.toISOString(), requiresRefund: true },
      },
      updatedAt: now,
    }).where(eq(serviceRequests.id, order.id));
    await tx.insert(serviceRequestStatusHistory).values({ requestId: order.id, fromStatus: order.status, toStatus: order.status, note: "PAYMENT_PAYOS_PAID_AFTER_CANCEL" });
    return () => customerMobilePushService.notifyRequestEventAfterResponse({ requestId: order.id, note: "PAYMENT_PAYOS_PAID_AFTER_CANCEL", toStatus: order.status });
  },

  async onClosed({ tx, link, reason, source }) {
    const payment = await lockPayment(tx, link.referenceId);
    if (!payment) return;
    const actor = typeof (link.metadata as Details)?.closedByUserId === "string" ? String((link.metadata as Details).closedByUserId) : null;
    return closeOrderPayment(tx, payment, reason, source, actor);
  },
});

// ─── Used by the API routes ───────────────────────────────────────────────────────────────────

export type OrderPayosState = {
  paymentId: string;
  requestId: string;
  paymentStatus: string;
  orderStatus: string | null;
  /** Payment deadline (ISO). */
  expiresAt: string | null;
  checkout: PayosCheckoutView | null;
};

async function paymentAndOrder(paymentId: string) {
  const db = getDb();
  const payment = (await db.select().from(paymentTransactions).where(eq(paymentTransactions.id, paymentId)).limit(1))[0];
  if (!payment) throw new Error("PAYMENT_NOT_FOUND");
  if (payment.method !== PAYOS_ORDER_METHOD) throw new Error("PAYMENT_METHOD_NOT_PAYOS");
  const order = (await db.select().from(serviceRequests).where(eq(serviceRequests.id, payment.requestId)).limit(1))[0] || null;
  return { payment, order };
}

async function stateOf(paymentId: string, link: Awaited<ReturnType<typeof latestPayosLink>>): Promise<OrderPayosState> {
  const { payment, order } = await paymentAndOrder(paymentId);
  return {
    paymentId: payment.id,
    requestId: payment.requestId,
    paymentStatus: payment.status,
    orderStatus: order?.status || null,
    expiresAt: payment.expiresAt ? payment.expiresAt.toISOString() : null,
    checkout: link ? await payosCheckoutView(link) : null,
  };
}

/** Closes a payment past its deadline that never got (or lost) a PayOS link. */
async function expireWithoutLink(paymentId: string) {
  const afterCommit: PayosAfterCommit[] = [];
  await getDb().transaction(async (tx) => {
    const payment = await lockPayment(tx, paymentId);
    if (payment) afterCommit.push(await closeOrderPayment(tx, payment, "expired", "deadline"));
  });
  for (const task of afterCommit) if (typeof task === "function") await task();
}

/** Returns the order's QR, creating the PayOS link the first time. */
export async function startOrderPayosCheckout(paymentId: string): Promise<OrderPayosState> {
  const { payment, order } = await paymentAndOrder(paymentId);
  if (!order) throw new Error("REQUEST_NOT_FOUND");
  const latest = await latestPayosLink(PAYOS_PURPOSES.order, payment.id);
  if (payment.status === "paid" || !["pending", "awaiting_payment"].includes(payment.status)) return stateOf(payment.id, latest);
  if (["cancelled", "rejected", "completed"].includes(order.status)) throw new Error("ORDER_CLOSED");
  if (String(payment.currency).toUpperCase() !== "VND") throw new Error("PAYOS_VND_REQUIRED");

  const deadline = payment.expiresAt || new Date(payment.createdAt.getTime() + payosOrderExpiryMinutes() * 60_000);
  if (deadline.getTime() <= Date.now() + 60_000) {
    if (latest && ["pending", "creating"].includes(latest.status)) await closePayosLink(latest, "expired", "deadline");
    else await expireWithoutLink(payment.id);
    throw new Error("PAYMENT_EXPIRED");
  }
  const origin = backendPublicOrigin();
  const back = `${origin}/api/payos/return?requestId=${encodeURIComponent(order.id)}`;
  const link = await openPayosLink({
    purpose: PAYOS_PURPOSES.order,
    referenceId: payment.id,
    amount: Math.round(Number(payment.amount)),
    description: payosDescription("ZX", order.requestCode),
    expiresAt: deadline,
    returnUrl: back,
    cancelUrl: back,
    buyerName: order.customerName,
    buyerPhone: order.customerPhone,
    items: [{ name: (order.title || order.requestCode).slice(0, 100), quantity: 1, price: Math.round(Number(payment.amount)) }],
    metadata: { paymentTransactionId: payment.id, requestId: order.id, requestCode: order.requestCode },
  });
  if (link.status === "pending" && payment.providerReference !== String(link.orderCode)) {
    await getDb().update(paymentTransactions).set({
      providerReference: String(link.orderCode),
      expiresAt: deadline,
      checkoutPayload: { ...((payment.checkoutPayload || {}) as Details), mode: "payos", orderCode: link.orderCode, checkoutUrl: link.checkoutUrl, expiresAt: deadline.toISOString() },
      updatedAt: new Date(),
    }).where(eq(paymentTransactions.id, payment.id));
    await getDb().insert(paymentEvents).values({ paymentId: payment.id, eventType: "PAYOS_LINK_CREATED", payload: { orderCode: link.orderCode, expiresAt: deadline.toISOString() } });
  }
  return stateOf(payment.id, link);
}

/** Current state; checks with PayOS (at most every few seconds) while the QR is open. */
export async function orderPayosState(paymentId: string, options: { sync?: boolean } = {}): Promise<OrderPayosState> {
  const { payment } = await paymentAndOrder(paymentId);
  let link = await latestPayosLink(PAYOS_PURPOSES.order, payment.id);
  if (options.sync !== false && link) {
    try { link = await syncPayosLink(link, { source: "poll" }); }
    catch (error) { console.error("[payos] poll sync failed", link.orderCode, error); }
  }
  if (!link && ["pending", "awaiting_payment"].includes(payment.status) && payment.expiresAt && payment.expiresAt.getTime() < Date.now()) {
    await expireWithoutLink(payment.id);
  }
  return stateOf(payment.id, link);
}

/** The customer gives up on paying: cancel the QR at PayOS, the payment and the order. */
export async function cancelOrderPayos(paymentId: string, actorUserId: string): Promise<OrderPayosState> {
  const { payment } = await paymentAndOrder(paymentId);
  if (!["pending", "awaiting_payment"].includes(payment.status)) throw new Error("PAYMENT_NOT_CANCELLABLE");
  const link = await latestPayosLink(PAYOS_PURPOSES.order, payment.id);
  if (link && ["pending", "creating"].includes(link.status)) {
    await getDb().update(payosPaymentLinks).set({ metadata: { ...((link.metadata || {}) as Details), closedByUserId: actorUserId } }).where(eq(payosPaymentLinks.id, link.id));
    const result = await closePayosLink({ ...link, metadata: { ...((link.metadata || {}) as Details), closedByUserId: actorUserId } }, "cancelled", "customer");
    if (result.link.status === "paid") throw new Error("PAYMENT_ALREADY_PAID");
  } else {
    const afterCommit: PayosAfterCommit[] = [];
    await getDb().transaction(async (tx) => {
      const locked = await lockPayment(tx, payment.id);
      if (locked) afterCommit.push(await closeOrderPayment(tx, locked, "cancelled", "customer", actorUserId));
    });
    for (const task of afterCommit) if (typeof task === "function") await task();
  }
  return orderPayosState(payment.id, { sync: false });
}

/** Sweep: unpaid QR orders whose deadline passed without any PayOS link (customer never opened the QR). */
export async function sweepUnpaidPayosOrders(limit = 20) {
  if (!payosConfigured()) return { expired: 0 };
  const rows = await getDb().select({ id: paymentTransactions.id }).from(paymentTransactions).where(and(
    eq(paymentTransactions.method, PAYOS_ORDER_METHOD),
    inArray(paymentTransactions.status, ["pending", "awaiting_payment"]),
    lt(paymentTransactions.expiresAt, new Date(Date.now() - 60_000)),
    notExists(getDb().select({ id: payosPaymentLinks.id }).from(payosPaymentLinks).where(and(
      eq(payosPaymentLinks.purpose, PAYOS_PURPOSES.order),
      sql`${payosPaymentLinks.referenceId} = ${paymentTransactions.id}::text`,
      inArray(payosPaymentLinks.status, ["creating", "pending", "paid"]),
    ))),
  )).limit(limit);
  for (const row of rows) {
    try { await expireWithoutLink(row.id); } catch (error) { console.error("[payos] expire unpaid order failed", row.id, error); }
  }
  return { expired: rows.length };
}
