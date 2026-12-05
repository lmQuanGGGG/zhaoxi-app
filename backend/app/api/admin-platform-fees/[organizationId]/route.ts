import { failure, success } from "@/lib/core/api-response";
import { requireSession } from "@/lib/security/route-authorization";
import { PlatformFeeError, platformFeeService } from "@/lib/services/platform-fee-service";

export const dynamic = "force-dynamic";

/**
 * Admin actions on a store's platform fee:
 * - `{ action: "extend", days }` extends the trial (from its end, or from today once it ended);
 * - `{ action: "mark_paid", paymentRef }` records a fee paid outside the app (cash, bank transfer).
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ organizationId: string }> }) {
  const gate = await requireSession(request, ["admin"]);
  if (!gate.ok) return gate.response;
  const { organizationId } = await params;
  const body = (await request.json().catch(() => ({}))) as { action?: string; days?: number; paymentRef?: string };
  try {
    if (body.action === "extend") return success(await platformFeeService.extendTrial(organizationId, Number(body.days)));
    if (body.action === "mark_paid") {
      const ref = String(body.paymentRef || "").trim();
      const result = await platformFeeService.markPlatformFeePaid(organizationId, ref ? `admin:${gate.session.userId}:${ref}` : "");
      return success(result.state);
    }
    return failure("Unknown action.", 422, undefined, "PLATFORM_FEE_ACTION_INVALID");
  } catch (error) {
    if (error instanceof PlatformFeeError) return failure(error.code, error.status, undefined, error.code);
    throw error;
  }
}
