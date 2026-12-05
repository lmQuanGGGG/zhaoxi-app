// PayOS (payos.vn) credentials. The real keys live only in the deployment environment
// (Vercel → Project → Settings → Environment Variables), never in the repository.
// See docs/PAYOS.md.

export type PayosConfig = {
  clientId: string;
  apiKey: string;
  checksumKey: string;
  apiBaseUrl: string;
  /** Public origin of this backend, used for the return/cancel pages PayOS redirects to. */
  publicOrigin: string;
};

const DEFAULT_API_BASE_URL = "https://api-merchant.payos.vn";

function env(name: string) {
  return (process.env[name] || "").trim();
}

export function backendPublicOrigin() {
  return (env("ZHAOXI_BACKEND_PUBLIC_URL") || env("WECHAT_AUTH_CALLBACK_ORIGIN") || "https://zhaoxi-app-puce.vercel.app").replace(/\/+$/, "");
}

/** Null when any key is missing: callers then report PAYOS_NOT_CONFIGURED instead of calling PayOS. */
export function payosConfig(): PayosConfig | null {
  const clientId = env("PAYOS_CLIENT_ID");
  const apiKey = env("PAYOS_API_KEY");
  const checksumKey = env("PAYOS_CHECKSUM_KEY");
  if (!clientId || !apiKey || !checksumKey) return null;
  return {
    clientId,
    apiKey,
    checksumKey,
    apiBaseUrl: (env("PAYOS_API_BASE_URL") || DEFAULT_API_BASE_URL).replace(/\/+$/, ""),
    publicOrigin: backendPublicOrigin(),
  };
}

export function payosConfigured() {
  return Boolean(payosConfig());
}

/** How long an order QR stays payable. PayOS refuses payment after `expiredAt`. */
export function payosOrderExpiryMinutes() {
  const value = Number(env("PAYOS_ORDER_EXPIRES_MINUTES"));
  return Number.isInteger(value) && value >= 5 && value <= 24 * 60 ? value : 15;
}
