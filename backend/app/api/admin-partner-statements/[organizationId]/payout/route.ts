import { authenticatedSession } from "@/lib/auth-request";
import { failure, success } from "@/lib/core/api-response";
import { partnerMonthlyStatementService } from "@/lib/services/partner-monthly-statement-service";
import { statementFailure } from "@/lib/services/partner-statement-http";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ organizationId: string }> };

async function body(request: Request): Promise<Record<string, unknown>> {
  const value: unknown = await request.json().catch(() => ({}));
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

/** Admin only: mark a store's month as settled. Body `{ month, paidOn: "YYYY-MM-DD", note? }`. */
export async function PUT(request: Request, { params }: Context) {
  const session = await authenticatedSession(request);
  if (!session || session.role !== "admin") return failure("Admin required.", 403, undefined, "ADMIN_REQUIRED");
  const { organizationId } = await params;
  try {
    return success(await partnerMonthlyStatementService.markPaid(session.userId, organizationId, await body(request)));
  } catch (error) {
    return statementFailure(error, "PAYOUT_UPDATE_FAILED");
  }
}

/** Admin only: undo the "paid" mark. Body `{ month, note? }`. */
export async function DELETE(request: Request, { params }: Context) {
  const session = await authenticatedSession(request);
  if (!session || session.role !== "admin") return failure("Admin required.", 403, undefined, "ADMIN_REQUIRED");
  const { organizationId } = await params;
  try {
    return success(await partnerMonthlyStatementService.markUnpaid(session.userId, organizationId, await body(request)));
  } catch (error) {
    return statementFailure(error, "PAYOUT_UPDATE_FAILED");
  }
}
