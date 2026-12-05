import { authenticatedSession } from "@/lib/auth-request";
import { failure, success } from "@/lib/core/api-response";
import { csvResponse, partnerMonthlyStatementService, summaryCsv } from "@/lib/services/partner-monthly-statement-service";
import { statementFailure } from "@/lib/services/partner-statement-http";

export const dynamic = "force-dynamic";

/** Admin: every store's revenue, commission and net payout for a month (`?month=YYYY-MM`, `&format=csv`). */
export async function GET(request: Request) {
  const session = await authenticatedSession(request);
  if (!session || session.role !== "admin") return failure("Admin required.", 403, undefined, "ADMIN_REQUIRED");
  const url = new URL(request.url);
  try {
    const data = await partnerMonthlyStatementService.adminMonth(url.searchParams.get("month"));
    if (url.searchParams.get("format") === "csv") return csvResponse(summaryCsv(data), `doanh-thu-partner-${data.month}.csv`);
    return success(data);
  } catch (error) {
    return statementFailure(error, "STATEMENT_LOAD_FAILED");
  }
}
