import { authenticatedSession } from "@/lib/auth-request";
import { failure, success } from "@/lib/core/api-response";
import { orderChatErrorStatus, orderChatService, readOrderChatUpload } from "@/lib/services/order-chat-service";
import { supportChatService } from "@/lib/services/support-chat-service";
import { readSupportUpload, supportChatFailure } from "@/lib/support-chat-http";

export const dynamic = "force-dynamic";

// POST multipart { file, width?, height? } → a photo to attach to the next message.
// Order chats and ZhaoXi support chats take photos; request inquiries (housing / travel / payment) do not.
export async function POST(request: Request, { params }: { params: Promise<{ threadId: string }> }) {
  const session = await authenticatedSession(request);
  if (!session || session.role !== "customer") return failure("Customer required.", 401);
  const [kind, id] = decodeURIComponent((await params).threadId).split(":");
  if (kind === "support" && id) {
    // Same store and rules as POST /api/support-chat/attachments; the photo is bound to the thread on send.
    try {
      return success(await supportChatService.upload({ userId: session.userId, role: "customer" }, await readSupportUpload(request)), { status: 201 });
    } catch (e) {
      return supportChatFailure(e, "Unable to upload photo.");
    }
  }
  try {
    if (kind !== "order" || !id) return failure("Photos are only supported in order and support chats.", 404, undefined, "ORDER_CHAT_NOT_FOUND");
    return success(await orderChatService.customerUpload(session.userId, id, await readOrderChatUpload(request)), { status: 201 });
  } catch (e) {
    const code = e instanceof Error ? e.message : "ATTACHMENT_FAILED";
    return failure("Unable to upload photo.", orderChatErrorStatus(code), undefined, code);
  }
}
