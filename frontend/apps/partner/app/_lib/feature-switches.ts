/**
 * Partner web screens that are built but switched off for now. Flip a switch back to
 * true to show the screen again; nothing behind it was removed.
 */
export const partnerFeatures = {
  /**
   * "Công cụ" (/tools): the store's own payment gateway and QR, quality, trust and public
   * storefront settings. Off: customers pay through ZhaoXi's PayOS account and the platform
   * settles with each store, so stores must not set up their own online payments.
   */
  tools: false,
} as const;
