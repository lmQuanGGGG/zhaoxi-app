import type { NextRequest } from "next/server";
import { authHeaders, backendUrl, relay } from "../_backend";

export const dynamic = "force-dynamic";

/** `{ action: "extend", days }` or `{ action: "mark_paid", paymentRef }` on one store. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params;
  const response = await fetch(backendUrl(`/api/admin-platform-fees/${encodeURIComponent(organizationId)}`), {
    method: "PATCH",
    headers: { ...authHeaders(request), "content-type": "application/json" },
    body: (await request.text()) || "{}",
    cache: "no-store",
  });
  return relay(response);
}
