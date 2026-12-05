import type { NextRequest } from "next/server";
import { authHeaders, backendUrl, relay } from "./_backend";

export const dynamic = "force-dynamic";

/** Stores on the platform fee (trial dates, status), for the store review page. */
export async function GET(request: NextRequest) {
  return relay(await fetch(backendUrl("/api/admin-platform-fees"), { headers: authHeaders(request), cache: "no-store" }));
}
