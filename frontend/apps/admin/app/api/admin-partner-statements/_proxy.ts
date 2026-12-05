import type { NextRequest } from "next/server";

// Forwards admin partner-statement calls to the backend with the session cookie as a bearer token.
// CSV exports (`format=csv`) are streamed back as files; everything else is JSON.
const backend = () => ((process.env.ZHAOXI_BACKEND_URL || process.env.NEXT_PUBLIC_ZHAOXI_API_URL || "").match(/zhaoxi-backend\.vercel\.app|zhaoxi-app-puce\.vercel\.app/) ? "https://api.zhaoxi.trieuhymedia.net" : (process.env.ZHAOXI_BACKEND_URL || process.env.NEXT_PUBLIC_ZHAOXI_API_URL || "https://api.zhaoxi.trieuhymedia.net")).replace(/\/+$/, "");

export async function forward(request: NextRequest, path: string, method: "GET" | "PUT" | "DELETE" = "GET") {
  const headers: Record<string, string> = {};
  const token = request.cookies.get("zx_access_v2")?.value;
  if (token) headers.authorization = `Bearer ${token}`;
  if (method !== "GET") headers["content-type"] = "application/json";
  try {
    const query = request.nextUrl.searchParams.toString();
    const upstream = await fetch(`${backend()}${path}${query ? `?${query}` : ""}`, { method, headers, body: method === "GET" ? undefined : await request.text(), cache: "no-store" });
    const type = upstream.headers.get("content-type") || "";
    if (type.includes("text/csv")) {
      return new Response(await upstream.arrayBuffer(), { status: upstream.status, headers: { "content-type": type, "content-disposition": upstream.headers.get("content-disposition") || "attachment", "cache-control": "no-store" } });
    }
    return Response.json(await upstream.json(), { status: upstream.status, headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ ok: false, error: { code: "PARTNER_STATEMENTS_UNAVAILABLE" } }, { status: 503 });
  }
}
