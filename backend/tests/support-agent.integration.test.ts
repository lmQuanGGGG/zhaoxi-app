// Support agents: an admin promotes an existing ZhaoXi account, the agent signs in on the admin web
// with their own phone + app PIN, works the same support inbox (reply, assign, close) under their own
// name, gets the staff pushes, cannot reach any other admin API, and loses everything when demoted.
// Runs only against a throwaway local Postgres with the current schema:
// TEST_DATABASE_URL=postgres://...@localhost:PORT/db
import assert from "node:assert/strict";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { after as afterAll, before, describe, it } from "node:test";

const testUrl = process.env.TEST_DATABASE_URL || "";
const isLocal = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(testUrl);
if (isLocal) {
  process.env.DATABASE_URL = testUrl;
  delete process.env.POSTGRES_URL;
}

type Json = Record<string, unknown>;
type Agent = { id: string; name: string; phone: string | null };
const PIN = "246810";

/** Every route.ts under app/api whose first segment starts with one of the prefixes. */
function routeFiles(prefixes: string[], skip: string[]) {
  const root = path.join(process.cwd(), "app/api");
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name === "route.ts") out.push(path.relative(root, full));
    }
  };
  for (const top of readdirSync(root)) {
    if (prefixes.some((p) => top.startsWith(p)) && !skip.includes(top)) walk(path.join(root, top));
  }
  return out.sort();
}

