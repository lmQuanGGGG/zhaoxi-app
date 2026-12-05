/**
 * CDN cache headers for proxy routes whose response never depends on the caller
 * (no cookies or authorization are forwarded upstream). The Vercel edge serves the
 * cached copy close to the user and refreshes it in the background, so most reads skip
 * both the frontend function and the backend round trip. Browsers do not cache it
 * (max-age=0), and error responses are never cached.
 */
export function publicCacheHeaders(ok: boolean, sMaxAge: number, staleWhileRevalidate = sMaxAge * 10): Record<string, string> {
  if (!ok) return { "cache-control": "no-store" };
  return { "cache-control": `public, max-age=0, s-maxage=${sMaxAge}, stale-while-revalidate=${staleWhileRevalidate}` };
}

/** Catalog-style data edited by admins/partners: a short edge TTL keeps edits visible quickly. */
export const CATALOG_TTL = 30;
/** Rarely changing configuration (modules, UI and support config). */
export const CONFIG_TTL = 60;
/** Near real-time state such as restaurant open/closed status. */
export const LIVE_TTL = 10;
