// PayOS (VietQR) payments for ZhaoXi. Import from here: it also registers the built-in purposes,
// so the webhook can dispatch to them. A new purpose (e.g. the store platform fee) registers its
// handler with registerPayosPurpose in its own module and is imported below.
import "@/lib/payments/payos/purposes/order";
import "@/lib/payments/payos/purposes/store-platform-fee";

export { payosConfig, payosConfigured, backendPublicOrigin, payosOrderExpiryMinutes } from "@/lib/payments/payos/config";
export { PayosClient, PayosApiError, PayosNetworkError } from "@/lib/payments/payos/client";
export { newPayosOrderCode, payosDescription } from "@/lib/payments/payos/order-code";
export { payosBankName } from "@/lib/payments/payos/banks";
export { signPayosData, signPayosPaymentRequest, verifyPayosDataSignature, payosDataQueryString } from "@/lib/payments/payos/signature";
export { PAYOS_PURPOSES, registerPayosPurpose, payosPurposeHandler } from "@/lib/payments/payos/registry";
export type { PayosLink, PayosPurposeHandler, PayosPaidContext, PayosClosedContext, PayosAfterCommit, PayosTx } from "@/lib/payments/payos/registry";
export {
  applyPayosOutcome, closePayosLink, findPayosLinkByOrderCode, findPayosLinkById, handlePayosWebhook, latestPayosLink,
  openPayosLink, payosCheckoutView, payosClient, sweepPayosLinks, syncPayosLink, unhandledPayosLinks,
} from "@/lib/payments/payos/links";
export type { OpenPayosLinkInput, PayosCheckoutView, PayosWebhookResult } from "@/lib/payments/payos/links";
export { startOrderPayosCheckout, orderPayosState, cancelOrderPayos, sweepUnpaidPayosOrders, PAYOS_ORDER_METHOD } from "@/lib/payments/payos/purposes/order";
export { platformFeePayosState, startPlatformFeePayos } from "@/lib/payments/payos/purposes/store-platform-fee";
export type { PlatformFeePayosState } from "@/lib/payments/payos/purposes/store-platform-fee";
