import type { NextRequest } from "next/server";
import { authHeaders, backendUrl, relay } from "../_backend";

export const dynamic = "force-dynamic";

/** Fee + its PayOS VietQR (polled while the QR is open). */
export async function GET(request: NextRequest) {
  const response = await fetch(backendUrl(`/api/partner-platform-fee/checkout?${request.nextUrl.searchParams.toString()}`), { headers: authHeaders(request), cache: "no-store" });
  return relay(response);
}

/** Fee + its PayOS VietQR, creating the QR when none is open. */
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
