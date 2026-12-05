import { success } from "@/lib/core/api-response";
import { scheduleSupportSweep } from "@/lib/background-sweeps";
import { supportChatService } from "@/lib/services/support-chat-service";
import { sessionWithRole, supportChatFailure } from "@/lib/support-chat-http";

export const dynamic = "force-dynamic";

// Staff inbox: GET ?filter=active|waiting|mine|unassigned|resolved|all&q= → { threads, agents, summary, settings }.
// The admin web polls it every few seconds.
export async function GET(request: Request) {
  const { session, response } = await sessionWithRole(request, "admin");
  if (!session) return response;
  scheduleSupportSweep();
  try {
    const url = new URL(request.url);
    return success(await supportChatService.adminInbox(session.userId, { filter: url.searchParams.get("filter"), q: url.searchParams.get("q") }));
  } catch (error) {
    return supportChatFailure(error, "Unable to load the support inbox.");
  }
}
