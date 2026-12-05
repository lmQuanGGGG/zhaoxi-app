import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { organizations } from "@/db/schema";
import { backendPublicOrigin, payosConfigured } from "@/lib/payments/payos/config";
import { latestPayosLink, openPayosLink, payosCheckoutView, syncPayosLink, type PayosCheckoutView } from "@/lib/payments/payos/links";
import { payosDescription } from "@/lib/payments/payos/order-code";
import { PAYOS_PURPOSES, registerPayosPurpose } from "@/lib/payments/payos/registry";
import { notifyPlatformFeePaid, PlatformFeeError, platformFeeService, type PlatformFeeState } from "@/lib/services/platform-fee-service";

// A store's platform fee paid by PayOS VietQR (purpose "store_platform_fee").
//
// The fee invoice of a store is its PayOS link: reference_id = organizations.id, amount = the fee due.
// The Partner web/app shows the QR itself (payosCheckoutView), never PayOS's hosted page; the money goes
// to ZhaoXi's PayOS account. When PayOS confirms the payment (webhook, or the status sync of a poll), the
// handler below records the fee on the store in the same transaction, which reopens a store that had
// stopped taking orders, and pushes "fee received" to the store after commit.

/** How long one fee QR stays payable; opening the fee screen again after that makes a new QR. */
const FEE_QR_MINUTES = 30;

export type PlatformFeePayosState = {
  fee: PlatformFeeState;
  /** The fee QR (null before the first checkout, or once the store is paid or exempt with no link). */
  checkout: PayosCheckoutView | null;
};

registerPayosPurpose(PAYOS_PURPOSES.storePlatformFee, {
  async onPaid({ tx, link }) {
    const amount = Math.round(Number(link.amountPaid ?? link.amount));
    const result = await platformFeeService.markPlatformFeePaid(link.referenceId, `payos:${link.orderCode}`, amount, link.paidAt ?? new Date(), tx);
    // Paid twice (e.g. Admin recorded it by hand while the QR was open): nothing more to record or push.
    // The extra transfer stays on the link (amount_paid) for Admin to refund by hand.
    if (!result.changed) return;
    return () => notifyPlatformFeePaid(link.referenceId).catch((error) => console.error("platform fee paid push failed", link.referenceId, error));
  },
  // An expired or cancelled fee QR changes nothing on the store: the next checkout opens a new one.
});

async function storeCode(organizationId: string) {
  const [row] = await getDb().select({ code: organizations.code }).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  if (!row) throw new PlatformFeeError("ORGANIZATION_NOT_FOUND", 404);
  return row.code;
}

/** The fee and its QR; `sync` asks PayOS about an open QR (throttled), as the order QR poll does. */
export async function platformFeePayosState(organizationId: string, options: { sync?: boolean } = {}): Promise<PlatformFeePayosState> {
  let link = await latestPayosLink(PAYOS_PURPOSES.storePlatformFee, organizationId);
  if (link && options.sync !== false && ["pending", "creating"].includes(link.status)) {
    try { link = await syncPayosLink(link, { source: "poll" }); }
    catch (error) { console.error("[payos] platform fee poll sync failed", link.orderCode, error); }
  }
  return { fee: await platformFeeService.state(organizationId), checkout: link ? await payosCheckoutView(link) : null };
}

/**
 * Returns the store's fee QR, creating the PayOS link when none is open. Safe to call again: an open,
 * still valid QR is returned as it is. Paid and exempt stores get their state and no new QR.
 */
export async function startPlatformFeePayos(organizationId: string): Promise<PlatformFeePayosState> {
  const fee = await platformFeeService.state(organizationId);
  if (fee.status === "paid" || fee.status === "exempt") return platformFeePayosState(organizationId, { sync: false });
  if (!payosConfigured()) throw new PlatformFeeError("PLATFORM_FEE_PAYMENT_NOT_READY", 503);
  const amount = fee.amountDue ?? fee.feeAmount;
  const back = `${backendPublicOrigin()}/api/payos/return`;
  await openPayosLink({
    purpose: PAYOS_PURPOSES.storePlatformFee,
    referenceId: organizationId,
    amount,
    description: payosDescription("PHI", await storeCode(organizationId)),
    expiresAt: new Date(Date.now() + FEE_QR_MINUTES * 60_000),
    returnUrl: back,
    cancelUrl: back,
    items: [{ name: "Phi san ZhaoXi", quantity: 1, price: amount }],
    metadata: { organizationId, kind: "platform_fee" },
  });
  return platformFeePayosState(organizationId, { sync: false });
}
