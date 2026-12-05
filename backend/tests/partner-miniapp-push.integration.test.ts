// Store alerts reaching the ZhaoXi host app (mini app `zhaoxi.partner`) next to the standalone Partner app:
// registration with the host token, payload marker, one alert per device, removed members and host sign-out.
// Runs only against a throwaway local Postgres: TEST_DATABASE_URL=postgres://...@localhost:PORT/db
import assert from "node:assert/strict";
import { after as afterAll, before, beforeEach, describe, it } from "node:test";

const testUrl = process.env.TEST_DATABASE_URL || "";
const isLocal = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(testUrl);
if (isLocal) {
  process.env.DATABASE_URL = testUrl;
  delete process.env.POSTGRES_URL;
}

type ExpoMessage = { to: string; title: string; channelId: string; data: Record<string, unknown> };

describe("partner push to the ZhaoXi host app", { skip: isLocal ? false : "set TEST_DATABASE_URL to a local Postgres" }, () => {
  const sent: ExpoMessage[] = [];
  const realFetch = globalThis.fetch;
  const runId = crypto.randomUUID().slice(0, 8);
  const hostToken = `ExponentPushToken[host${runId}]`;
  const partnerAppToken = `ExponentPushToken[partner${runId}]`;
  const staffToken = `ExponentPushToken[staff${runId}]`;
  const idfv = `IDFV-${runId}`;
  let sql: import("postgres").Sql;
  let orgId = "";
  let ownerId = "";
  let ownerCustomerSession = "";
  let ownerPartnerSession = "";
  let staffPartnerSession = "";
  let strangerSession = "";

  const call = (token: string, method: string, body: Record<string, unknown>) =>
    new Request("http://localhost/api/partner-push/mobile", { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) });
  const tokensFor = (orderId: string) => sent.filter((m) => m.data.orderId === orderId).map((m) => m.to).sort();
  const devices = () => sql`select expo_push_token, user_id, device_id from partner_mobile_push_devices where organization_id = ${orgId} order by expo_push_token`;

  before(async () => {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).startsWith("https://exp.host/")) {
        const messages = JSON.parse(String(init?.body)) as ExpoMessage[];
        sent.push(...messages);
        return new Response(JSON.stringify({ data: messages.map(() => ({ status: "ok" })) }), { status: 200 });
      }
      return realFetch(input, init);
    }) as typeof fetch;
    const postgres = (await import("postgres")).default;
    sql = postgres(testUrl, { max: 1, onnotice: () => undefined });
    const { sessionService } = await import("@/lib/services/session-service");
    await sql`insert into languages (code, name, native_name) values ('zh-CN','Chinese','中文'), ('vi-VN','Vietnamese','Tiếng Việt') on conflict do nothing`;
    const phone = (prefix: string) => prefix + runId.replace(/\D/g, "").padEnd(7, "3").slice(0, 7);
    const [owner] = await sql`insert into users (nickname, phone) values ('Chủ gian hàng', ${phone("+8492")}) returning id`;
    const [staff] = await sql`insert into users (nickname, phone) values ('Nhân viên', ${phone("+8493")}) returning id`;
    const [stranger] = await sql`insert into users (nickname, phone) values ('Người lạ', ${phone("+8494")}) returning id`;
    const [org] = await sql`insert into organizations (code, type, name, status) values (${"ZX-PUSH-" + runId}, 'restaurant', 'Gian hàng push', 'active') returning id`;
    orgId = org.id;
    ownerId = owner.id;
    await sql`insert into organization_members (organization_id, user_id, role, is_active) values (${orgId}, ${owner.id}, 'owner', true), (${orgId}, ${staff.id}, 'staff', true)`;
    ownerCustomerSession = (await sessionService.issue({ userId: owner.id, role: "customer" })).accessToken;
    ownerPartnerSession = (await sessionService.issue({ userId: owner.id, role: "partner", organizationId: orgId })).accessToken;
    staffPartnerSession = (await sessionService.issue({ userId: staff.id, role: "partner", organizationId: orgId })).accessToken;
    strangerSession = (await sessionService.issue({ userId: stranger.id, role: "customer" })).accessToken;
  });

  beforeEach(() => {
    sent.length = 0;
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    await sql?.end();
  });

  it("the mini app registers the host token with the partner session (existing API) and the staff phone registers too", async () => {
    const { POST } = await import("@/app/api/partner-push/mobile/route");
    // Standalone Partner app on the owner's iPhone, earlier.
    assert.equal((await POST(call(ownerPartnerSession, "POST", { organizationId: orgId, expoPushToken: partnerAppToken, platform: "ios", deviceId: idfv }))).status, 200);
    await sql`update partner_mobile_push_devices set updated_at = now() - interval '1 hour' where expo_push_token = ${partnerAppToken}`;
    // Mini app inside ZhaoXi on the same iPhone: host token, same identifierForVendor.
    assert.equal((await POST(call(ownerPartnerSession, "POST", { organizationId: orgId, expoPushToken: hostToken, platform: "ios", deviceId: idfv }))).status, 200);
    // Registering again (mini app reopened) never duplicates the device.
    assert.equal((await POST(call(ownerPartnerSession, "POST", { organizationId: orgId, expoPushToken: hostToken, platform: "ios", deviceId: idfv }))).status, 200);
    assert.equal((await POST(call(staffPartnerSession, "POST", { organizationId: orgId, expoPushToken: staffToken, platform: "android", deviceId: `android-${runId}` }))).status, 200);
    // A signed-in user who is not a member of any store cannot register store alerts.
    assert.equal((await POST(call(strangerSession, "POST", { expoPushToken: `ExponentPushToken[x${runId}]`, platform: "ios" }))).status, 403);
    assert.equal((await devices()).length, 3);
  });

  it("the ZhaoXi host registers its own token with the member's customer session, before the mini app is ever opened", async () => {
    const { POST } = await import("@/app/api/partner-push/mobile/route");
    const { partnerWebPushService } = await import("@/lib/services/partner-web-push-service");
    // Owner's second phone: only ZhaoXi installed, signed in, mini app never opened there.
    const secondPhone = `ExponentPushToken[second${runId}]`;
    assert.equal((await POST(call(ownerCustomerSession, "POST", { expoPushToken: secondPhone, platform: "android", deviceId: `android2-${runId}` }))).status, 200);
    const orderId = crypto.randomUUID();
    await partnerWebPushService.sendNewOrder(orgId, { id: orderId, requestCode: "ZX-H1", customerName: "Khách", moduleCode: "food" });
    assert.deepEqual(tokensFor(orderId), [hostToken, secondPhone, staffToken].sort());
    // The host launching again on the first iPhone refreshes the row the mini app made and keeps its store.
    const [other] = await sql`insert into organizations (code, type, name, status) values (${"ZX-PUSH0-" + runId}, 'restaurant', 'Gian hàng khác', 'active') returning id`;
    await sql`insert into organization_members (organization_id, user_id, role, is_active) values (${other.id}, ${ownerId}, 'owner', true)`;
    assert.equal((await POST(call(ownerCustomerSession, "POST", { expoPushToken: hostToken, platform: "ios", deviceId: idfv }))).status, 200);
    const [row] = await sql`select organization_id, device_id from partner_mobile_push_devices where expo_push_token = ${hostToken}`;
    assert.equal(row.organization_id, orgId);
    assert.equal(row.device_id, idfv);
    await sql`delete from organization_members where organization_id = ${other.id}`;
    // Malformed token and anonymous calls are refused.
    assert.equal((await POST(call(ownerCustomerSession, "POST", { expoPushToken: "nope", platform: "ios" }))).status, 422);
    assert.equal((await POST(new Request("http://localhost/api/partner-push/mobile", { method: "POST", body: JSON.stringify({ expoPushToken: secondPhone, platform: "android" }) }))).status, 401);
    // Leaves the following cases as they were: only the three original devices.
    await sql`delete from partner_mobile_push_devices where expo_push_token = ${secondPhone}`;
  });

  it("new order: one alert per device (the app opened last), tagged with the mini app id, old fields kept", async () => {
    const { partnerWebPushService } = await import("@/lib/services/partner-web-push-service");
    const orderId = crypto.randomUUID();
    await partnerWebPushService.sendNewOrder(orgId, { id: orderId, requestCode: "ZX-1", customerName: "Khách", moduleCode: "food" });
    assert.deepEqual(tokensFor(orderId), [hostToken, staffToken].sort());
    const toHost = sent.find((m) => m.to === hostToken)!;
    assert.equal(toHost.channelId, "new-orders");
    assert.equal(toHost.title, "🔔 Gian hàng push · Có đơn hàng mới");
    assert.deepEqual(toHost.data, { orderId, kind: "new_order", moduleCode: "food", screen: "orders", miniappId: "zhaoxi.partner", organizationId: orgId, organizationName: "Gian hàng push" });
  });

  it("chat message: same targets, `screen: messages` + mini app id", async () => {
    const { partnerOrderMessagePushService } = await import("@/lib/services/partner-order-message-push-service");
    const orderId = crypto.randomUUID();
    await partnerOrderMessagePushService.send(orgId, { requestId: orderId, title: "Tin nhắn", body: "Xin chào" });
    assert.deepEqual(tokensFor(orderId), [hostToken, staffToken].sort());
    const toHost = sent.find((m) => m.to === hostToken)!;
    assert.equal(toHost.title, "Gian hàng push · Tin nhắn");
    assert.deepEqual(toHost.data, { orderId, kind: "order_message", screen: "messages", miniappId: "zhaoxi.partner", organizationId: orgId, organizationName: "Gian hàng push" });
  });

  it("an owner of several stores gets every store's orders, whichever store the device registered under", async () => {
    // Second store owned by the same owner only: its alerts reach the owner's devices (registered under the
    // first store) and not the staff, who is not a member there.
    const [second] = await sql`insert into organizations (code, type, name, status) values (${"ZX-PUSH2-" + runId}, 'car-rental', 'ZhaoXi Car Đà Nẵng', 'active') returning id`;
    await sql`insert into organization_members (organization_id, user_id, role, is_active) values (${second.id}, ${ownerId}, 'owner', true)`;
    const { partnerWebPushService } = await import("@/lib/services/partner-web-push-service");
    const orderId = crypto.randomUUID();
    await partnerWebPushService.sendNewOrder(second.id, { id: orderId, requestCode: "ZX-CAR-1", customerName: "Khách", moduleCode: "car-rental" });
    assert.deepEqual(tokensFor(orderId), [hostToken], "one alert for the owner's iPhone, none for the staff");
    const message = sent.find((m) => m.data.orderId === orderId)!;
    assert.equal(message.title, "🔔 ZhaoXi Car Đà Nẵng · Có đơn dịch vụ mới");
    assert.equal(message.data.organizationId, second.id);
    assert.equal(message.data.organizationName, "ZhaoXi Car Đà Nẵng");
    // Registration never moves the device: still one row, under the store it was registered with.
    assert.equal((await sql`select count(*)::int as n from partner_mobile_push_devices where expo_push_token = ${hostToken}`)[0].n, 1);
  });

  it("alerts are written in the language each device registered with; a registration without one keeps it", async () => {
    const { POST } = await import("@/app/api/partner-push/mobile/route");
    const { partnerWebPushService } = await import("@/lib/services/partner-web-push-service");
    const languageOf = async (token: string) => (await sql`select language from partner_mobile_push_devices where expo_push_token = ${token}`)[0].language;
    // Registered before the app sent a language: Vietnamese (the earlier cases already got Vietnamese titles).
    assert.equal(await languageOf(hostToken), "vi");
    assert.equal(await languageOf(staffToken), "vi");
    // Owner reads Korean in the mini app; the staff phone runs a language the backend has no wording for.
    assert.equal((await POST(call(ownerPartnerSession, "POST", { organizationId: orgId, expoPushToken: hostToken, platform: "ios", deviceId: idfv, language: "ko" }))).status, 200);
    assert.equal((await POST(call(staffPartnerSession, "POST", { organizationId: orgId, expoPushToken: staffToken, platform: "android", deviceId: `android-${runId}`, language: "ja" }))).status, 200);
    assert.equal(await languageOf(hostToken), "ko");
    assert.equal(await languageOf(staffToken), "en");
    assert.equal(await languageOf(partnerAppToken), "vi", "a device that did not register again is untouched");

    const orderId = crypto.randomUUID();
    await partnerWebPushService.sendNewOrder(orgId, { id: orderId, requestCode: "ZX-L1", customerName: "Khách", moduleCode: "food" });
    assert.deepEqual(tokensFor(orderId), [hostToken, staffToken].sort());
    const newOrder = (token: string) => sent.find((m) => m.data.orderId === orderId && m.to === token)!;
    assert.equal(newOrder(hostToken).title, "🔔 Gian hàng push · 새 주문이 들어왔어요");
    assert.equal(newOrder(staffToken).title, "🔔 Gian hàng push · New order");
    // Same payload whatever the language.
    const data = { orderId, kind: "new_order", moduleCode: "food", screen: "orders", miniappId: "zhaoxi.partner", organizationId: orgId, organizationName: "Gian hàng push" };
    assert.deepEqual(newOrder(hostToken).data, data);
    assert.deepEqual(newOrder(staffToken).data, data);

    const paymentId = crypto.randomUUID();
    await partnerWebPushService.sendPaymentReported(orgId, { id: paymentId, requestCode: "ZX-L2", customerName: "Khách", amount: "100000", currency: "VND" });
    const payment = (token: string) => sent.find((m) => m.data.orderId === paymentId && m.to === token)!;
    assert.equal(payment(hostToken).title, "💳 Gian hàng push · 고객이 계좌이체 완료를 알렸어요");
    assert.equal(payment(staffToken).title, "💳 Gian hàng push · Customer reported a bank transfer");

    // The ZhaoXi host refreshes its token at launch without a language: the mini app's Korean stays.
    assert.equal((await POST(call(ownerCustomerSession, "POST", { expoPushToken: hostToken, platform: "ios", deviceId: idfv }))).status, 200);
    assert.equal(await languageOf(hostToken), "ko");
    // The staff switches the app to Chinese: the effect registers again, the next alert follows.
    assert.equal((await POST(call(staffPartnerSession, "POST", { organizationId: orgId, expoPushToken: staffToken, platform: "android", deviceId: `android-${runId}`, language: "zh" }))).status, 200);
    const nextId = crypto.randomUUID();
    await partnerWebPushService.sendNewOrder(orgId, { id: nextId, requestCode: "ZX-L3", customerName: "Khách", moduleCode: "travel" });
    const next = (token: string) => sent.find((m) => m.data.orderId === nextId && m.to === token)!;
    assert.equal(next(staffToken).title, "🧭 Gian hàng push · 有新的旅游预订");
    assert.equal(next(hostToken).title, "🧭 Gian hàng push · 새 투어 예약 요청이 들어왔어요");
  });

  it("Android channel: the host that ships the loud sound says so, the mini app registering the same token keeps it", async () => {
    const { POST } = await import("@/app/api/partner-push/mobile/route");
    const { partnerWebPushService } = await import("@/lib/services/partner-web-push-service");
    const channelOf = async (token: string) => (await sql`select order_channel from partner_mobile_push_devices where expo_push_token = ${token}`)[0].order_channel;
    // Every device registered so far (no field): the channel all app versions have.
    assert.equal(await channelOf(hostToken), "new-orders");
    assert.equal(await channelOf(staffToken), "new-orders");
    // New ZhaoXi host at launch (customer session) on the owner's phone.
    assert.equal((await POST(call(ownerCustomerSession, "POST", { expoPushToken: hostToken, platform: "ios", deviceId: idfv, orderChannel: "new-orders-loud" }))).status, 200);
    assert.equal(await channelOf(hostToken), "new-orders-loud");
    // The Partner mini app then registers the same token without the field, or with a channel nobody creates.
    assert.equal((await POST(call(ownerPartnerSession, "POST", { organizationId: orgId, expoPushToken: hostToken, platform: "ios", deviceId: idfv, language: "ko" }))).status, 200);
    assert.equal((await POST(call(ownerPartnerSession, "POST", { organizationId: orgId, expoPushToken: hostToken, platform: "ios", deviceId: idfv, orderChannel: "bogus" }))).status, 200);
    assert.equal(await channelOf(hostToken), "new-orders-loud");

    const orderId = crypto.randomUUID();
    await partnerWebPushService.sendNewOrder(orgId, { id: orderId, requestCode: "ZX-C1", customerName: "Khách", moduleCode: "food" });
    const paymentId = crypto.randomUUID();
    await partnerWebPushService.sendPaymentReported(orgId, { id: paymentId, requestCode: "ZX-C2", customerName: "Khách", amount: "100000", currency: "VND" });
    for (const id of [orderId, paymentId]) {
      const to = (token: string) => sent.find((m) => m.data.orderId === id && m.to === token)!;
      assert.equal(to(hostToken).channelId, "new-orders-loud");
      assert.equal(to(staffToken).channelId, "new-orders", "an older app keeps the channel it has");
      assert.equal((to(hostToken) as unknown as { sound: string }).sound, "order_alert.wav");
    }
  });

  it("owner reopens the standalone Partner app: that app gets the alert instead of ZhaoXi", async () => {
    const { POST } = await import("@/app/api/partner-push/mobile/route");
    await POST(call(ownerPartnerSession, "POST", { organizationId: orgId, expoPushToken: partnerAppToken, platform: "ios", deviceId: idfv }));
    const { partnerWebPushService } = await import("@/lib/services/partner-web-push-service");
    const orderId = crypto.randomUUID();
    await partnerWebPushService.sendPaymentReported(orgId, { id: orderId, requestCode: "ZX-2", customerName: "Khách", amount: "100000", currency: "VND" });
    assert.deepEqual(tokensFor(orderId), [partnerAppToken, staffToken].sort());
  });

  it("a member removed from the store stops receiving alerts even though the phone never unregistered", async () => {
    await sql`update organization_members set is_active = false where organization_id = ${orgId} and user_id <> ${ownerId}`;
    const { partnerWebPushService } = await import("@/lib/services/partner-web-push-service");
    const orderId = crypto.randomUUID();
    await partnerWebPushService.sendNewOrder(orgId, { id: orderId, requestCode: "ZX-3", customerName: "Khách" });
    assert.deepEqual(tokensFor(orderId), [partnerAppToken]);
  });

  it("host sign-out releases its own token with the customer session; partner sessions still only remove their own rows", async () => {
    const { DELETE } = await import("@/app/api/partner-push/mobile/route");
    // Staff's partner session cannot remove the owner's registration.
    assert.equal((await DELETE(call(staffPartnerSession, "DELETE", { expoPushToken: hostToken }))).status, 200);
    assert.ok((await devices()).some((d) => d.expo_push_token === hostToken));
    // Malformed token from a host session: rejected, nothing removed.
    assert.equal((await DELETE(call(ownerCustomerSession, "DELETE", { expoPushToken: "nope" }))).status, 422);
    // The host (customer session) releases the device token it handed to the mini app.
    assert.equal((await DELETE(call(ownerCustomerSession, "DELETE", { expoPushToken: hostToken }))).status, 200);
    assert.ok(!(await devices()).some((d) => d.expo_push_token === hostToken));
    // Anonymous calls are refused.
    const anonymous = new Request("http://localhost/api/partner-push/mobile", { method: "DELETE", body: JSON.stringify({ expoPushToken: partnerAppToken }) });
    assert.equal((await DELETE(anonymous)).status, 401);
    // Releasing a token that is no longer there is a no-op (retry after offline sign-out).
    assert.equal((await DELETE(call(strangerSession, "DELETE", { expoPushToken: hostToken }))).status, 200);
    assert.ok((await devices()).some((d) => d.expo_push_token === partnerAppToken), "the standalone app keeps its own registration");
  });
});
