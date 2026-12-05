import { platformFeeService } from "@/lib/services/platform-fee-service";

export const dynamic = "force-dynamic";

/**
 * Platform fee reminders and suspensions. Also runs from the notification sweeps (lib/background-sweeps.ts);
 * this endpoint lets a scheduler (Vercel cron, sending `Authorization: Bearer $CRON_SECRET`) run it daily
 * even when nobody has a partner/admin app open. Safe to call repeatedly: each notice goes out once.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET || "";
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ ok: false, error: { code: "CRON_UNAUTHORIZED" } }, { status: 401 });
  return Response.json({ ok: true, data: await platformFeeService.evaluate() }, { headers: { "cache-control": "no-store" } });
}
