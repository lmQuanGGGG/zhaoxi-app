import { success } from "@/lib/core/api-response";
import { requireSession } from "@/lib/security/route-authorization";
import { platformFeeService } from "@/lib/services/platform-fee-service";

export const dynamic = "force-dynamic";

/** Stores on the platform fee scheme (trial / ending soon / overdue / paid) for the Admin onboarding page. */
export async function GET(request: Request) {
  const gate = await requireSession(request, ["admin"]);
  if (!gate.ok) return gate.response;
  return success(await platformFeeService.adminList(), { headers: { "cache-control": "no-store" } });
}
