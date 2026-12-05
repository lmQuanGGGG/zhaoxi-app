import crypto from "node:crypto";

/**
 * The caller's IP, for per-IP OTP limits. The customer and partner web apps call the
 * backend from their own servers, so they pass the browser's IP in x-zhaoxi-client-ip;
 * that header is only believed with the shared AUTH_PROXY_SHARED_SECRET, otherwise anyone
 * could send a fresh IP with every request.
 */
export function clientIp(request: Request) {
  const secret = process.env.AUTH_PROXY_SHARED_SECRET?.trim();
  const presented = request.headers.get("x-zhaoxi-proxy-secret") || "";
  if (secret && presented) {
    const a = Buffer.from(crypto.createHash("sha256").update(secret).digest("hex"));
    const b = Buffer.from(crypto.createHash("sha256").update(presented).digest("hex"));
    if (crypto.timingSafeEqual(a, b)) {
      const forwarded = request.headers.get("x-zhaoxi-client-ip")?.trim();
      if (forwarded) return forwarded.slice(0, 64);
    }
  }
  const first = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (first || request.headers.get("x-real-ip")?.trim() || "").slice(0, 64) || null;
}
