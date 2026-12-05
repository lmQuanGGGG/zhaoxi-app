import { supportChatService } from "@/lib/services/support-chat-service";
import { photoResponse, sessionWithRole, supportChatFailure } from "@/lib/support-chat-http";

export const dynamic = "force-dynamic";

// GET → photo bytes for the customer of the thread (or the uploader of an unsent photo).
export async function GET(request: Request, { params }: { params: Promise<{ attachmentId: string }> }) {
  const { session, response } = await sessionWithRole(request, "customer");
  if (!session) return response;
  try {
    return photoResponse(await supportChatService.attachment(session, (await params).attachmentId));
  } catch (error) {
    return supportChatFailure(error, "Photo not found.");
  }
}
