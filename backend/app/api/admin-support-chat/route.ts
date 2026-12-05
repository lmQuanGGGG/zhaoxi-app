import { success } from "@/lib/core/api-response";
import { scheduleSupportSweep } from "@/lib/background-sweeps";
import { supportChatService } from "@/lib/services/support-chat-service";
import { sessionWithRole, supportChatFailure } from "@/lib/support-chat-http";

export const dynamic = "force-dynamic";

// Staff inbox (admins and support agents): GET ?filter=active|waiting|mine|unassigned|resolved|all&q=
// → { threads, agents, summary, settings, viewerRole }.
// The admin web polls it every few seconds.
export async function GET(request: Request) {
  const { session, response } = await sessionWithRole(request, "staff");
  if (!session) return response;
  scheduleSupportSweep();
  try {
    const url = new URL(request.url);
    const inbox = await supportChatService.adminInbox(session.userId, { filter: url.searchParams.get("filter"), q: url.searchParams.get("q") });
    // The desk hides admin-only tools (settings, agent management) from support agents.
    return success({ ...inbox, viewerRole: session.role === "admin" ? "admin" : "support_agent" });
  } catch (error) {
    return supportChatFailure(error, "Unable to load the support inbox.");
  }
}
