import crypto from "node:crypto";
import QRCode from "qrcode";
import { and, asc, desc, eq, inArray, isNull, lt, or } from "drizzle-orm";
import { getDb } from "@/db";
import { paymentProviderEvents, payosPaymentLinks } from "@/db/schema";
import { PayosApiError, PayosClient, PayosNetworkError, type PayosLinkInfo } from "@/lib/payments/payos/client";
import { payosBankName } from "@/lib/payments/payos/banks";
import { payosConfig } from "@/lib/payments/payos/config";
import { newPayosOrderCode } from "@/lib/payments/payos/order-code";
import { payosPurposeHandler, type PayosAfterCommit, type PayosLink } from "@/lib/payments/payos/registry";
import { verifyPayosDataSignature } from "@/lib/payments/payos/signature";

// Lifecycle of a PayOS link, for every purpose:
//   creating ──(PayOS answered)──▶ pending ──(webhook / sync: PAID)──▶ paid
//       │                            ├──(customer or system cancel)──▶ cancelled
//       │                            └──(past expiredAt)──────────────▶ expired
//       └──(PayOS refused / lost)──▶ failed
// A late payment on a cancelled/expired link still becomes "paid": the money did arrive, and the
// purpose handler decides what that means (an order records a refund exception, for example).

const CREATING_LEASE_MS = 60_000;
const DEFAULT_SYNC_INTERVAL_MS = 8_000;
const EXPIRY_GRACE_MS = 60_000;
const OPEN_STATUSES = ["creating", "pending"] as const;
const TERMINAL_STATUSES = new Set(["paid", "cancelled", "expired"]);

export function payosClient() {
  const config = payosConfig();
  if (!config) throw new Error("PAYOS_NOT_CONFIGURED");
  return new PayosClient(config);
}

