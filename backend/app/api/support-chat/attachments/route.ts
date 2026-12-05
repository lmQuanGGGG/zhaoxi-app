import { success } from "@/lib/core/api-response";
import { supportChatService } from "@/lib/services/support-chat-service";
import { readSupportUpload, sessionWithRole, supportChatFailure } from "@/lib/support-chat-http";

export const dynamic = "force-dynamic";

// POST JSON { base64, width?, height? } or multipart { file, width?, height? } → a photo id to send with the next message.
export async function POST(request: Request) {
  const { session, response } = await sessionWithRole(request, "customer");
  if (!session) return response;
  try {
    return success(await supportChatService.upload({ userId: session.userId, role: "customer" }, await readSupportUpload(request)), { status: 201 });
  } catch (error) {
    return supportChatFailure(error, "Unable to upload the photo.");
  }
}
