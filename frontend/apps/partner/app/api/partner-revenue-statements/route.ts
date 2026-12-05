import type { NextRequest } from "next/server";

// Read-only proxy: a store can only read its monthly statement. There is deliberately no write
// method here, and the backend rejects any payout change from a partner session anyway.
export const dynamic = "force-dynamic";

const backend = () => ((process.env.ZHAOXI_BACKEND_URL || process.env.NEXT_PUBLIC_ZHAOXI_API_URL || "").match(/zhaoxi-backend\.vercel\.app|zhaoxi-app-puce\.vercel\.app/) ? "https://api.zhaoxi.trieuhymedia.net" : (process.env.ZHAOXI_BACKEND_URL || process.env.NEXT_PUBLIC_ZHAOXI_API_URL || "https://api.zhaoxi.trieuhymedia.net")).replace(/\/+$/, "");

export async function GET(request: NextRequest) {
  const headers: Record<string, string> = {};
  const token = request.cookies.get("zx_access_v2")?.value;
  if (token) headers.authorization = `Bearer ${token}`;
  try {
    const upstream = await fetch(`${backend()}/api/partner-revenue-statements?${request.nextUrl.searchParams}`, { headers, cache: "no-store" });
    const type = upstream.headers.get("content-type") || "";
    if (type.includes("text/csv")) {
      return new Response(await upstream.arrayBuffer(), { status: upstream.status, headers: { "content-type": type, "content-disposition": upstream.headers.get("content-disposition") || "attachment", "cache-control": "no-store" } });
    }
    return Response.json(await upstream.json(), { status: upstream.status, headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ ok: false, error: { code: "PARTNER_STATEMENT_UNAVAILABLE" } }, { status: 503 });
  }
}
