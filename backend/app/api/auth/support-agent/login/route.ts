import { failure, success } from "@/lib/core/api-response";
import { CustomerPinError } from "@/lib/services/customer-pin-service";
import { SupportAgentError, supportAgentService } from "@/lib/services/support-agent-service";

export const dynamic = "force-dynamic";

// Support agent sign-in on the admin web: POST { login (phone or username), pin, deviceId?, deviceName? }
// → a `support_agent` session (same shape as the other sign-ins). The PIN is the one the person set
// in the ZhaoXi app; 5 wrong tries lock it for 15 minutes.
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const issued = await supportAgentService.login(body && typeof body === "object" ? body : {});
    const response = success({ ...issued, session: issued.session });
    response.headers.set("cache-control", "no-store");
    return response;
  } catch (error) {
    if (error instanceof CustomerPinError) return failure(error.message, error.status, undefined, error.code);
    if (error instanceof SupportAgentError) return failure("This account is not a ZhaoXi support agent.", error.status, undefined, error.code);
    console.error("[support-agent.login]", error);
    return failure("Unable to sign in.", 500, undefined, "SUPPORT_AGENT_LOGIN_FAILED");
  }
}
