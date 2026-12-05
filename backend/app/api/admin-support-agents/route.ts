import { failure, success } from "@/lib/core/api-response";
import { SupportAgentError, supportAgentService } from "@/lib/services/support-agent-service";
import { readJson, sessionWithRole } from "@/lib/support-chat-http";

export const dynamic = "force-dynamic";

// Support agents (admin only). GET → { agents }, GET ?q= → { agents, results } (account search by
// phone, email, username or name). POST { userId } promotes, DELETE { userId } demotes. Audit-logged.

function agentFailure(error: unknown) {
  if (error instanceof SupportAgentError) return failure("Unable to change the support agent.", error.status, undefined, error.code);
  console.error("[support-agents]", error);
  return failure("Unable to change the support agent.", 500, undefined, "SUPPORT_AGENT_FAILED");
}

export async function GET(request: Request) {
  const { session, response } = await sessionWithRole(request, "admin");
  if (!session) return response;
  try {
    const q = new URL(request.url).searchParams.get("q");
    const [agents, results] = await Promise.all([supportAgentService.list(), q ? supportAgentService.search(q) : Promise.resolve(undefined)]);
    return success({ agents, ...(results ? { results } : {}) });
  } catch (error) {
    return agentFailure(error);
  }
}

export async function POST(request: Request) {
  const { session, response } = await sessionWithRole(request, "admin");
  if (!session) return response;
  try {
    const result = await supportAgentService.grant(session.userId, (await readJson(request)).userId);
    return success({ ...result, agents: await supportAgentService.list() }, { status: result.changed ? 201 : 200 });
  } catch (error) {
    return agentFailure(error);
  }
}

export async function DELETE(request: Request) {
  const { session, response } = await sessionWithRole(request, "admin");
  if (!session) return response;
  try {
    const result = await supportAgentService.revoke(session.userId, (await readJson(request)).userId);
    return success({ ...result, agents: await supportAgentService.list() });
  } catch (error) {
    return agentFailure(error);
  }
}
