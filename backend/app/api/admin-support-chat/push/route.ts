import { failure, success } from "@/lib/core/api-response";
import { supportAdminPushService } from "@/lib/services/support-admin-push-service";
import { readJson, sessionWithRole } from "@/lib/support-chat-http";

export const dynamic = "force-dynamic";

// Browser push for staff: GET → { publicKey } (null when VAPID keys are not configured),
// POST { subscription } stores it, DELETE { endpoint } removes it.
export async function GET(request: Request) {
  const { session, response } = await sessionWithRole(request, "admin");
  if (!session) return response;
  return success({ publicKey: supportAdminPushService.publicKey() });
}

export async function POST(request: Request) {
  const { session, response } = await sessionWithRole(request, "admin");
  if (!session) return response;
  try {
    const body = await readJson(request);
    return success(await supportAdminPushService.subscribe(session.userId, (body.subscription || {}) as never), { status: 201 });
  } catch {
    return failure("Invalid push subscription.", 422, undefined, "PUSH_SUBSCRIPTION_INVALID");
  }
}

export async function DELETE(request: Request) {
  const { session, response } = await sessionWithRole(request, "admin");
  if (!session) return response;
  return success(await supportAdminPushService.unsubscribe(session.userId, (await readJson(request)).endpoint));
}