function json(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export async function findPayosLinkByOrderCode(orderCode: number) {
  return (await getDb().select().from(payosPaymentLinks).where(eq(payosPaymentLinks.orderCode, orderCode)).limit(1))[0] || null;
}

export async function findPayosLinkById(id: string) {
  return (await getDb().select().from(payosPaymentLinks).where(eq(payosPaymentLinks.id, id)).limit(1))[0] || null;
}

/** The newest link of a purpose/reference, open or not. */
export async function latestPayosLink(purpose: string, referenceId: string) {
  return (await getDb().select().from(payosPaymentLinks)
    .where(and(eq(payosPaymentLinks.purpose, purpose), eq(payosPaymentLinks.referenceId, referenceId)))
    .orderBy(desc(payosPaymentLinks.createdAt)).limit(1))[0] || null;
}

async function openLinkFor(purpose: string, referenceId: string) {
  return (await getDb().select().from(payosPaymentLinks)
    .where(and(eq(payosPaymentLinks.purpose, purpose), eq(payosPaymentLinks.referenceId, referenceId), inArray(payosPaymentLinks.status, [...OPEN_STATUSES])))
    .limit(1))[0] || null;
}

// ─── Applying outcomes ────────────────────────────────────────────────────────────────────────

type Outcome =
  | { kind: "paid"; amountPaid: number; source: string; info?: Record<string, unknown> }
  | { kind: "closed"; reason: "cancelled" | "expired"; source: string; info?: Record<string, unknown> };

type ProviderEvent = { eventId: string; eventType: string; payloadHash: string; transactionId?: string | null; metadata?: Record<string, unknown> };

export type ApplyResult = { link: PayosLink; changed: boolean; duplicate: boolean; handled: boolean };

async function runAfterCommit(callbacks: PayosAfterCommit[]) {
  for (const callback of callbacks) {
    if (typeof callback !== "function") continue;
    try { await callback(); } catch (error) { console.error("[payos] after-commit task failed", error); }
  }
}

/**
 * Records a PayOS outcome for a link and runs the purpose handler, all in one transaction.
 * Safe to call any number of times for the same outcome: a webhook replay is stopped by the
 * provider event key, and a handler runs once per terminal state (handled_at).
 */
export async function applyPayosOutcome(linkId: string, outcome: Outcome, providerEvent?: ProviderEvent): Promise<ApplyResult> {
  const afterCommit: PayosAfterCommit[] = [];
  const result = await getDb().transaction(async (tx) => {
    const [locked] = await tx.select().from(payosPaymentLinks).where(eq(payosPaymentLinks.id, linkId)).for("update").limit(1);
    if (!locked) throw new Error("PAYOS_LINK_NOT_FOUND");

    if (providerEvent) {
      const [claimed] = await tx.insert(paymentProviderEvents).values({
        provider: "payos",
        providerEventId: providerEvent.eventId.slice(0, 180),
        paymentId: typeof json(locked.metadata).paymentTransactionId === "string" ? String(json(locked.metadata).paymentTransactionId) : null,
        providerTransactionId: providerEvent.transactionId ? providerEvent.transactionId.slice(0, 180) : null,
        eventType: providerEvent.eventType.slice(0, 80),
        payloadHash: providerEvent.payloadHash,
        metadata: { orderCode: locked.orderCode, purpose: locked.purpose, ...(providerEvent.metadata || {}) },
      }).onConflictDoNothing({ target: [paymentProviderEvents.provider, paymentProviderEvents.providerEventId] }).returning({ id: paymentProviderEvents.id });
      if (!claimed) return { link: locked, changed: false, duplicate: true, handled: false };
    }

    const now = new Date();
    let link = locked;
    let changed = false;
    const previousStatus = locked.status;
    if (outcome.kind === "paid" && locked.status !== "paid") {
      [link] = await tx.update(payosPaymentLinks).set({
        status: "paid", paidAt: now, amountPaid: Math.round(outcome.amountPaid), handledAt: null, updatedAt: now,
        metadata: { ...json(locked.metadata), statusBeforePaid: previousStatus, paidVia: outcome.source, ...(outcome.info ? { paidInfo: outcome.info } : {}) },
      }).where(eq(payosPaymentLinks.id, locked.id)).returning();
      changed = true;
    } else if (outcome.kind === "closed" && (OPEN_STATUSES as readonly string[]).includes(locked.status)) {
      [link] = await tx.update(payosPaymentLinks).set({
        status: outcome.reason, closedAt: now, handledAt: null, updatedAt: now,
        metadata: { ...json(locked.metadata), closedVia: outcome.source, ...(outcome.info ? { closedInfo: outcome.info } : {}) },
      }).where(eq(payosPaymentLinks.id, locked.id)).returning();
      changed = true;
    }

    // Run the purpose handler once for the link's terminal state.
    let handled = false;
    if (TERMINAL_STATUSES.has(link.status) && !link.handledAt) {
      const handler = payosPurposeHandler(link.purpose);
      if (!handler) {
        console.warn(`[payos] no handler registered for purpose "${link.purpose}"; link ${link.orderCode} stays unhandled until one is`);
      } else {
        if (link.status === "paid") {
          afterCommit.push(await handler.onPaid({ tx, link, source: outcome.source, previousStatus: String(json(link.metadata).statusBeforePaid || previousStatus) }));
        } else if (handler.onClosed) {
          afterCommit.push(await handler.onClosed({ tx, link, source: outcome.source, reason: link.status as "cancelled" | "expired" }));
        }
        [link] = await tx.update(payosPaymentLinks).set({ handledAt: new Date() }).where(eq(payosPaymentLinks.id, link.id)).returning();
        handled = true;
      }
    }
    return { link, changed, duplicate: false, handled };
  });
  await runAfterCommit(afterCommit);
  return result;
}

// ─── Opening a link ───────────────────────────────────────────────────────────────────────────

export type OpenPayosLinkInput = {
  purpose: string;
  referenceId: string;
  /** VND, whole number. */
  amount: number;
  /** ≤ 9 ASCII characters (see payosDescription). */
  description: string;
  expiresAt: Date;
  returnUrl: string;
  cancelUrl: string;
  buyerName?: string;
  buyerPhone?: string;
  items?: Array<{ name: string; quantity: number; price: number }>;
  /** Stored on the link; `paymentTransactionId` also ties webhook events to payment_transactions. */
  metadata?: Record<string, unknown>;
};

/**
 * Returns the open link for this purpose/reference, creating it at PayOS when there is none.
 * Concurrent calls get the same link (or PAYOS_LINK_IN_PROGRESS while the first is being created).
 */
export async function openPayosLink(input: OpenPayosLinkInput): Promise<PayosLink> {
  const client = payosClient();
  const amount = Math.round(input.amount);
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("PAYOS_AMOUNT_INVALID");
  if (input.expiresAt.getTime() <= Date.now() + 60_000) throw new Error("PAYOS_EXPIRY_TOO_SOON");

  const existing = await openLinkFor(input.purpose, input.referenceId);
  if (existing) {
    if (existing.status === "pending") {
      const stillValid = existing.expiresAt.getTime() > Date.now() + 30_000;
      if (stillValid && existing.amount === amount) return existing;
      await closePayosLink(existing, stillValid ? "cancelled" : "expired", "reopen", stillValid ? "Số tiền thay đổi" : "Hết hạn");
    } else if (Date.now() - existing.createdAt.getTime() < CREATING_LEASE_MS) {
      throw new Error("PAYOS_LINK_IN_PROGRESS");
    } else {
      await recoverStaleCreating(existing);
      const recovered = await findPayosLinkById(existing.id);
      if (recovered?.status === "paid") return recovered;
    }
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const orderCode = newPayosOrderCode();
    const [row] = await getDb().insert(payosPaymentLinks).values({
      orderCode,
      purpose: input.purpose,
      referenceId: input.referenceId,
      amount,
      description: input.description.slice(0, 25),
      status: "creating",
      expiresAt: input.expiresAt,
      metadata: input.metadata || {},
    }).onConflictDoNothing().returning();
    if (!row) {
      const open = await openLinkFor(input.purpose, input.referenceId);
      if (open?.status === "pending") return open;
      if (open) throw new Error("PAYOS_LINK_IN_PROGRESS");
      continue; // order code collision with one of ours: draw another
    }
    let created;
    try {
      created = await client.createPaymentLink({
        orderCode,
        amount,
        description: row.description,
        returnUrl: input.returnUrl,
        cancelUrl: input.cancelUrl,
        expiredAt: Math.floor(input.expiresAt.getTime() / 1000),
        buyerName: input.buyerName?.slice(0, 100) || undefined,
        buyerPhone: input.buyerPhone?.slice(0, 20) || undefined,
        items: input.items,
      });
    } catch (error) {
      if (error instanceof PayosApiError) {
        await getDb().update(payosPaymentLinks).set({
          status: "failed", closedAt: new Date(), updatedAt: new Date(),
          metadata: { ...json(row.metadata), createError: { code: error.payosCode, desc: error.payosDesc.slice(0, 300) } },
        }).where(and(eq(payosPaymentLinks.id, row.id), eq(payosPaymentLinks.status, "creating")));
        if (error.orderCodeTaken) continue; // used by another project on a shared channel
        throw new Error(`PAYOS_CREATE_FAILED_${error.payosCode || error.httpStatus}`);
      }
      // Unknown outcome: keep the row "creating"; the next open or sync recovers it after the lease.
      console.error("[payos] create link outcome unknown", orderCode, error);
      throw new Error("PAYOS_CREATE_UNCERTAIN");
    }
    if (created.orderCode !== orderCode || created.amount !== amount) {
      console.error("[payos] create link answered for another order", { orderCode, answered: created.orderCode });
      throw new Error("PAYOS_CREATE_MISMATCH");
    }
    const [pending] = await getDb().update(payosPaymentLinks).set({
      status: "pending",
      paymentLinkId: String(created.paymentLinkId || "").slice(0, 64) || null,
      checkoutUrl: created.checkoutUrl || null,
      qrCode: created.qrCode || null,
      checkout: { bin: created.bin, accountNumber: created.accountNumber, accountName: created.accountName, currency: created.currency || "VND" },
      updatedAt: new Date(),
    }).where(and(eq(payosPaymentLinks.id, row.id), eq(payosPaymentLinks.status, "creating"))).returning();
    return pending || (await findPayosLinkById(row.id))!;
  }
  throw new Error("PAYOS_ORDER_CODE_EXHAUSTED");
}

/** A "creating" row whose request never got an answer: settle it from PayOS's side. */
async function recoverStaleCreating(link: PayosLink) {
  const client = payosClient();
  let info: PayosLinkInfo | null = null;
  try {
    info = await client.getPaymentLink(link.orderCode);
  } catch (error) {
    if (!(error instanceof PayosApiError)) throw error; // PayOS unreachable: try again later
  }
  if (info?.status === "PAID") {
    await applyPayosOutcome(link.id, { kind: "paid", amountPaid: info.amountPaid || info.amount, source: "recovery" });
    return;
  }
  if (info && !["CANCELLED", "EXPIRED"].includes(info.status)) {
    // PayOS created it but we never stored the QR: retire it so a fresh one can be shown.
    try { await client.cancelPaymentLink(link.orderCode, "ZhaoXi tạo lại mã QR"); } catch (error) { if (!(error instanceof PayosApiError)) throw error; }
  }
  await getDb().update(payosPaymentLinks).set({ status: "failed", closedAt: new Date(), updatedAt: new Date(), metadata: { ...json(link.metadata), recovered: info ? info.status : "not_found" } })
    .where(and(eq(payosPaymentLinks.id, link.id), eq(payosPaymentLinks.status, "creating")));
}

// ─── Cancel, sync, sweep ──────────────────────────────────────────────────────────────────────

/** Cancels an open link at PayOS and applies it. If it turns out to be paid already, applies that instead. */
export async function closePayosLink(link: PayosLink, reason: "cancelled" | "expired", source: string, note?: string): Promise<ApplyResult> {
  if (link.status === "creating") {
    await recoverStaleCreating(link);
    const current = await findPayosLinkById(link.id);
    if (current && current.status !== "failed") return { link: current, changed: false, duplicate: false, handled: false };
    return applyPayosOutcome(link.id, { kind: "closed", reason, source });
  }
  if (link.status !== "pending") return applyPayosOutcome(link.id, { kind: "closed", reason, source });
  const client = payosClient();
  try {
    const info = await client.cancelPaymentLink(link.orderCode, note || (reason === "expired" ? "Hết hạn thanh toán" : "Khách hủy thanh toán"));
    if (info.status === "PAID") return applyPayosOutcome(link.id, { kind: "paid", amountPaid: info.amountPaid || info.amount, source });
  } catch (error) {
    if (!(error instanceof PayosApiError)) throw error;
    // PayOS refuses to cancel a paid or already closed link: read its real state.
    const info = await client.getPaymentLink(link.orderCode);
    if (info.status === "PAID") return applyPayosOutcome(link.id, { kind: "paid", amountPaid: info.amountPaid || info.amount, source });
    if (!["CANCELLED", "EXPIRED"].includes(info.status)) throw new Error(`PAYOS_CANCEL_FAILED_${error.payosCode || error.httpStatus}`);
  }
  return applyPayosOutcome(link.id, { kind: "closed", reason, source });
}

/**
 * Brings a link up to date with PayOS. Throttled per link (minIntervalMs) so a screen polling it
 * every few seconds costs at most one PayOS request per interval.
 */
export async function syncPayosLink(link: PayosLink, options: { force?: boolean; minIntervalMs?: number; source?: string } = {}): Promise<PayosLink> {
  const source = options.source || "sync";
  if (TERMINAL_STATUSES.has(link.status)) {
    if (!link.handledAt) {
      const outcome: Outcome = link.status === "paid"
        ? { kind: "paid", amountPaid: Number(link.amountPaid || link.amount), source }
        : { kind: "closed", reason: link.status as "cancelled" | "expired", source };
      return (await applyPayosOutcome(link.id, outcome)).link;
    }
    return link;
  }
  if (link.status === "failed") return link;
  if (link.status === "creating") {
    if (Date.now() - link.createdAt.getTime() < CREATING_LEASE_MS) return link;
    await recoverStaleCreating(link);
    return (await findPayosLinkById(link.id)) || link;
  }

  const interval = options.minIntervalMs ?? DEFAULT_SYNC_INTERVAL_MS;
  if (!options.force && link.lastSyncedAt && Date.now() - link.lastSyncedAt.getTime() < interval) return link;
  const [claimed] = await getDb().update(payosPaymentLinks).set({ lastSyncedAt: new Date() })
    .where(and(eq(payosPaymentLinks.id, link.id), link.lastSyncedAt ? eq(payosPaymentLinks.lastSyncedAt, link.lastSyncedAt) : isNull(payosPaymentLinks.lastSyncedAt)))
    .returning();
  if (!claimed) return (await findPayosLinkById(link.id)) || link; // another request is syncing it

  const info = await payosClient().getPaymentLink(link.orderCode);
  if (info.status === "PAID") return (await applyPayosOutcome(link.id, { kind: "paid", amountPaid: info.amountPaid || info.amount, source })).link;
  if (info.status === "CANCELLED") return (await applyPayosOutcome(link.id, { kind: "closed", reason: "cancelled", source, info: { cancellationReason: info.cancellationReason || null } })).link;
  if (info.status === "EXPIRED") return (await applyPayosOutcome(link.id, { kind: "closed", reason: "expired", source })).link;
  if (Date.now() > link.expiresAt.getTime() + EXPIRY_GRACE_MS && info.amountPaid <= 0) {
    return (await closePayosLink(claimed, "expired", source)).link;
  }
  return claimed;
}

/** Background sweep: settles links past their expiry and "creating" rows that lost their answer. */
export async function sweepPayosLinks(limit = 10) {
  if (!payosConfig()) return { checked: 0 };
  const now = Date.now();
  const rows = await getDb().select().from(payosPaymentLinks).where(or(
    and(eq(payosPaymentLinks.status, "pending"), lt(payosPaymentLinks.expiresAt, new Date(now - EXPIRY_GRACE_MS))),
    and(eq(payosPaymentLinks.status, "creating"), lt(payosPaymentLinks.createdAt, new Date(now - CREATING_LEASE_MS))),
    and(inArray(payosPaymentLinks.status, ["paid", "cancelled", "expired"]), isNull(payosPaymentLinks.handledAt), lt(payosPaymentLinks.updatedAt, new Date(now - 30_000))),
  )).orderBy(asc(payosPaymentLinks.expiresAt)).limit(limit);
  let checked = 0;
  for (const row of rows) {
    try { await syncPayosLink(row, { force: true, source: "sweep" }); checked++; }
    catch (error) { console.error("[payos] sweep failed for", row.orderCode, error); }
  }
  return { checked };
}

// ─── Webhook ──────────────────────────────────────────────────────────────────────────────────

export type PayosWebhookResult =
  | { status: "processed"; orderCode: number; linkStatus: string }
  | { status: "duplicate"; orderCode: number; linkStatus: string }
  | { status: "ignored"; reason: string; orderCode?: number };

/**
 * Verifies and applies one PayOS webhook delivery. Throws PAYOS_WEBHOOK_SIGNATURE_INVALID for a
 * forged or corrupted body; the route answers 400 and nothing is recorded.
 */
export async function handlePayosWebhook(rawBody: string): Promise<PayosWebhookResult> {
  const config = payosConfig();
  if (!config) throw new Error("PAYOS_NOT_CONFIGURED");
  let body: Record<string, unknown>;
  try { body = JSON.parse(rawBody) as Record<string, unknown>; } catch { throw new Error("PAYOS_WEBHOOK_INVALID_JSON"); }
  const data = json(body.data);
  if (!verifyPayosDataSignature(body.data, body.signature, config.checksumKey)) throw new Error("PAYOS_WEBHOOK_SIGNATURE_INVALID");

  const orderCode = Number(data.orderCode);
  if (!Number.isSafeInteger(orderCode) || orderCode <= 0) return { status: "ignored", reason: "order_code_invalid" };
  const link = await findPayosLinkByOrderCode(orderCode);
  // PayOS's "confirm webhook" test and payments of another project sharing the channel land here.
  if (!link) return { status: "ignored", reason: "unknown_order_code", orderCode };

  const payloadHash = crypto.createHash("sha256").update(rawBody).digest("hex");
  const reference = typeof data.reference === "string" && data.reference ? data.reference : payloadHash;
  const success = body.code === "00" && (data.code === undefined || data.code === "00") && body.success !== false;
  const amount = Number(data.amount);
  const event: ProviderEvent = {
    eventId: `${orderCode}:${reference}`,
    eventType: success ? "PAYOS_PAYMENT_SUCCESS" : `PAYOS_WEBHOOK_${String(data.code || body.code || "UNKNOWN").slice(0, 20)}`,
    payloadHash,
    transactionId: reference === payloadHash ? null : reference,
    metadata: {
      amount: Number.isFinite(amount) ? amount : null,
      transactionDateTime: data.transactionDateTime ?? null,
      counterAccountBankName: data.counterAccountBankName ?? null,
      paymentLinkId: data.paymentLinkId ?? null,
    },
  };

  if (!success || !Number.isFinite(amount) || amount < link.amount) {
    // Not a full payment of this link (failure code or a partial transfer): record it, then let
    // PayOS's own totals decide (several partial transfers can add up to PAID).
    const recorded = await recordProviderEventOnly(link, event);
    if (success) { try { await syncPayosLink(link, { force: true, source: "webhook" }); } catch (error) { console.error("[payos] sync after partial payment failed", error); } }
    const current = (await findPayosLinkById(link.id)) || link;
    return recorded ? { status: "ignored", reason: success ? "partial_payment" : "not_success", orderCode } : { status: "duplicate", orderCode, linkStatus: current.status };
  }

  const result = await applyPayosOutcome(link.id, { kind: "paid", amountPaid: amount, source: "webhook", info: { reference: event.transactionId, transactionDateTime: data.transactionDateTime ?? null } }, event);
  return { status: result.duplicate ? "duplicate" : "processed", orderCode, linkStatus: result.link.status };
}

async function recordProviderEventOnly(link: PayosLink, event: ProviderEvent) {
  const [row] = await getDb().insert(paymentProviderEvents).values({
    provider: "payos",
    providerEventId: event.eventId.slice(0, 180),
    paymentId: typeof json(link.metadata).paymentTransactionId === "string" ? String(json(link.metadata).paymentTransactionId) : null,
    providerTransactionId: event.transactionId || null,
    eventType: event.eventType.slice(0, 80),
    payloadHash: event.payloadHash,
    processedAt: new Date(),
    metadata: { orderCode: link.orderCode, purpose: link.purpose, ...(event.metadata || {}) },
  }).onConflictDoNothing({ target: [paymentProviderEvents.provider, paymentProviderEvents.providerEventId] }).returning({ id: paymentProviderEvents.id });
  return Boolean(row);
}

// ─── What a client sees ───────────────────────────────────────────────────────────────────────

export type PayosCheckoutView = {
  provider: "payos";
  orderCode: number;
  status: string;
  amount: number;
  description: string;
  expiresAt: string;
  paidAt: string | null;
  /** PayOS hosted checkout. On a phone it lists the banking apps and opens the chosen one. */
  checkoutUrl: string | null;
  /** VietQR payload, for clients that draw the QR themselves. */
  qrCode: string | null;
  /** The same QR as a PNG data URL (save to Photos, show on web). */
  qrDataUrl: string | null;
  bankBin: string | null;
  bankName: string | null;
  accountNumber: string | null;
  accountName: string | null;
};

export async function payosCheckoutView(link: PayosLink): Promise<PayosCheckoutView> {
  const checkout = json(link.checkout);
  const open = link.status === "pending";
  return {
    provider: "payos",
    orderCode: link.orderCode,
    status: link.status,
    amount: link.amount,
    description: link.description,
    expiresAt: link.expiresAt.toISOString(),
    paidAt: link.paidAt ? link.paidAt.toISOString() : null,
    checkoutUrl: open ? link.checkoutUrl : null,
    qrCode: open ? link.qrCode : null,
    qrDataUrl: open && link.qrCode ? await QRCode.toDataURL(link.qrCode, { width: 520, margin: 2, errorCorrectionLevel: "M" }) : null,
    bankBin: typeof checkout.bin === "string" ? checkout.bin : null,
    bankName: payosBankName(typeof checkout.bin === "string" ? checkout.bin : null),
    accountNumber: typeof checkout.accountNumber === "string" ? checkout.accountNumber : null,
    accountName: typeof checkout.accountName === "string" ? checkout.accountName : null,
  };
}

/** Rows whose purpose handler still has to run (e.g. a purpose deployed after its payments arrived). */
export async function unhandledPayosLinks(purpose: string, limit = 50) {
  return getDb().select().from(payosPaymentLinks)
    .where(and(eq(payosPaymentLinks.purpose, purpose), inArray(payosPaymentLinks.status, ["paid", "cancelled", "expired"]), isNull(payosPaymentLinks.handledAt)))
    .orderBy(asc(payosPaymentLinks.updatedAt)).limit(limit);
}

export { PayosApiError, PayosNetworkError };
