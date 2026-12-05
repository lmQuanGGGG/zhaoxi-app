// The customer app registers its devices in the language on screen, Korean included, and order
// alerts are written in that language. Devices of the four backend locales are unchanged.
// Runs only against a throwaway local Postgres: TEST_DATABASE_URL=postgres://...@localhost:PORT/db
import assert from "node:assert/strict";
import { after as afterAll, before, describe, it } from "node:test";

const testUrl = process.env.TEST_DATABASE_URL || "";
const isLocal = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(testUrl);
if (isLocal) {
  process.env.DATABASE_URL = testUrl;
  delete process.env.POSTGRES_URL;
}

type ExpoMessage = { to: string; title: string; body: string };

describe("customer app push in Korean", { skip: isLocal ? false : "set TEST_DATABASE_URL to a local Postgres" }, () => {
  const runId = crypto.randomUUID().slice(0, 8);
  const pushes: ExpoMessage[] = [];
  const realFetch = globalThis.fetch;
  let sql: import("postgres").Sql;
  let customerId = "";
  let customerToken = "";
  let orderId = "";
  const token = (name: string) => `ExponentPushToken[${runId}${name}]`;
  const register = async (name: string, locale: unknown) => {
    const { POST } = await import("@/app/api/customer-push/mobile/route");
    const response = await POST(new Request("http://localhost/api/customer-push/mobile", {
      method: "POST", headers: { authorization: `Bearer ${customerToken}`, "content-type": "application/json" },
      body: JSON.stringify({ expoPushToken: token(name), platform: "ios", deviceId: `${runId}-${name}`, locale }),
    }));
    assert.equal(response.status, 200);
    const [row] = await sql`select locale from customer_mobile_push_devices where expo_push_token = ${token(name)}`;
    return row.locale as string | null;
  };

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
    await sql`insert into languages (code, name, native_name) values ('zh-CN','Chinese','中文'), ('vi-VN','Vietnamese','Tiếng Việt'), ('en-US','English','English') on conflict do nothing`;
    await sql`insert into modules (code, route) values ('visa', '/visa') on conflict (code) do nothing`;
    const [customer] = await sql`insert into users (nickname, phone, preferred_locale) values ('Khách Hàn', ${"+8495" + runId.replace(/\D/g, "").padEnd(7, "5").slice(0, 7)}, 'en-US') returning id`;
    customerId = customer.id;
    const [order] = await sql`insert into service_requests (request_code, module_id, customer_id, locale, customer_name, customer_phone, title, status)
      select ${`ZX-PUSH-${runId}`.toUpperCase()}, id, ${customerId}, 'en-US', 'Khách Hàn', '+84900000008', 'Visa', 'accepted' from modules where code = 'visa' returning id`;
    orderId = order.id;
    customerToken = (await sessionService.issue({ userId: customerId, role: "customer" })).accessToken;
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    await sql?.end();
  });

  it("stores the language a device registers with", async () => {
    assert.equal(await register("ko", "ko-KR"), "ko-KR");
    assert.equal(await register("koshort", "ko"), "ko-KR");
    assert.equal(await register("vi", "vi-VN"), "vi-VN");
    assert.equal(await register("en", "en-US"), "en-US");
    assert.equal(await register("unknown", "fr-FR"), null);
    assert.equal(await register("none", undefined), null);
  });

  it("writes an order alert in the language of each device", async () => {
    const { customerMobilePushService } = await import("@/lib/services/customer-mobile-push-service");
    pushes.length = 0;
    const result = await customerMobilePushService.notifyRequestEvent({ requestId: orderId, toStatus: "accepted", note: "STATUS" });
    assert.equal(result.sent, 6);
    const title = (name: string) => pushes.find((message) => message.to === token(name))?.title;
    assert.equal(title("ko"), "파트너가 주문을 수락했습니다");
    assert.equal(title("koshort"), "파트너가 주문을 수락했습니다");
    assert.equal(title("vi"), "Đối tác đã nhận đơn");
    assert.equal(title("en"), "Partner accepted your order");
    // No language on the device: the account's preferred locale, as before.
    assert.equal(title("none"), "Partner accepted your order");

    pushes.length = 0;
    await customerMobilePushService.notifyRequestEvent({ requestId: orderId, toStatus: "in_progress", note: "FOOD_PREPARING" });
    assert.equal(pushes.find((message) => message.to === token("ko"))?.title, "👨‍🍳 음식을 준비하고 있습니다");
    assert.match(pushes.find((message) => message.to === token("ko"))?.body || "", /^식당에서 주문하신 음식을 만들고 있습니다 · ZX-PUSH-/);
  });

  it("sends a promotion without Korean copy to Korean devices in English", async () => {
    const { customerMobilePushService } = await import("@/lib/services/customer-mobile-push-service");
    pushes.length = 0;
    await customerMobilePushService.broadcastPromotion({ copy: { "vi-VN": { title: "Ưu đãi", body: "Giảm 10%" }, "en-US": { title: "Offer", body: "10% off" } }, userIds: [customerId] });
    assert.equal(pushes.find((message) => message.to === token("ko"))?.title, "Offer");
    assert.equal(pushes.find((message) => message.to === token("vi"))?.title, "Ưu đãi");
    pushes.length = 0;
    await customerMobilePushService.broadcastPromotion({ copy: { "vi-VN": { title: "Ưu đãi", body: "Giảm 10%" }, "ko-KR": { title: "혜택", body: "10% 할인" } }, userIds: [customerId] });
    assert.equal(pushes.find((message) => message.to === token("ko"))?.title, "혜택");
  });
});
