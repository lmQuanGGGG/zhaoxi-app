import type { payosPaymentLinks } from "@/db/schema";
import type { getDb } from "@/db";

// Every PayOS payment goes through one webhook (/api/payos/webhook). What a payment is *for*
// is its `purpose`; each purpose registers one handler that applies the outcome to its own
// records (an order's payment, a store's platform-fee invoice, ...).
//
//   registerPayosPurpose("store_platform_fee", {
//     async onPaid({ tx, link }) { ...mark the fee invoice `link.referenceId` paid using `tx`...;
//       return () => sendPushAfterCommit(); },
//     async onClosed({ tx, link, reason }) { ...expired or cancelled... },
//   });
//
// Handlers run inside the database transaction that records the PayOS event, so a handler that
// throws rolls the event back and PayOS (or the next status sync) retries it. Each handler runs
// at most once per terminal state of a link (`handled_at`), and must itself be idempotent
// because the same link can be re-handled after a crash between commit and response.
// Side effects that must not happen on rollback (push, e-mail) go in the returned callback,
// which runs after commit.

export type PayosLink = typeof payosPaymentLinks.$inferSelect;
export type PayosTx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
export type PayosAfterCommit = void | (() => void | Promise<void>);

export type PayosPaidContext = {
  tx: PayosTx;
  link: PayosLink;
  /** "webhook" | "sync" — what told us about the payment. */
  source: string;
  /** Status of the link before this payment arrived (normally "pending"; "cancelled"/"expired" if paid late). */
  previousStatus: string;
};

export type PayosClosedContext = {
  tx: PayosTx;
  link: PayosLink;
  source: string;
  reason: "cancelled" | "expired";
};

export type PayosPurposeHandler = {
  onPaid(context: PayosPaidContext): Promise<PayosAfterCommit>;
  onClosed?(context: PayosClosedContext): Promise<PayosAfterCommit>;
};

/** Purposes known to ZhaoXi. A new purpose is added here and registered from its own module. */
export const PAYOS_PURPOSES = {
  /** A customer order (service_requests). reference_id = payment_transactions.id */
  order: "order",
  /** A store's platform fee (gian hàng). Registered by the partner-onboarding billing module. */
  storePlatformFee: "store_platform_fee",
} as const;

const handlers = new Map<string, PayosPurposeHandler>();

export function registerPayosPurpose(purpose: string, handler: PayosPurposeHandler) {
  if (!/^[a-z][a-z0-9_]{1,39}$/.test(purpose)) throw new Error("PAYOS_PURPOSE_INVALID");
  handlers.set(purpose, handler);
}

export function payosPurposeHandler(purpose: string) {
  return handlers.get(purpose) || null;
}
