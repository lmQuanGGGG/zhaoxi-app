import type { NextRequest } from "next/server";
import { authHeaders, backendUrl, relay } from "../_backend";

export const dynamic = "force-dynamic";

/** Starts paying the platform fee (PayOS link once the shared PayOS client is wired in on the backend). */
export async function POST(request: NextRequest) {
  const body = await request.text();
  const response = await fetch(backendUrl("/api/partner-platform-fee/checkout"), {
    method: "POST",
    headers: { ...authHeaders(request), "content-type": "application/json" },
    body: body || "{}",
    cache: "no-store",
  });
  return relay(response);
}
