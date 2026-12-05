import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

// Proxy for the support agent screen: /api/support-agents → backend /api/admin-support-agents
// (admin only) with the admin session cookie as bearer token.
const backend = () => {
  const configured = process.env.ZHAOXI_BACKEND_URL || process.env.NEXT_PUBLIC_ZHAOXI_API_URL || "";
  return (configured.match(/zhaoxi-backend\.vercel\.app|zhaoxi-app-puce\.vercel\.app/) ? "https://api.zhaoxi.trieuhymedia.net" : configured || "https://api.zhaoxi.trieuhymedia.net").replace(/\/+$/, "");
};

async function forward(request: NextRequest) {
  const headers: Record<string, string> = {};
  const token = request.cookies.get("zx_access_v2")?.value;
  if (token) headers.authorization = `Bearer ${token}`;
  if (request.method !== "GET") headers["content-type"] = "application/json";
  try {
    const upstream = await fetch(`${backend()}/api/admin-support-agents${request.nextUrl.search}`, {
      method: request.method, headers, body: request.method === "GET" ? undefined : await request.text(), cache: "no-store", signal: AbortSignal.timeout(15_000),
    });
    return new Response(await upstream.arrayBuffer(), { status: upstream.status, headers: { "content-type": upstream.headers.get("content-type") || "application/json", "cache-control": "no-store" } });
  } catch {
    return Response.json({ ok: false, error: { code: "SUPPORT_AGENTS_UNAVAILABLE" } }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}

export const GET = forward;
export const POST = forward;
export const DELETE = forward;
