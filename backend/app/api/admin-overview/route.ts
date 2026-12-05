import { authenticatedSession } from "@/lib/auth-request";
import { failure, success } from "@/lib/core/api-response";
import { overviewPeriod } from "@/lib/services/admin-overview";
import { adminOverviewService } from "@/lib/services/admin-overview-service";
export const dynamic = "force-dynamic";

/** Platform totals for the admin home. Admin sessions only. `?days=7|30|90` (default 7). */
export async function GET(request: Request) {
  const session = await authenticatedSession(request);
  if (!session) return failure("Authentication required.", 401, undefined, "AUTH_REQUIRED");
  if (session.role !== "admin") return failure("Admin required.", 403, undefined, "ADMIN_REQUIRED");
  const days = overviewPeriod(new URL(request.url).searchParams.get("days"));
  try {
    return success(await adminOverviewService.overview(days));
  } catch (error) {
    console.error(error);
    return failure("Unable to load the platform overview.", 500, undefined, "ADMIN_OVERVIEW_LOAD_FAILED");
  }
}
