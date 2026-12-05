import { failure, success } from "@/lib/core/api-response";
import { mayManageOrganization, requireSession } from "@/lib/security/route-authorization";
import { PlatformFeeError, platformFeeService } from "@/lib/services/platform-fee-service";

export const dynamic = "force-dynamic";

/** Platform fee of one store for its partner app/web: trial dates, days left, whether it takes orders, amount due. */
export async function GET(request: Request) {
  const gate = await requireSession(request, ["partner", "admin"]);
  if (!gate.ok) return gate.response;
  const organizationId = new URL(request.url).searchParams.get("organizationId")?.trim() || gate.session.organizationId || "";
  if (!organizationId || !(await mayManageOrganization(gate.session, organizationId))) return failure("Store not found.", 404, undefined, "ORGANIZATION_NOT_FOUND");
  try {
    return success(await platformFeeService.state(organizationId), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof PlatformFeeError) return failure(error.code, error.status, undefined, error.code);
    throw error;
  }
}
