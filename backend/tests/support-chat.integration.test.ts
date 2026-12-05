// End-to-end check of the "Hỗ trợ ZhaoXi" support chat: the customer opens a chat from the mini app
// (topic, linked order, photo), staff see it in the admin inbox, reply, assign, close and reopen, and
// the Zalo fallback goes out once per waiting turn after the configured wait.
// Runs only against a throwaway local Postgres with migration 0017 applied:
// TEST_DATABASE_URL=postgres://...@localhost:PORT/db
import assert from "node:assert/strict";
import { after as afterAll, before, describe, it } from "node:test";

const testUrl = process.env.TEST_DATABASE_URL || "";
const isLocal = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(testUrl);
if (isLocal) {
  process.env.DATABASE_URL = testUrl;
  delete process.env.POSTGRES_URL;
}

type ExpoMessage = { to: string; title: string; body: string; badge?: number; data: Record<string, string> };
type Json = Record<string, unknown>;
type Message = { id: string; senderRole: string; kind: string; body: string; status: string; clientMessageId: string | null; attachments: Array<{ id: string; url: string }>; zalo: { phone: string; url: string } | null };
type ThreadView = { thread: { id: string; status: string; topic: string; request: { requestCode: string } | null; awaitingReplySince: string | null; zaloFallbackDueAt: string | null; assignedAgent: { id: string } | null }; messages: Message[] };

// A 1×1 JPEG.
const JPEG = "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";
const MINUTE = 60_000;

