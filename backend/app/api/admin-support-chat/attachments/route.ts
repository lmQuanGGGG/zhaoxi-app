import { success } from "@/lib/core/api-response";
import { supportChatService } from "@/lib/services/support-chat-service";
import { readSupportUpload, sessionWithRole, supportChatFailure } from "@/lib/support-chat-http";

export const dynamic = "force-dynamic";

// POST multipart { file } or JSON { base64 } → a photo id for the next staff reply.
export async function POST(request: Request) {
  const { session, response } = await sessionWithRole(request, "admin");
  if (!session) return response;
  try {
    return success(await supportChatService.upload({ userId: session.userId, role: "admin" }, await readSupportUpload(request)), { status: 201 });
  } catch (error) {
    return supportChatFailure(error, "Unable to upload the photo.");
  }
}
