import { success } from "@/lib/core/api-response";
import { SupportChatError, supportChatService } from "@/lib/services/support-chat-service";
import { readJson, sessionWithRole, supportChatFailure } from "@/lib/support-chat-http";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ threadId: string }> };

// GET → { thread, messages, events, recentOrders } and marks the customer's messages seen (?peek=1 does not).
export async function GET(request: Request, { params }: Context) {
  const { session, response } = await sessionWithRole(request, "staff");
  if (!session) return response;
  try {
    const peek = new URL(request.url).searchParams.get("peek") === "1";
    return success(await supportChatService.adminThread((await params).threadId, { markRead: !peek }));
  } catch (error) {
    return supportChatFailure(error, "Unable to load the support chat.");
  }
}

// POST { message, attachmentIds?, clientMessageId? } → staff reply (pushes the customer, ends the waiting turn).
export async function POST(request: Request, { params }: Context) {
  const { session, response } = await sessionWithRole(request, "staff");
  if (!session) return response;
  try {
    return success(await supportChatService.adminReply(session.userId, (await params).threadId, await readJson(request)), { status: 201 });
  } catch (error) {
    return supportChatFailure(error, "Unable to send the reply.");
  }
}

// PATCH { action: "assign", agentUserId | null } | { action: "close" } | { action: "reopen" }
export async function PATCH(request: Request, { params }: Context) {
  const { session, response } = await sessionWithRole(request, "staff");
  if (!session) return response;
  try {
    const threadId = (await params).threadId;
    const body = await readJson(request);
    if (body.action === "assign") return success(await supportChatService.adminAssign(session.userId, threadId, body.agentUserId));
    if (body.action === "close") return success(await supportChatService.adminSetStatus(session.userId, threadId, "resolved"));
    if (body.action === "reopen") return success(await supportChatService.adminSetStatus(session.userId, threadId, "open"));
    return supportChatFailure(new SupportChatError("SUPPORT_ACTION_INVALID"));
  } catch (error) {
    return supportChatFailure(error, "Unable to update the support chat.");
  }
}
