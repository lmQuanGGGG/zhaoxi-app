// "Tham gia nhóm hỗ trợ" end to end: staff save Zalo/Telegram group links in web admin (validated, audited),
// customers get the enabled ones in GET /api/support-chat and the public support config, the older support
// settings panel cannot drop them, and the Zalo fallback message carries them.
// Runs only against a throwaway local Postgres with migrations 0020 and 0022 applied:
// TEST_DATABASE_URL=postgres://...@localhost:PORT/db
import assert from "node:assert/strict";
import { after as afterAll, before, describe, it } from "node:test";

const testUrl = process.env.TEST_DATABASE_URL || "";
const isLocal = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(testUrl);
if (isLocal) {
  process.env.DATABASE_URL = testUrl;
  delete process.env.POSTGRES_URL;
}

type Json = Record<string, unknown>;
type Link = { id: string; kind: string; label: string; url: string; order: number; enabled?: boolean };
type Envelope<T> = { ok: boolean; data: T; error?: { code: string; details?: { index?: number } } };
const MINUTE = 60_000;

describe("ZhaoXi support group links", { skip: isLocal ? false : "set TEST_DATABASE_URL to a local Postgres" }, () => {
  const realFetch = globalThis.fetch;
  const runId = crypto.randomUUID().slice(0, 8);
  let sql: import("postgres").Sql;
  let customerToken = "";
  let adminToken = "";
  let adminId = "";

  const call = (token: string | null, method: string, url: string, body?: Json) =>
    new Request(`http://localhost${url}`, {
      method,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
  const read = async <T>(response: Response) => (await response.json()) as Envelope<T>;
  const routes = {
    home: () => import("@/app/api/support-chat/route"),
    thread: () => import("@/app/api/support-chat/[threadId]/route"),
    settings: () => import("@/app/api/admin-support-chat/settings/route"),
    publicConfig: () => import("@/app/api/customer-support-config/route"),
  };
  const saveSettings = async (body: Json) => (await routes.settings()).PATCH(call(adminToken, "PATCH", "/api/admin-support-chat/settings", body));
  const customerHome = async () => (await read<{ settings: { chatEnabled: boolean; groupLinks: Link[] } }>(await (await routes.home()).GET(call(customerToken, "GET", "/api/support-chat")))).data;

  const links = [
    { kind: "telegram", label: "Nhóm Telegram ZhaoXi", url: "https://t.me/+ZhaoXiSupport1", enabled: true, order: 2 },
    { kind: "zalo", label: "Nhóm Zalo ZhaoXi", url: "https://zalo.me/g/zhaoxi123", enabled: true, order: 1 },
    { kind: "other", label: "Nhóm cũ", url: "https://example.com/old-group", enabled: false, order: 3 },
  ];

  before(async () => {
    // Pushes to Expo are not part of this test.
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).startsWith("https://exp.host/") ? new Response(JSON.stringify({ data: [] }), { status: 200 }) : realFetch(input, init)) as typeof fetch;
    const postgres = (await import("postgres")).default;
    sql = postgres(testUrl, { max: 1, onnotice: () => undefined });
    const { sessionService } = await import("@/lib/services/session-service");
    await sql`insert into languages (code, name, native_name) values ('vi-VN','Vietnamese','Tiếng Việt') on conflict do nothing`;
    await sql`delete from customer_support_settings where scope = 'default'`;
    // The sweep below must only find this run's chat.
    await sql`update customer_support_threads set status = 'resolved', awaiting_reply_since = null`;
    const digits = runId.replace(/\D/g, "").padEnd(7, "6").slice(0, 7);
    const [customer] = await sql`insert into users (nickname, phone, preferred_locale) values ('Khách nhóm', ${"+8485" + digits}, 'vi-VN') returning id`;
    const [admin] = await sql`insert into users (nickname, phone) values ('Admin nhóm', ${"+8486" + digits}) returning id`;
    adminId = admin.id;
    await sql`insert into user_roles (user_id, role, is_active) values (${admin.id}, 'admin', true)`;
    customerToken = (await sessionService.issue({ userId: customer.id, role: "customer" })).accessToken;
    adminToken = (await sessionService.issue({ userId: admin.id, role: "admin" })).accessToken;
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    await sql?.end();
  });

  it("has no group links by default", async () => {
    assert.deepEqual((await customerHome()).settings.groupLinks, []);
  });

  it("rejects bad links with the code and the link to fix, saving nothing", async () => {
    const cases: Array<[Json[], string, number | undefined]> = [
      [[links[1], { kind: "zalo", url: "https://zalo.me/0961499943" }], "GROUP_LINK_ZALO_URL_INVALID", 1],
      [[{ kind: "telegram", url: "http://t.me/+ZhaoXiSupport1" }], "GROUP_LINK_TELEGRAM_URL_INVALID", 0],
      [[{ kind: "other", url: "javascript:alert(1)" }], "GROUP_LINK_URL_INVALID", 0],
      [[{ kind: "facebook", url: "https://facebook.com/groups/x" }], "GROUP_LINK_KIND_INVALID", 0],
    ];
    for (const [groupLinks, code, index] of cases) {
      const response = await saveSettings({ groupLinks, chatEnabled: false });
      assert.equal(response.status, 422, code);
      const body = await read(response);
      assert.equal(body.error?.code, code);
      assert.equal(body.error?.details?.index, index);
    }
    const home = await customerHome();
    assert.deepEqual(home.settings.groupLinks, []);
    assert.equal(home.settings.chatEnabled, true, "a rejected save changes nothing else either");
  });

  it("customers are not allowed to change the links", async () => {
    assert.equal((await (await routes.settings()).PATCH(call(customerToken, "PATCH", "/api/admin-support-chat/settings", { groupLinks: links }))).status, 403);
  });

  it("staff save links: admin sees all, in order; an audit entry records the change", async () => {
    const response = await saveSettings({ groupLinks: links });
    assert.equal(response.status, 200);
    const saved = (await read<{ groupLinks: Link[]; chatEnabled: boolean }>(response)).data;
    assert.deepEqual(saved.groupLinks.map((l) => [l.kind, l.order, l.enabled]), [["zalo", 0, true], ["telegram", 1, true], ["other", 2, false]]);
    assert.ok(saved.groupLinks.every((l) => l.id), "each link has an id");
    assert.equal(saved.chatEnabled, true, "fields not sent keep their value");

    const audit = await sql`select action, before_state, after_state, metadata from operations_audit_logs
      where area = 'support_chat_settings' and actor_user_id = ${adminId} order by created_at desc limit 1`;
    assert.equal(audit.length, 1);
    assert.equal(audit[0].action, "update_group_links");
    assert.deepEqual(audit[0].before_state, { groupLinks: [] });
    assert.equal((audit[0].after_state as { groupLinks: Link[] }).groupLinks.length, 3);
    assert.deepEqual(audit[0].metadata, { changed: ["groupLinks"] });

    // Saving the same thing again is not a change.
    const ids = saved.groupLinks;
    await saveSettings({ groupLinks: ids });
    const [{ count }] = await sql`select count(*)::int as count from operations_audit_logs where area = 'support_chat_settings' and actor_user_id = ${adminId}`;
    assert.equal(count, 1);
  });

  it("customers get the enabled links only, in order, in GET /api/support-chat", async () => {
    const home = await customerHome();
    assert.deepEqual(home.settings.groupLinks.map(({ kind, label, url, order }) => ({ kind, label, url, order })), [
      { kind: "zalo", label: "Nhóm Zalo ZhaoXi", url: "https://zalo.me/g/zhaoxi123", order: 0 },
      { kind: "telegram", label: "Nhóm Telegram ZhaoXi", url: "https://t.me/+ZhaoXiSupport1", order: 1 },
    ]);
    assert.ok(home.settings.groupLinks.every((l) => !("enabled" in l)));
  });

  it("the public support config (no sign-in) shows the enabled links only", async () => {
    const config = (await read<{ groupLinks: Link[] }>(await (await routes.publicConfig()).GET())).data;
    assert.deepEqual(config.groupLinks.map((l) => l.kind), ["zalo", "telegram"]);
  });

  it("the older support settings panel saving its form keeps the links", async () => {
    const { PATCH } = await routes.publicConfig();
    const config = (await read<Json>(await (await routes.publicConfig()).GET())).data;
    // That panel saves back what it read, which only holds the enabled links; it must not shrink the list.
    const response = await PATCH(call(adminToken, "PATCH", "/api/customer-support-config", { ...config, groupLinks: [], paidHumanFee: 60000 }));
    assert.equal(response.status, 200);
    const settings = (await read<{ groupLinks: Link[] }>(await (await routes.settings()).GET(call(adminToken, "GET", "/api/admin-support-chat/settings")))).data;
    assert.equal(settings.groupLinks.length, 3);
  });

  it("staff disable and reorder: customers follow; changing other settings alone is audited as an update", async () => {
    const current = (await read<{ groupLinks: Link[] }>(await (await routes.settings()).GET(call(adminToken, "GET", "/api/admin-support-chat/settings")))).data.groupLinks;
    const [zalo, telegram, other] = current;
    await saveSettings({ groupLinks: [{ ...telegram, order: 0 }, { ...zalo, enabled: false, order: 1 }, { ...other, enabled: true, order: 2 }] });
    assert.deepEqual((await customerHome()).settings.groupLinks.map((l) => [l.id, l.kind]), [[telegram.id, "telegram"], [other.id, "other"]]);

    await saveSettings({ zaloFallbackMinutes: 20 });
    const [last] = await sql`select action, metadata from operations_audit_logs where area = 'support_chat_settings' and actor_user_id = ${adminId} order by created_at desc limit 1`;
    assert.equal(last.action, "update");
    assert.deepEqual(last.metadata, { changed: ["zaloFallbackMinutes"] });
    assert.equal((await customerHome()).settings.groupLinks.length, 2, "links untouched");
  });

  it("the Zalo fallback message carries the enabled group links", async () => {
    const created = (await read<{ thread: { id: string } }>(await (await routes.home()).POST(call(customerToken, "POST", "/api/support-chat", { topic: "other", message: `Cần hỗ trợ ${runId}` })))).data;
    const threadId = created.thread.id;
    const { supportChatService } = await import("@/lib/services/support-chat-service");
    await supportChatService.sweepZaloFallback(new Date(Date.now() + 21 * MINUTE));
    const view = (await read<{ messages: Array<{ kind: string; zalo: { groupLinks: Link[] } | null }>; settings: { groupLinks: Link[] } }>(
      await (await routes.thread()).GET(call(customerToken, "GET", `/api/support-chat/${threadId}`), { params: Promise.resolve({ threadId }) }),
    )).data;
    const zalo = view.messages.filter((m) => m.kind === "zalo_fallback");
    assert.equal(zalo.length, 1);
    assert.deepEqual(zalo[0].zalo?.groupLinks.map((l) => l.kind), ["telegram", "other"]);
    assert.deepEqual(view.settings.groupLinks.map((l) => l.kind), ["telegram", "other"], "the thread view has the links too");
  });
});
