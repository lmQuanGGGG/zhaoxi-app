import type { NextRequest } from "next/server";

/** Same backend resolution as the other partner proxies (the old backend host maps to the current one). */
export function backendUrl(path: string): string {
  const configured = process.env.ZHAOXI_BACKEND_URL || process.env.NEXT_PUBLIC_ZHAOXI_API_URL || "";
  const base = configured.includes("zhaoxi-backend.vercel.app") ? "https://zhaoxi-app-puce.vercel.app" : configured || "https://zhaoxi-app-puce.vercel.app";
  return `${base.replace(/\/+$/, "")}${path}`;
}

export function authHeaders(request: NextRequest): Record<string, string> {
  const token = request.cookies.get("zx_access_v2")?.value;
  return token ? { authorization: `Bearer ${token}` } : {};
}

export async function relay(response: Response): Promise<Response> {
  const text = await response.text();
  try {
    return Response.json(JSON.parse(text), { status: response.status });
  } catch {
    return Response.json({ ok: false, error: { code: "UPSTREAM_UNAVAILABLE", upstreamStatus: response.status } }, { status: response.status >= 400 ? response.status : 502 });
  }
}
