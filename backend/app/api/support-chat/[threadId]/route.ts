import { success } from "@/lib/core/api-response";
import { scheduleSupportSweep } from "@/lib/background-sweeps";
import { supportChatService } from "@/lib/services/support-chat-service";
import { readJson, sessionWithRole, supportChatFailure } from "@/lib/support-chat-http";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ threadId: string }> };

// GET → { thread, messages, settings }; the mini app polls it while the chat is open.
export async function GET(request: Request, { params }: Context) {
  const { session, response } = await sessionWithRole(request, "customer");
  if (!session) return response;
  scheduleSupportSweep();
  try {
    return success(await supportChatService.customerThread(session.userId, decodeURIComponent((await params).threadId)));
  } catch (error) {
    return supportChatFailure(error, "Unable to load the support chat.");
  }
}

// POST { message, attachmentIds?, clientMessageId? } → the stored message (a retry with the same clientMessageId returns it again).
export async function POST(request: Request, { params }: Context) {
  const { session, response } = await sessionWithRole(request, "customer");
  if (!session) return response;
  try {
    return success(await supportChatService.customerSend(session.userId, decodeURIComponent((await params).threadId), await readJson(request)), { status: 201 });
  } catch (error) {
    return supportChatFailure(error, "Unable to send the message.");
  }
}

// PATCH → marks staff and system messages read.
export async function PATCH(request: Request, { params }: Context) {
  const { session, response } = await sessionWithRole(request, "customer");
  if (!session) return response;
  try {
    return success(await supportChatService.customerRead(session.userId, decodeURIComponent((await params).threadId)));
  } catch (error) {
    return supportChatFailure(error, "Unable to mark the chat read.");
  }
}
