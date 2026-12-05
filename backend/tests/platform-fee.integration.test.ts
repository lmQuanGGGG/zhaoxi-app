// Platform fee end to end: Admin approval starts a 2-month trial, the reminder and the suspension notice go
// out once each, an overdue store refuses orders, paying (or Admin extending) reopens it, older stores are exempt.
// Runs only against a throwaway local Postgres: TEST_DATABASE_URL=postgres://...@localhost:PORT/db
import assert from "node:assert/strict";
import { after as afterAll, before, describe, it } from "node:test";

const testUrl = process.env.TEST_DATABASE_URL || "";
const isLocal = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(testUrl);
if (isLocal) {
  process.env.DATABASE_URL = testUrl;
  delete process.env.POSTGRES_URL;
}

type Json = Record<string, unknown>;
type ExpoMessage = { to: string; title: string; body: string; data: { kind: string; screen: string; organizationId: string } };
const DAY = 24 * 3600 * 1000;

describe("platform fee: trial, reminder, suspension, payment", { skip: isLocal ? false : "set TEST_DATABASE_URL to a local Postgres" }, () => {
  const runId = crypto.randomUUID().slice(0, 8);
  const pushes: ExpoMessage[] = [];
  const realFetch = globalThis.fetch;
  let sql: import("postgres").Sql;
  let ownerToken = "";
  let partnerToken = "";
  let adminToken = "";
  let customerToken = "";
  let storeId = "";
  let legacyId = "";
  let serviceId = "";

  const call = (token: string, method: string, url: string, body?: Json) =>
    new Request(`http://localhost${url}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const fees = () => import("@/lib/services/platform-fee-service");
  const ends = async (id: string) => (await sql`select platform_trial_ends_at as "endsAt" from organizations where id = ${id}`)[0].endsAt as Date;
  async function order() {
    const { POST } = await import("@/app/api/service-requests/route");
    return POST(call(customerToken, "POST", "/api/service-requests", {
      moduleCode: "visa", serviceId, customerName: "Khách test", customerPhone: "+84900000001", title: "Gia hạn visa",
      addressText: "Hải Châu", details: { scheduledDate: "2027-03-01", quantity: 1, totalAmount: 1_000_000 },
    }));
  }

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
    await sql`insert into modules (code, route) values ('visa', '/visa') on conflict (code) do nothing`;
    const digits = runId.replace(/\D/g, "").padEnd(7, "5").slice(0, 7);
    const [owner] = await sql`insert into users (nickname, phone) values ('Chủ visa', ${"+8481" + digits}) returning id`;
    const [admin] = await sql`insert into users (nickname, phone) values ('Admin phí', ${"+8482" + digits}) returning id`;
    const [customer] = await sql`insert into users (nickname, phone) values ('Khách phí', ${"+8483" + digits}) returning id`;
    await sql`insert into user_roles (user_id, role, is_active) values (${admin.id}, 'admin', true)`;
    ownerToken = (await sessionService.issue({ userId: owner.id, role: "customer" })).accessToken;
    adminToken = (await sessionService.issue({ userId: admin.id, role: "admin" })).accessToken;
    customerToken = (await sessionService.issue({ userId: customer.id, role: "customer" })).accessToken;
    // A store that existed before the platform fee: no trial dates.
    const [legacy] = await sql`insert into organizations (code, type, name, status) values (${"ZX-OLD-" + runId}, 'visa', 'Gian hàng cũ', 'active') returning id`;
    legacyId = legacy.id;

    // Sign-up → Admin approval.
    const { POST: submit } = await import("@/app/api/onboarding/submit/route");
    const sent = await submit(call(ownerToken, "POST", "/api/onboarding/submit", { role: "partner", businessName: `Visa Hỷ ${runId}`, businessType: "visa", displayName: "Chủ", phone: "0905123456", city: "Đà Nẵng", addressText: "Hải Châu" }));
    const applicationId = ((await sent.json()) as { data: { id: string } }).data.id;
    const { PATCH: review } = await import("@/app/api/onboarding/admin/[id]/route");
    const reviewed = await review(call(adminToken, "PATCH", `/api/onboarding/admin/${applicationId}`, { status: "approved" }), { params: Promise.resolve({ id: applicationId }) });
    assert.equal(reviewed.status, 200);
    storeId = (await sql`select id from organizations where metadata->>'onboardingApplicationId' = ${applicationId}`)[0].id;
    await sql`insert into partner_mobile_push_devices (user_id, organization_id, expo_push_token, platform, language) values (${owner.id}, ${storeId}, ${`ExponentPushToken[fee-${runId}]`}, 'ios', 'en')`;
    const [service] = await sql`insert into services (module_id, organization_id, code, price_from, metadata) select id, ${storeId}, ${`visa-${runId}`}, 1000000, '{}'::jsonb from modules where code = 'visa' returning id`;
    serviceId = service.id;
    partnerToken = (await sessionService.issue({ userId: owner.id, role: "partner", organizationId: storeId })).accessToken;
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    await sql?.end({ timeout: 5 });
  });

  it("approval starts a two-month free trial on the new store", async () => {
    const [row] = await sql`select platform_trial_started_at as "startedAt", platform_trial_ends_at as "endsAt" from organizations where id = ${storeId}`;
    assert.ok(row.startedAt && row.endsAt);
    const { addMonths } = await fees();
    assert.equal(new Date(row.endsAt).toISOString(), addMonths(new Date(row.startedAt), 2).toISOString());
    const { GET } = await import("@/app/api/partner-platform-fee/route");
    const state = ((await (await GET(call(partnerToken, "GET", `/api/partner-platform-fee?organizationId=${storeId}`))).json()) as { data: { status: string; acceptingOrders: boolean } }).data;
    assert.equal(state.status, "trial");
    assert.equal(state.acceptingOrders, true);
    assert.equal((await order()).status, 201);
  });

  it("another store's owner cannot read this store's fee", async () => {
    const { sessionService } = await import("@/lib/services/session-service");
    const [stranger] = await sql`insert into users (nickname) values ('Người lạ') returning id`;
    const [otherStore] = await sql`insert into organizations (code, type, name, status) values (${"ZX-X-" + runId}, 'food', 'Quán khác', 'active') returning id`;
    await sql`insert into organization_members (organization_id, user_id, role, is_active) values (${otherStore.id}, ${stranger.id}, 'owner', true)`;
    const token = (await sessionService.issue({ userId: stranger.id, role: "partner", organizationId: otherStore.id })).accessToken;
    const { GET } = await import("@/app/api/partner-platform-fee/route");
    assert.equal((await GET(call(token, "GET", `/api/partner-platform-fee?organizationId=${storeId}`))).status, 404);
  });

  it("the reminder goes out once, seven days before the end, in the device's language", async () => {
    const { platformFeeService } = await fees();
    const endsAt = await ends(storeId);
    // The sweep covers every store in the database; only this store's notices are counted.
    const mine = () => pushes.filter((p) => p.data.organizationId === storeId && p.data.kind.startsWith("platform_fee"));
    await platformFeeService.evaluate(new Date(endsAt.getTime() - 8 * DAY));
    assert.equal(mine().length, 0);
    await platformFeeService.evaluate(new Date(endsAt.getTime() - 6 * DAY));
    await Promise.all([1, 2, 3].map(() => platformFeeService.evaluate(new Date(endsAt.getTime() - 5 * DAY))));
    assert.equal(mine().length, 1);
    const [{ sentAt }] = await sql`select platform_fee_reminder_sent_at as "sentAt" from organizations where id = ${storeId}`;
    assert.ok(sentAt);
    const reminder = mine();
    assert.equal(reminder[0].data.kind, "platform_fee_reminder");
    assert.equal(reminder[0].data.screen, "platform-fee");
    assert.match(reminder[0].title, /free trial ends soon/);
    assert.match(reminder[0].body, /1\.000\.000 VND/);
  });

  it("once the trial ends unpaid the store stops taking orders, keeps its data and is told once", async () => {
    const { platformFeeService } = await fees();
    const endsAt = await ends(storeId);
    await sql`update organizations set platform_trial_ends_at = now() - interval '1 hour' where id = ${storeId}`;
    await platformFeeService.evaluate();
    await platformFeeService.evaluate();
    assert.equal(pushes.filter((p) => p.data.organizationId === storeId && p.data.kind === "platform_fee_overdue").length, 1);
    const refused = await order();
    assert.equal(refused.status, 409);
    assert.equal(((await refused.json()) as { error: { details?: { code?: string } } }).error.details?.code, "STORE_PLATFORM_FEE_OVERDUE");
    const [{ n }] = await sql`select count(*)::int as n from service_requests where assigned_organization_id = ${storeId}`;
    assert.equal(n, 1);
    assert.ok(endsAt);
  });

  it("paying before the PayOS link exists is answered with a clear code", async () => {
    const { POST } = await import("@/app/api/partner-platform-fee/checkout/route");
    const response = await POST(call(partnerToken, "POST", "/api/partner-platform-fee/checkout", { organizationId: storeId }));
    assert.equal(response.status, 503);
    assert.equal(((await response.json()) as { error: { code: string } }).error.code, "PLATFORM_FEE_PAYMENT_NOT_READY");
  });

  it("Admin extends an overdue trial and the store takes orders again, with a fresh reminder later", async () => {
    const { PATCH } = await import("@/app/api/admin-platform-fees/[organizationId]/route");
    const ctx = { params: Promise.resolve({ organizationId: storeId }) };
    assert.equal((await PATCH(call(partnerToken, "PATCH", `/api/admin-platform-fees/${storeId}`, { action: "extend", days: 14 }), ctx)).status, 403);
    const response = await PATCH(call(adminToken, "PATCH", `/api/admin-platform-fees/${storeId}`, { action: "extend", days: 14 }), ctx);
    assert.equal(response.status, 200);
    const state = ((await response.json()) as { data: { status: string; daysLeft: number } }).data;
    assert.equal(state.status, "trial");
    assert.equal(state.daysLeft, 13);
    assert.equal((await order()).status, 201);
    const [row] = await sql`select platform_fee_reminder_sent_at as r, platform_fee_overdue_notified_at as o from organizations where id = ${storeId}`;
    assert.equal(row.r, null);
    assert.equal(row.o, null);
    const { GET } = await import("@/app/api/admin-platform-fees/route");
    const list = ((await (await GET(call(adminToken, "GET", "/api/admin-platform-fees"))).json()) as { data: Array<{ id: string; fee: { status: string } }> }).data;
    assert.equal(list.find((s) => s.id === storeId)?.fee.status, "trial");
    assert.equal(list.some((s) => s.id === legacyId), false);
  });

  it("markPlatformFeePaid records the payment once and the store is paid for good", async () => {
    const { platformFeeService } = await fees();
    const first = await platformFeeService.markPlatformFeePaid(storeId, `payos:${runId}`);
    assert.equal(first.changed, true);
    assert.equal(first.state.status, "paid");
    const replay = await platformFeeService.markPlatformFeePaid(storeId, `payos:other-${runId}`);
    assert.equal(replay.changed, false);
    assert.equal(replay.state.paymentRef, `payos:${runId}`);
    await sql`update organizations set platform_trial_ends_at = now() - interval '30 days' where id = ${storeId}`;
    assert.equal((await platformFeeService.state(storeId)).acceptingOrders, true);
    assert.equal((await order()).status, 201);
    await assert.rejects(platformFeeService.markPlatformFeePaid(storeId, "  "), /PLATFORM_FEE_PAYMENT_REF_REQUIRED/);
  });

  it("stores that existed before the platform fee are exempt and never reminded", async () => {
    const { platformFeeService } = await fees();
    assert.equal((await platformFeeService.state(legacyId)).status, "exempt");
    await platformFeeService.evaluate(new Date(Date.now() + 400 * DAY));
    assert.equal(pushes.some((p) => p.data.organizationId === legacyId), false);
    await assert.rejects(platformFeeService.extendTrial(legacyId, 10), /PLATFORM_FEE_EXEMPT/);
  });
});
