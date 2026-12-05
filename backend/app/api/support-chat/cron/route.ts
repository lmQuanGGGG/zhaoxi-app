import { supportChatService } from "@/lib/services/support-chat-service";

export const dynamic = "force-dynamic";

// Zalo fallback sweep for a scheduler (Vercel Cron, GitHub Actions, cron-job.org…):
// GET with `Authorization: Bearer $CRON_SECRET`, every 1–5 minutes. Safe to call as often as wanted:
// each waiting turn gets at most one Zalo message. The same sweep also runs after customer/admin polls
// (lib/background-sweeps.ts), so the cron only matters when nobody has the app or admin open.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET || "";
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: { code: "CRON_UNAUTHORIZED" } }, { status: 401 });
  }
  try {
    return Response.json({ ok: true, data: await supportChatService.sweepZaloFallback() }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("[support-chat] cron sweep failed", error);
    return Response.json({ ok: false, error: { code: "SUPPORT_SWEEP_FAILED" } }, { status: 500 });
  }
}
