import { authenticatedSession } from "@/lib/auth-request";
import { failure, success } from "@/lib/core/api-response";
import { csvResponse, ordersCsv, partnerMonthlyStatementService } from "@/lib/services/partner-monthly-statement-service";
import { statementFailure } from "@/lib/services/partner-statement-http";

export const dynamic = "force-dynamic";

// Read-only on purpose: a store sees its revenue, commission and payout status, but only admins
// change payouts (app/api/admin-partner-statements). Do not add POST/PUT/PATCH/DELETE here.

/** Store: its own month (`?organizationId=&month=YYYY-MM`, `&format=csv`). */
export async function GET(request: Request) {
  const session = await authenticatedSession(request);
  if (!session || session.role !== "partner") return failure("Partner required.", 403, undefined, "PARTNER_REQUIRED");
  const url = new URL(request.url);
  const organizationId = url.searchParams.get("organizationId") || session.organizationId;
  if (!organizationId) return failure("organizationId required.", 422, undefined, "ORGANIZATION_REQUIRED");
  try {
    const data = await partnerMonthlyStatementService.partnerMonth(session.userId, organizationId, url.searchParams.get("month"));
    if (url.searchParams.get("format") === "csv") return csvResponse(ordersCsv(data), `doanh-thu-${data.organization.code}-${data.month}.csv`);
    return success(data);
  } catch (error) {
    return statementFailure(error, "STATEMENT_LOAD_FAILED");
  }
}
