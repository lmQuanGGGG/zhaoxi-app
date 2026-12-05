import { failure, success } from "@/lib/core/api-response";
import { mayManageOrganization, requireSession } from "@/lib/security/route-authorization";
import { platformFeeService } from "@/lib/services/platform-fee-service";

export const dynamic = "force-dynamic";

/**
 * Starts paying the platform fee of a store. The PayOS payment link is wired in when the shared PayOS
 * client lands; until then the apps show "online payment opens soon" for PLATFORM_FEE_PAYMENT_NOT_READY.
 * A confirmed payment must end in platformFeeService.markPlatformFeePaid(organizationId, paymentRef).
 */
export async function POST(request: Request) {
  const gate = await requireSession(request, ["partner"]);
  if (!gate.ok) return gate.response;
  const body = (await request.json().catch(() => ({}))) as { organizationId?: string };
  const organizationId = String(body.organizationId || gate.session.organizationId || "").trim();
  if (!organizationId || !(await mayManageOrganization(gate.session, organizationId))) return failure("Store not found.", 404, undefined, "ORGANIZATION_NOT_FOUND");
  const state = await platformFeeService.state(organizationId);
  if (state.status === "paid" || state.status === "exempt") return success({ state, checkoutUrl: null });
  return failure("Online payment of the platform fee is not available yet.", 503, { amount: state.feeAmount }, "PLATFORM_FEE_PAYMENT_NOT_READY");
}