describe("ZhaoXi support chat", { skip: isLocal ? false : "set TEST_DATABASE_URL to a local Postgres" }, () => {
  const pushes: ExpoMessage[] = [];
  const realFetch = globalThis.fetch;
  const runId = crypto.randomUUID().slice(0, 8);
  let sql: import("postgres").Sql;
  let customerToken = "";
  let otherToken = "";
  let adminToken = "";
  let adminId = "";
  let secondAdminId = "";
  let requestId = "";
  let threadId = "";

  const call = (token: string, method: string, url: string, body?: Json) =>
    new Request(`http://localhost${url}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const read = async <T>(response: Response) => ((await response.json()) as { data: T }).data;
  const params = <T extends Json>(value: T) => ({ params: Promise.resolve(value) });
  const routes = {
    home: () => import("@/app/api/support-chat/route"),
    thread: () => import("@/app/api/support-chat/[threadId]/route"),
    upload: () => import("@/app/api/support-chat/attachments/route"),
    photo: () => import("@/app/api/support-chat/attachments/[attachmentId]/route"),
    cron: () => import("@/app/api/support-chat/cron/route"),
    inbox: () => import("@/app/api/admin-support-chat/route"),
    deskThread: () => import("@/app/api/admin-support-chat/[threadId]/route"),
    settings: () => import("@/app/api/admin-support-chat/settings/route"),
  };
  const sweep = async (minutesFromNow: number) => {
    const { supportChatService } = await import("@/lib/services/support-chat-service");
    return supportChatService.sweepZaloFallback(new Date(Date.now() + minutesFromNow * MINUTE));
  };
  const customerView = async () => read<ThreadView>(await (await routes.thread()).GET(call(customerToken, "GET", `/api/support-chat/${threadId}`), params({ threadId })));
  const zaloMessages = async () => (await customerView()).messages.filter((m) => m.kind === "zalo_fallback");
  const waitForPush = async (match: (p: ExpoMessage) => boolean) => {
    for (let i = 0; i < 100 && !pushes.some(match); i++) await new Promise((resolve) => setTimeout(resolve, 20));
    return pushes.find(match);
  };
  // Other test files run in parallel and may leave waiting chats: count only this chat's Zalo messages.
  const sentHere = async (minutesFromNow: number) => {
    const before = (await zaloMessages()).length;
    await sweep(minutesFromNow);
    return (await zaloMessages()).length - before;
  };
  const customerSays = async (message: string, extra: Json = {}) =>
    (await routes.thread()).POST(call(customerToken, "POST", `/api/support-chat/${threadId}`, { message, ...extra }), params({ threadId }));
  const adminSays = async (message: string) =>
    (await routes.deskThread()).POST(call(adminToken, "POST", `/api/admin-support-chat/${threadId}`, { message }), params({ threadId }));

  before(async () => {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).startsWith("https://exp.host/")) {
        const messages = JSON.parse(String(init?.body)) as ExpoMessage[];
        pushes.push(...messages);
        return new Response(JSON.stringify({ data: messages.map(() => ({ status: "ok" })) }), { status: 200 });
      }
      return realFetch(input, init);
    }) as typeof fetch;

    const postgres = (await import("postgres")).default;
    sql = postgres(testUrl, { max: 1, onnotice: () => undefined });
    const { sessionService } = await import("@/lib/services/session-service");
    await sql`insert into languages (code, name, native_name) values ('zh-CN','Chinese','中文'), ('vi-VN','Vietnamese','Tiếng Việt') on conflict do nothing`;
    // Start every run from the default settings (15 minutes, 0961499943, on).
    await sql`delete from customer_support_settings where scope = 'default'`;
    // Threads left waiting by other runs would be swept too; close them so counts stay about this run.
    await sql`update customer_support_threads set status = 'resolved', awaiting_reply_since = null`;
    const digits = runId.replace(/\D/g, "").padEnd(7, "5").slice(0, 7);
    const [customer] = await sql`insert into users (nickname, phone, preferred_locale) values ('Khách chat', ${"+8481" + digits}, 'vi-VN') returning id`;
    const [other] = await sql`insert into users (nickname, phone) values ('Khách lạ', ${"+8482" + digits}) returning id`;
    const [admin] = await sql`insert into users (nickname, phone) values ('Lan CSKH', ${"+8483" + digits}) returning id`;
    const [admin2] = await sql`insert into users (nickname, phone) values ('Minh CSKH', ${"+8484" + digits}) returning id`;
    adminId = admin.id;
    secondAdminId = admin2.id;
    await sql`insert into user_roles (user_id, role, is_active) values (${admin.id}, 'admin', true), (${admin2.id}, 'admin', true)`;
    await sql`insert into customer_mobile_push_devices (user_id, expo_push_token, platform, locale) values (${customer.id}, ${`ExponentPushToken[chat-${runId}]`}, 'ios', 'ko-KR')`;
    const [mod] = await sql`insert into modules (code, route) values (${"supportchat" + runId}, '/x') returning id`;
    const [request] = await sql`insert into service_requests (request_code, module_id, locale, customer_id, customer_name, customer_phone, title)
      values (${"ZX-SC" + runId}, ${mod.id}, 'vi-VN', ${customer.id}, 'Khách chat', '0900000000', 'Thuê xe') returning id`;
    requestId = request.id;
    customerToken = (await sessionService.issue({ userId: customer.id, role: "customer" })).accessToken;
    otherToken = (await sessionService.issue({ userId: other.id, role: "customer" })).accessToken;
    adminToken = (await sessionService.issue({ userId: admin.id, role: "admin" })).accessToken;
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    await sql?.end();
  });

  it("lists the customer's orders and the default Zalo settings", async () => {
    const home = await read<{ orders: Array<{ id: string }>; settings: { chatEnabled: boolean; zalo: { phone: string; url: string; minutes: number } } }>(
      await (await routes.home()).GET(call(customerToken, "GET", "/api/support-chat")),
    );
    assert.ok(home.orders.some((o) => o.id === requestId));
    assert.deepEqual({ ...home.settings.zalo }, { phone: "0961499943", display: "0961 499 943", url: "https://zalo.me/0961499943", minutes: 15, enabled: true });
    assert.equal(home.settings.chatEnabled, true);
  });

  it("opens a chat with a topic, the customer's order and a photo", async () => {
    const photo = await read<{ id: string; url: string }>(await (await routes.upload()).POST(call(customerToken, "POST", "/api/support-chat/attachments", { base64: JPEG, width: 1, height: 1 })));
    assert.match(photo.url, /^\/api\/support-chat\/attachments\//);
    const { POST } = await routes.home();
    const foreign = await POST(call(otherToken, "POST", "/api/support-chat", { topic: "order", requestId, message: "Đơn của người khác" }));
    assert.equal(foreign.status, 404, "an order of someone else cannot be attached");
    const response = await POST(call(customerToken, "POST", "/api/support-chat", { topic: "order", requestId, message: "Xe chưa tới", attachmentIds: [photo.id], clientMessageId: `first-${runId}` }));
    assert.equal(response.status, 201);
    const created = await read<{ id: string; thread: { id: string; subject: string } }>(response);
    threadId = created.thread.id;
    assert.equal(created.thread.subject, `Đơn hàng · ZX-SC${runId}`);

    const view = await customerView();
    assert.equal(view.thread.topic, "order");
    assert.equal(view.thread.request?.requestCode, `ZX-SC${runId}`);
    assert.ok(view.thread.awaitingReplySince, "the customer is waiting");
    assert.equal(new Date(view.thread.zaloFallbackDueAt!).getTime() - new Date(view.thread.awaitingReplySince!).getTime(), 15 * MINUTE);
    assert.equal(view.messages[0].status, "sent");
    assert.equal(view.messages[0].attachments.length, 1);

    const photoResponse = await (await routes.photo()).GET(call(customerToken, "GET", photo.url), params({ attachmentId: photo.id }));
    assert.equal(photoResponse.status, 200);
    assert.equal(photoResponse.headers.get("content-type"), "image/jpeg");
    assert.equal((await (await routes.photo()).GET(call(otherToken, "GET", photo.url), params({ attachmentId: photo.id }))).status, 404);
    assert.equal((await (await routes.thread()).GET(call(otherToken, "GET", `/api/support-chat/${threadId}`), params({ threadId }))).status, 404);
  });

  it("a resend with the same client id does not duplicate the message", async () => {
    const first = await read<Message>(await customerSays("Tài xế ở đâu?", { clientMessageId: `again-${runId}` }));
    const retry = await read<Message>(await customerSays("Tài xế ở đâu?", { clientMessageId: `again-${runId}` }));
    assert.equal(retry.id, first.id);
    assert.equal((await customerView()).messages.filter((m) => m.clientMessageId === `again-${runId}`).length, 1);
  });

  it("does not send the Zalo number before the wait is over", async () => {
    assert.equal(await sentHere(14), 0);
    assert.equal((await zaloMessages()).length, 0);
  });

  it("after 15 minutes without staff, posts the Zalo number once and pushes it", async () => {
    pushes.length = 0;
    // Several instances sweeping at the same moment (cron + polling) still post one message.
    const results = await Promise.all([sweep(15), sweep(15), sweep(16)]);
    assert.ok(results.some((r) => r.sent >= 1));
    const zalo = await zaloMessages();
    assert.equal(zalo.length, 1);
    assert.deepEqual(zalo[0].zalo && { phone: zalo[0].zalo.phone, url: zalo[0].zalo.url }, { phone: "0961499943", url: "https://zalo.me/0961499943" });
    assert.match(zalo[0].body, /0961 499 943/);
    assert.equal(zalo[0].senderRole, "system");

    const push = await waitForPush((p) => p.data.thread === threadId);
    assert.ok(push, "the customer got a push");
    assert.match(push.title, /Zalo/);
    assert.match(push.body, /0961 499 943/);
    assert.match(push.body, /상담원/, "written in the device language (Korean)");
    assert.equal(push.data.miniappId, "zhaoxi.support");
    assert.equal(push.data.url, `/messages/support:${threadId}`);
    assert.equal(typeof push.badge, "number");
  });

  it("running the sweep again, or the customer writing again in the same wait, sends nothing more", async () => {
    assert.equal((await sentHere(30)), 0);
    assert.equal((await customerSays("Vẫn chưa ai trả lời")).status, 201);
    assert.equal((await sentHere(60)), 0);
    assert.equal((await zaloMessages()).length, 1);
  });

  it("shows the waiting chat in the admin inbox, unread", async () => {
    const inbox = await read<{ threads: Array<{ id: string; unreadCount: number; customer: { name: string }; zaloFallbackSentAt: string | null }>; summary: { waiting: number }; settings: { zaloFallbackPhone: string } }>(
      await (await routes.inbox()).GET(call(adminToken, "GET", "/api/admin-support-chat?filter=waiting")),
    );
    const row = inbox.threads.find((t) => t.id === threadId);
    assert.ok(row);
    assert.equal(row.customer.name, "Khách chat");
    assert.equal(row.unreadCount, 3);
    assert.ok(row.zaloFallbackSentAt);
    assert.ok(inbox.summary.waiting >= 1);
    assert.equal((await (await routes.inbox()).GET(call(customerToken, "GET", "/api/admin-support-chat"))).status, 403);
  });

  it("staff opening the chat marks the customer's messages seen", async () => {
    await (await routes.deskThread()).GET(call(adminToken, "GET", `/api/admin-support-chat/${threadId}`), params({ threadId }));
    const view = await customerView();
    assert.ok(view.messages.filter((m) => m.senderRole === "customer").every((m) => m.status === "seen"));
  });

  it("a staff reply ends the wait, is pushed, and the next wait gets its own Zalo message", async () => {
    pushes.length = 0;
    assert.equal((await adminSays("Chào bạn, mình kiểm tra ngay")).status, 201);
    const view = await customerView();
    assert.equal(view.thread.awaitingReplySince, null);
    assert.equal(view.thread.assignedAgent?.id, adminId, "the first reply assigns the chat");
    const push = await waitForPush((p) => p.data.thread === threadId);
    assert.equal(push?.body, "Chào bạn, mình kiểm tra ngay");
    assert.equal((await sentHere(120)), 0, "nobody is waiting");

    assert.equal((await customerSays("Cảm ơn, nhưng xe vẫn chưa tới")).status, 201);
    assert.equal((await sentHere(10)), 0);
    assert.equal((await sentHere(15)), 1);
    assert.equal((await zaloMessages()).length, 2);
  });

  it("staff can reassign, close and reopen; a closed chat never gets the Zalo message", async () => {
    const { PATCH } = await routes.deskThread();
    const patch = (body: Json) => PATCH(call(adminToken, "PATCH", `/api/admin-support-chat/${threadId}`, body), params({ threadId }));
    assert.equal((await patch({ action: "assign", agentUserId: secondAdminId })).status, 200);
    assert.equal((await customerView()).thread.assignedAgent?.id, secondAdminId);
    assert.equal((await patch({ action: "assign", agentUserId: crypto.randomUUID() })).status, 422);

    assert.equal((await customerSays("Còn đó không?")).status, 201);
    assert.equal((await patch({ action: "close" })).status, 200);
    assert.equal((await customerView()).thread.status, "resolved");
    assert.equal((await sentHere(60)), 0, "closing ends the wait");

    assert.equal((await patch({ action: "reopen" })).status, 200);
    assert.equal((await customerView()).thread.status, "open");
    assert.equal((await sentHere(60)), 0, "reopening alone does not start a wait");
    assert.equal((await patch({ action: "nope" })).status, 422);
  });

  it("the customer writing on a closed chat reopens it and starts a new wait", async () => {
    const { PATCH } = await routes.deskThread();
    await PATCH(call(adminToken, "PATCH", `/api/admin-support-chat/${threadId}`, { action: "close" }), params({ threadId }));
    assert.equal((await customerSays("Cho mình hỏi thêm")).status, 201);
    const view = await customerView();
    assert.equal(view.thread.status, "open");
    assert.ok(view.thread.awaitingReplySince);
  });

  it("uses the Zalo number and wait saved on the admin page, and can be switched off", async () => {
    const { PATCH, GET } = await routes.settings();
    const save = (body: Json) => PATCH(call(adminToken, "PATCH", "/api/admin-support-chat/settings", body));
    assert.equal((await save({ zaloFallbackPhone: "12ab" })).status, 422);
    assert.equal((await save({ zaloFallbackPhone: "+84 912 345 678", zaloFallbackMinutes: 30 })).status, 200);
    const saved = await read<{ zaloFallbackPhone: string; zaloFallbackMinutes: number }>(await GET(call(adminToken, "GET", "/api/admin-support-chat/settings")));
    assert.equal(saved.zaloFallbackPhone, "0912345678");
    assert.equal(saved.zaloFallbackMinutes, 30);
    assert.equal((await save({ zaloFallbackPhone: "0912345678" })).status, 200, "a partial save keeps the other values");
    assert.equal((await read<{ zaloFallbackMinutes: number }>(await GET(call(adminToken, "GET", "/api/admin-support-chat/settings")))).zaloFallbackMinutes, 30);

    assert.equal((await sentHere(20)), 0, "30 minutes now");
    await save({ zaloFallbackEnabled: false });
    assert.equal((await sentHere(45)), 0, "switched off");
    await save({ zaloFallbackEnabled: true });
    assert.equal((await sentHere(45)), 1);
    const last = (await zaloMessages()).at(-1);
    assert.equal(last?.zalo?.url, "https://zalo.me/0912345678");
    assert.equal((await save({ zaloFallbackPhone: "0961 499 943", zaloFallbackMinutes: 15 })).status, 200);
  });

  it("the cron route needs the secret and runs the same sweep", async () => {
    const { GET } = await routes.cron();
    process.env.CRON_SECRET = "test-secret";
    assert.equal((await GET(new Request("http://localhost/api/support-chat/cron"))).status, 401);
    const ok = await GET(new Request("http://localhost/api/support-chat/cron", { headers: { authorization: "Bearer test-secret" } }));
    assert.equal(ok.status, 200);
    assert.equal(typeof ((await ok.json()) as { data: { sent: number } }).data.sent, "number");
  });
});
