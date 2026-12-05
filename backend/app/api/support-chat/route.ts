import { success } from "@/lib/core/api-response";
import { scheduleSupportSweep } from "@/lib/background-sweeps";
import { supportChatService } from "@/lib/services/support-chat-service";
import { readJson, sessionWithRole, supportChatFailure } from "@/lib/support-chat-http";

export const dynamic = "force-dynamic";

// Customer side of the "Hỗ trợ ZhaoXi" mini app.
// GET  → { threads, orders (to attach), topics, unread, settings: { chatEnabled, zalo } }
// POST { topic, requestId?, subject?, message, attachmentIds?, clientMessageId?, locale? } → { id: "support:<uuid>", thread }
export async function GET(request: Request) {
  const { session, response } = await sessionWithRole(request, "customer");
  if (!session) return response;
  scheduleSupportSweep();
  try {
    return success(await supportChatService.customerHome(session.userId));
  } catch (error) {
    return supportChatFailure(error, "Unable to load support chats.");
  }
}

export async function POST(request: Request) {
  const { session, response } = await sessionWithRole(request, "customer");
  if (!session) return response;
  try {
    const body = await readJson(request);
    return success(await supportChatService.customerCreate(session.userId, body, typeof body.locale === "string" ? body.locale : null), { status: 201 });
  } catch (error) {
    return supportChatFailure(error, "Unable to open a support chat.");
  }
}
