import type { NextRequest } from "next/server";
import { authHeaders, backendUrl, relay } from "./_backend";

export const dynamic = "force-dynamic";

/** Platform fee state (trial, days left, overdue) of the signed-in partner's store. */
export async function GET(request: NextRequest) {
  const response = await fetch(backendUrl(`/api/partner-platform-fee?${request.nextUrl.searchParams.toString()}`), { headers: authHeaders(request), cache: "no-store" });
  return relay(response);
}