describe("ZhaoXi support agents", { skip: isLocal ? false : "set TEST_DATABASE_URL to a local Postgres" }, () => {
  const runId = crypto.randomUUID().slice(0, 8);
  const digits = runId.replace(/\D/g, "").padEnd(7, "7").slice(0, 7);
  const agentPhone = `+8491${digits}`;
  let sql: import("postgres").Sql;
  let adminToken = "";
  let adminId = "";
  let agentId = "";
  let agentToken = "";
  let outsiderId = "";
  let customerToken = "";
  let threadId = "";

  const call = (token: string, method: string, url: string, body?: Json) =>
    new Request(`http://localhost${url}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const read = async <T>(response: Response) => ((await response.json()) as { data: T }).data;
  const errorCode = async (response: Response) => ((await response.json()) as { error?: { code?: string } }).error?.code;
  const params = <T extends Json>(value: T) => ({ params: Promise.resolve(value) });
  const routes = {
    agents: () => import("@/app/api/admin-support-agents/route"),
    login: () => import("@/app/api/auth/support-agent/login/route"),
    inbox: () => import("@/app/api/admin-support-chat/route"),
    deskThread: () => import("@/app/api/admin-support-chat/[threadId]/route"),
    settings: () => import("@/app/api/admin-support-chat/settings/route"),
    deskUpload: () => import("@/app/api/admin-support-chat/attachments/route"),
    deskPhoto: () => import("@/app/api/admin-support-chat/attachments/[attachmentId]/route"),
    home: () => import("@/app/api/support-chat/route"),
    customerThread: () => import("@/app/api/support-chat/[threadId]/route"),
    legacySupport: () => import("@/app/api/support/route"),
  };
  const login = async (body: Json) => (await routes.login()).POST(call("", "POST", "/api/auth/support-agent/login", body));
  // Other test files add chats in parallel: look at this run's customer only.
  const inbox = async (token: string) => (await routes.inbox()).GET(call(token, "GET", `/api/admin-support-chat?filter=all&q=${runId}`));
  const recipients = async (assigned: string | null) => (await import("@/lib/services/support-admin-push-service")).supportAdminPushService.recipients(assigned);

  before(async () => {
    const postgres = (await import("postgres")).default;
    sql = postgres(testUrl, { max: 1, onnotice: () => undefined });
    const { sessionService } = await import("@/lib/services/session-service");
    const { customerPinService } = await import("@/lib/services/customer-pin-service");
    await sql`insert into languages (code, name, native_name) values ('zh-CN','Chinese','中文'), ('vi-VN','Vietnamese','Tiếng Việt') on conflict do nothing`;
    const [admin] = await sql`insert into users (nickname, email) values ('ZhaoXi Admin test', ${`admin-${runId}@zhaoxi.test`}) returning id`;
    const [agent] = await sql`insert into users (nickname, phone) values (${`Lan Hỗ trợ ${runId}`}, ${agentPhone}) returning id`;
    const [outsider] = await sql`insert into users (nickname, phone) values (${`Người ngoài ${runId}`}, ${`+8492${digits}`}) returning id`;
    const [customer] = await sql`insert into users (nickname, phone, preferred_locale) values (${`Khách hỏi ${runId}`}, ${`+8493${digits}`}, 'vi-VN') returning id`;
    adminId = admin.id;
    agentId = agent.id;
    outsiderId = outsider.id;
    await sql`insert into user_roles (user_id, role, is_active) values (${admin.id}, 'admin', true), (${agent.id}, 'customer', true), (${outsider.id}, 'customer', true), (${customer.id}, 'customer', true)`;
    adminToken = (await sessionService.issue({ userId: admin.id, role: "admin" })).accessToken;
    customerToken = (await sessionService.issue({ userId: customer.id, role: "customer" })).accessToken;
    // Both people set a PIN in the ZhaoXi app; only one will be promoted.
    for (const id of [agent.id, outsider.id]) {
      const app = (await sessionService.issue({ userId: id, role: "customer" })).session;
      await customerPinService.set(app, PIN);
    }
    const created = await (await routes.home()).POST(call(customerToken, "POST", "/api/support-chat", { topic: "other", message: `Cần giúp ${runId}` }));
    assert.equal(created.status, 201);
    threadId = (await read<{ thread: { id: string } }>(created)).thread.id;
  });

  afterAll(async () => {
    await sql?.end();
  });

  it("only admins manage agents", async () => {
    const { GET, POST } = await routes.agents();
    assert.equal((await GET(call(customerToken, "GET", "/api/admin-support-agents"))).status, 403);
    assert.equal((await POST(call(customerToken, "POST", "/api/admin-support-agents", { userId: outsiderId }))).status, 403);
    assert.equal((await GET(call("", "GET", "/api/admin-support-agents"))).status, 401);
  });

  it("an account that is not an agent cannot open the support desk", async () => {
    const response = await login({ login: `0${`+8492${digits}`.slice(3)}`, pin: PIN });
    assert.equal(response.status, 403);
    assert.equal(await errorCode(response), "SUPPORT_AGENT_REQUIRED");
  });

  it("an admin finds the account by phone and promotes it (audit-logged)", async () => {
    const { GET, POST } = await routes.agents();
    // Typed the Vietnamese way: "09 1…" for the stored "+849 1…".
    const local = `0${agentPhone.slice(3)}`;
    const found = await read<{ results: Array<Agent & { isAgent: boolean }> }>(await GET(call(adminToken, "GET", `/api/admin-support-agents?q=${encodeURIComponent(local.slice(0, 4) + " " + local.slice(4))}`)));
    const hit = found.results.find((r) => r.id === agentId);
    assert.ok(hit, "found by phone");
    assert.equal(hit.isAgent, false);

    const promoted = await POST(call(adminToken, "POST", "/api/admin-support-agents", { userId: agentId }));
    assert.equal(promoted.status, 201);
    const body = await read<{ changed: boolean; agents: Agent[] }>(promoted);
    assert.equal(body.changed, true);
    assert.ok(body.agents.some((a) => a.id === agentId));
    const again = await POST(call(adminToken, "POST", "/api/admin-support-agents", { userId: agentId }));
    assert.equal(again.status, 200, "promoting twice is a no-op");

    const [log] = await sql`select actor_user_id, action from operations_audit_logs where target_id = ${agentId} order by created_at`;
    assert.equal(log.action, "support-agent.grant");
    assert.equal(log.actor_user_id, adminId);
    const [count] = await sql`select count(*)::int as n from operations_audit_logs where target_id = ${agentId}`;
    assert.equal(count.n, 1, "the no-op is not logged");
  });

  it("guests cannot be promoted", async () => {
    const [guest] = await sql`insert into users (nickname, is_guest) values ('Khách tạm', true) returning id`;
    const response = await (await routes.agents()).POST(call(adminToken, "POST", "/api/admin-support-agents", { userId: guest.id }));
    assert.equal(response.status, 422);
    assert.equal(await errorCode(response), "GUEST_CANNOT_BE_AGENT");
  });

  it("the agent signs in with their own phone and app PIN", async () => {
    const wrong = await login({ login: agentPhone, pin: "000000" });
    assert.equal(wrong.status, 401);
    const response = await login({ login: `0${agentPhone.slice(3)}`, pin: PIN, deviceName: "Test" });
    assert.equal(response.status, 200);
    const issued = await read<{ accessToken: string; session: { role: string; userId: string; displayName: string } }>(response);
    assert.equal(issued.session.role, "support_agent");
    assert.equal(issued.session.userId, agentId);
    agentToken = issued.accessToken;
  });

  it("the agent sees the same inbox as the admin desk", async () => {
    const asAgent = await read<{ threads: Array<{ id: string }>; agents: Agent[]; viewerRole: string; me: string }>(await inbox(agentToken));
    const asAdmin = await read<{ threads: Array<{ id: string }>; viewerRole: string }>(await inbox(adminToken));
    assert.equal(asAgent.viewerRole, "support_agent");
    assert.equal(asAdmin.viewerRole, "admin");
    assert.equal(asAgent.me, agentId);
    assert.deepEqual(asAgent.threads.map((t) => t.id), asAdmin.threads.map((t) => t.id));
    assert.ok(asAgent.threads.some((t) => t.id === threadId));
    assert.ok(asAgent.agents.some((a) => a.id === agentId), "agents can be assigned chats");
  });

  it("the agent replies under their own name, assigns themselves and closes the chat", async () => {
    const desk = await routes.deskThread();
    const upload = await (await routes.deskUpload()).POST(call(agentToken, "POST", "/api/admin-support-chat/attachments", {
      base64: "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
    }));
    assert.equal(upload.status, 201);
    const photo = await read<{ id: string }>(upload);
    const reply = await desk.POST(call(agentToken, "POST", `/api/admin-support-chat/${threadId}`, { message: "Chào anh, em Lan đây", attachmentIds: [photo.id] }), params({ threadId }));
    assert.equal(reply.status, 201);
    const seen = await (await routes.deskPhoto()).GET(call(agentToken, "GET", `/api/admin-support-chat/attachments/${photo.id}`), params({ attachmentId: photo.id }));
    assert.equal(seen.status, 200, "the agent can open the photo they sent");

    const view = await read<{ messages: Array<{ senderRole: string; senderName: string | null; body: string }> }>(
      await (await routes.customerThread()).GET(call(customerToken, "GET", `/api/support-chat/${threadId}`), params({ threadId })),
    );
    const answer = view.messages.find((m) => m.body === "Chào anh, em Lan đây");
    assert.equal(answer?.senderRole, "admin");
    assert.equal(answer?.senderName, "Lan", "the customer sees the agent's own first name, not 'ZhaoXi Admin'");

    const assigned = await desk.PATCH(call(agentToken, "PATCH", `/api/admin-support-chat/${threadId}`, { action: "assign", agentUserId: agentId }), params({ threadId }));
    assert.equal(assigned.status, 200);
    assert.deepEqual(await recipients(agentId), [agentId], "pushes for an assigned chat go to the agent");
    const closed = await desk.PATCH(call(agentToken, "PATCH", `/api/admin-support-chat/${threadId}`, { action: "close" }), params({ threadId }));
    assert.equal(closed.status, 200);
    const reopened = await desk.PATCH(call(agentToken, "PATCH", `/api/admin-support-chat/${threadId}`, { action: "reopen" }), params({ threadId }));
    assert.equal(reopened.status, 200);
  });

  it("unassigned chats push every admin and every agent", async () => {
    const targets = await recipients(null);
    assert.ok(targets.includes(agentId));
    assert.ok(targets.includes(adminId));
  });

  it("the agent reads but cannot change the desk settings", async () => {
    const { GET, PATCH } = await routes.settings();
    assert.equal((await GET(call(agentToken, "GET", "/api/admin-support-chat/settings"))).status, 200);
    const denied = await PATCH(call(agentToken, "PATCH", "/api/admin-support-chat/settings", { zaloFallbackMinutes: 1 }));
    assert.equal(denied.status, 403);
  });

  it("the agent cannot reach any other admin API", async () => {
    const { GET } = await routes.agents();
    assert.equal((await GET(call(agentToken, "GET", "/api/admin-support-agents"))).status, 403, "cannot promote people");
    const legacy = await (await routes.legacySupport()).GET(call(agentToken, "GET", "/api/support"));
    assert.equal(legacy.status, 403, "the old support API (any signed-in role) does not take agent sessions");

    // Every GET/POST/PATCH/DELETE handler of every admin and platform-admin route must refuse the agent.
    const files = routeFiles(["admin-", "operations-", "release", "runtime-control", "rollout-guard", "observability"], ["admin-support-chat"]);
    assert.ok(files.length > 30, `found ${files.length} admin routes`);
    const leaks: string[] = [];
    for (const file of files) {
      const mod = (await import(`@/app/api/${file.replace(/\.ts$/, "")}`)) as Record<string, unknown>;
      for (const method of ["GET", "POST", "PATCH", "PUT", "DELETE"]) {
        const handler = mod[method];
        if (typeof handler !== "function") continue;
        const url = `/api/${path.dirname(file)}`;
        const dummy = new Proxy({}, { get: () => "00000000-0000-4000-8000-000000000000" });
        const statusFor = async (token: string) => {
          try {
            return ((await handler(call(token, method, url, method === "GET" || method === "DELETE" ? undefined : {}), { params: Promise.resolve(dummy) })) as Response).status;
          } catch {
            return -1;
          }
        };
        const status = await statusFor(agentToken);
        if (status === 401 || status === 403) continue;
        // Public endpoints (release channel, health, runtime switch) answer anyone the same way.
        if (status < 300 && (await statusFor("")) === status) continue;
        leaks.push(`${method} ${url} → ${status}`);
      }
    }
    assert.deepEqual(leaks, [], "admin routes answered an agent session");
  });

  it("a demoted agent loses access at once (audit-logged)", async () => {
    const { sessionService } = await import("@/lib/services/session-service");
    // A token minted before the demotion that somehow was not revoked must still be refused.
    const stray = (await sessionService.issue({ userId: agentId, role: "support_agent" })).accessToken;
    const demoted = await (await routes.agents()).DELETE(call(adminToken, "DELETE", "/api/admin-support-agents", { userId: agentId }));
    assert.equal(demoted.status, 200);
    const body = await read<{ changed: boolean; sessionsEnded: number; agents: Agent[] }>(demoted);
    assert.equal(body.changed, true);
    assert.ok(body.sessionsEnded >= 2, "the agent's sessions were ended");
    assert.ok(!body.agents.some((a) => a.id === agentId));

    assert.equal((await inbox(agentToken)).status, 401, "the signed-in agent is signed out");
    const fresh = (await sessionService.issue({ userId: agentId, role: "support_agent" })).accessToken;
    for (const token of [stray, fresh]) {
      const response = await inbox(token);
      assert.ok(response.status === 401 || response.status === 403, `inbox answered ${response.status}`);
    }
    const reply = await (await routes.deskThread()).POST(call(fresh, "POST", `/api/admin-support-chat/${threadId}`, { message: "vẫn trả lời?" }), params({ threadId }));
    assert.equal(reply.status, 403);
    assert.equal((await login({ login: agentPhone, pin: PIN })).status, 403, "cannot sign in as an agent any more");
    assert.ok(!(await recipients(null)).includes(agentId), "no more staff pushes");
    const fallback = await recipients(agentId);
    assert.ok(fallback.includes(adminId) && !fallback.includes(agentId), "a chat still assigned to them pushes the remaining staff instead");
    const [log] = await sql`select action from operations_audit_logs where target_id = ${agentId} order by created_at desc limit 1`;
    assert.equal(log.action, "support-agent.revoke");
    assert.equal((await inbox(adminToken)).status, 200, "admins are unaffected");
  });

  it("a demoted agent can be promoted again", async () => {
    const response = await (await routes.agents()).POST(call(adminToken, "POST", "/api/admin-support-agents", { userId: agentId }));
    assert.equal(response.status, 201);
    const relogin = await login({ login: agentPhone, pin: PIN });
    assert.equal(relogin.status, 200);
    assert.equal((await inbox((await read<{ accessToken: string }>(relogin)).accessToken)).status, 200);
  });
});
