import { supportChatService } from "@/lib/services/support-chat-service";
import { photoResponse, sessionWithRole, supportChatFailure } from "@/lib/support-chat-http";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ attachmentId: string }> }) {
  const { session, response } = await sessionWithRole(request, "staff");
  if (!session) return response;
  try {
    return photoResponse(await supportChatService.attachment({ userId: session.userId, role: "admin" }, (await params).attachmentId));
  } catch (error) {
    return supportChatFailure(error, "Photo not found.");
  }
}
