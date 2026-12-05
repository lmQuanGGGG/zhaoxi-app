import { NextRequest } from "next/server";
export const dynamic = "force-dynamic";
const backend = () => ((process.env.ZHAOXI_BACKEND_URL || process.env.NEXT_PUBLIC_ZHAOXI_API_URL || "").match(/zhaoxi-backend\.vercel\.app|zhaoxi-app-puce\.vercel\.app/) ? "https://api.zhaoxi.trieuhymedia.net" : (process.env.ZHAOXI_BACKEND_URL || process.env.NEXT_PUBLIC_ZHAOXI_API_URL || "https://api.zhaoxi.trieuhymedia.net")).replace(/\/+$/, "");

/** Platform totals for the admin home (backend /api/admin-overview, admin sessions only). */
export async function GET(request: NextRequest) {
  const token = request.cookies.get("zx_access_v2")?.value;
  const days = request.nextUrl.searchParams.get("days") || "7";
  try {
    const upstream = await fetch(`${backend()}/api/admin-overview?days=${encodeURIComponent(days)}`, { headers: token ? { authorization: `Bearer ${token}` } : {}, cache: "no-store" });
    const body = await upstream.json().catch(() => ({ ok: false, error: { code: "ADMIN_OVERVIEW_BAD_RESPONSE" } }));
    return Response.json(body, { status: upstream.status, headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ ok: false, error: { code: "ADMIN_OVERVIEW_UNAVAILABLE" } }, { status: 503 });
  }
}
