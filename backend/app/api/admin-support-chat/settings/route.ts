import { failure, success } from "@/lib/core/api-response";
import { customerSupportSettingsService, SupportSettingsError } from "@/lib/services/customer-support-settings-service";
import { supportChatService } from "@/lib/services/support-chat-service";
import { readJson, sessionWithRole } from "@/lib/support-chat-http";

export const dynamic = "force-dynamic";

// Support chat settings on the admin page: { chatEnabled, zaloFallbackEnabled, zaloFallbackPhone, zaloFallbackMinutes,
// groupLinks }. Fields left out keep their value; groupLinks (when sent) replaces the whole list.
export async function GET(request: Request) {
  const { session, response } = await sessionWithRole(request, "admin");
  if (!session) return response;
  return success(await supportChatService.settings());
}

export async function PATCH(request: Request) {
  const { session, response } = await sessionWithRole(request, "admin");
  if (!session) return response;
  try {
    const body = await readJson(request);
    await customerSupportSettingsService.updateChatSettings(body, session.userId);
    return success(await supportChatService.settings());
  } catch (error) {
    if (error instanceof SupportSettingsError) return failure("Invalid support settings.", 422, error.index === null ? undefined : { index: error.index }, error.message);
    console.error("[support-chat] settings", error);
    return failure("Unable to save support settings.", 500, undefined, "SUPPORT_SETTINGS_FAILED");
  }
}
