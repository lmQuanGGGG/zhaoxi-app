import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

// Proxy for the support chat desk: /api/support-chat/<path> → backend /api/admin-support-chat/<path>
// with the admin session cookie as bearer token. Passes JSON, multipart photo uploads and photo bytes through.
const backend = () => {
  const configured = process.env.ZHAOXI_BACKEND_URL || process.env.NEXT_PUBLIC_ZHAOXI_API_URL || "";
  return (configured.match(/zhaoxi-backend\.vercel\.app|zhaoxi-app-puce\.vercel\.app/) ? "https://api.zhaoxi.trieuhymedia.net" : configured || "https://api.zhaoxi.trieuhymedia.net").replace(/\/+$/, "");
};

type Context = { params: Promise<{ path?: string[] }> };

async function forward(request: NextRequest, { params }: Context) {
  const path = ((await params).path || []).map(encodeURIComponent).join("/");
  const target = `${backend()}/api/admin-support-chat${path ? `/${path}` : ""}${request.nextUrl.search}`;
  const headers: Record<string, string> = {};
  const token = request.cookies.get("zx_access_v2")?.value;
  if (token) headers.authorization = `Bearer ${token}`;
  const type = request.headers.get("content-type");
  if (type) headers["content-type"] = type;
  const body = request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer();
  try {
    const upstream = await fetch(target, { method: request.method, headers, body, cache: "no-store", signal: AbortSignal.timeout(20_000) });
    const out = new Headers({ "cache-control": upstream.headers.get("cache-control") || "no-store" });
    const upstreamType = upstream.headers.get("content-type");
    if (upstreamType) out.set("content-type", upstreamType);
    return new Response(await upstream.arrayBuffer(), { status: upstream.status, headers: out });
  } catch {
    return Response.json({ ok: false, error: { code: "SUPPORT_CHAT_UNAVAILABLE" } }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}

export const GET = forward;
export const POST = forward;
export const PATCH = forward;
export const DELETE = forward;
