import type { NextRequest } from "next/server";

// Proxy chat "Hỗ trợ ZhaoXi" (ảnh, tin chỉ có ảnh) sang backend; cùng cách chọn host với các route customer-*.
// Host cũ của backend không được redirect (app cũ mất token), nên luôn quy về api.zhaoxi.trieuhymedia.net.
export function backendUrl() {
  const configured = process.env.ZHAOXI_BACKEND_URL || process.env.NEXT_PUBLIC_ZHAOXI_API_URL || "";
  const base = /zhaoxi-backend\.vercel\.app|zhaoxi-app-puce\.vercel\.app/.test(configured) || !configured ? "https://api.zhaoxi.trieuhymedia.net" : configured;
  return base.replace(/\/+$/, "");
}

/** Bearer từ cookie phiên web; `contentType` giữ nguyên (multipart cần boundary của trình duyệt). */
export function authHeaders(request: NextRequest, contentType?: string | null) {
  const headers: Record<string, string> = {};
  const token = request.cookies.get("zx_access_v2")?.value;
  if (token) headers.authorization = `Bearer ${token}`;
  if (contentType) headers["content-type"] = contentType;
  return headers;
}

export async function forwardJson(response: Response) {
  const body = await response.json().catch(() => ({ ok: false, error: { code: `HTTP_${response.status}` } }));
  return Response.json(body, { status: response.status, headers: { "cache-control": "no-store" } });
}
