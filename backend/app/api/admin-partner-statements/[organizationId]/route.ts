import { authenticatedSession } from "@/lib/auth-request";
import { failure, success } from "@/lib/core/api-response";
import { csvResponse, ordersCsv, partnerMonthlyStatementService } from "@/lib/services/partner-monthly-statement-service";
import { statementFailure } from "@/lib/services/partner-statement-http";

export const dynamic = "force-dynamic";

/** Admin: one store's month with every order (`?month=YYYY-MM`, `&format=csv`). */
export async function GET(request: Request, { params }: { params: Promise<{ organizationId: string }> }) {
  const session = await authenticatedSession(request);
  if (!session || session.role !== "admin") return failure("Admin required.", 403, undefined, "ADMIN_REQUIRED");
  const { organizationId } = await params;
  const url = new URL(request.url);
  try {
    const data = await partnerMonthlyStatementService.organizationMonth(organizationId, url.searchParams.get("month"));
    if (url.searchParams.get("format") === "csv") return csvResponse(ordersCsv(data), `doanh-thu-${data.organization.code}-${data.month}.csv`);
    return success(data);
  } catch (error) {
    return statementFailure(error, "STATEMENT_LOAD_FAILED");
  }
}
