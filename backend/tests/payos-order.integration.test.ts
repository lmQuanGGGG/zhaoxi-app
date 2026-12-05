// End-to-end PayOS QR order flow against a throwaway local Postgres, with PayOS and Expo faked at
// the fetch boundary: order → QR → webhook (signature, replay, concurrency) → order/payment/push,
// plus expiry, customer cancel and a second purpose dispatched by the same webhook.
// Runs only with TEST_DATABASE_URL=postgres://...@localhost:PORT/db (schema from `drizzle-kit push`).
import assert from "node:assert/strict";
import { after as afterAll, before, describe, it } from "node:test";

const testUrl = process.env.TEST_DATABASE_URL || "";
const isLocal = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(testUrl);
if (isLocal) {
  process.env.DATABASE_URL = testUrl;
  delete process.env.POSTGRES_URL;
}
const CHECKSUM = "integration-checksum-key";
process.env.PAYOS_CLIENT_ID = "test-client";
process.env.PAYOS_API_KEY = "test-api-key";
process.env.PAYOS_CHECKSUM_KEY = CHECKSUM;
process.env.PAYOS_API_BASE_URL = "https://payos.test";

type Json = Record<string, unknown>;
type ExpoMessage = { to: string; title: string; body: string; data: Json };
type FakeLink = { orderCode: number; amount: number; amountPaid: number; status: string; description: string };

describe("PayOS QR orders", { skip: isLocal ? false : "set TEST_DATABASE_URL to a local Postgres" }, () => {
  const pushes: ExpoMessage[] = [];
  const payosLinks = new Map<number, FakeLink>();
  const payosCalls: string[] = [];
  const realFetch = globalThis.fetch;
  const runId = crypto.randomUUID().slice(0, 8);
  let sql: import("postgres").Sql;
  let customerToken = "";
  let partnerToken = "";
  let orgId = "";
  let serviceId = "";
  let sign: (data: Json, key: string) => string;

  const call = (token: string, method: string, url: string, body?: Json) =>
    new Request(`http://localhost${url}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const params = (id: string) => ({ params: Promise.resolve({ id }) });
  const ok = (data: Json) => new Response(JSON.stringify({ code: "00", desc: "success", data, signature: sign(data, CHECKSUM) }), { status: 200 });

  async function placeOrder(amount = 50_000) {
    const { POST } = await import("@/app/api/service-requests/route");
    const response = await POST(call(customerToken, "POST", "/api/service-requests", {
      moduleCode: "visa", serviceId, customerName: "Khách QR", customerPhone: "+84900000009", title: "Gia hạn visa", addressText: "Hải Châu",
      // A forged paymentStatus must be ignored.
      details: { quantity: 1, totalAmount: amount, paymentMethod: "payos_qr", paymentStatus: "paid" },
    }));
    assert.equal(response.status, 201);
    const body = await response.json() as { data: { id: string; details: Json }; payment: { id: string; status: string } };
    assert.equal(body.payment.status, "awaiting_payment");
    assert.equal(body.data.details.paymentStatus, "awaiting_payment");
    return { orderId: body.data.id, paymentId: body.payment.id };
  }

  async function openQr(paymentId: string) {
    const route = await import("@/app/api/payments/[id]/payos/route");
    const response = await route.POST(call(customerToken, "POST", `/api/payments/${paymentId}/payos`), params(paymentId));
    assert.equal(response.status, 200, await response.clone().text());
    return (await response.json()).data as { paymentStatus: string; checkout: { orderCode: number; qrDataUrl: string; checkoutUrl: string; status: string; amount: number } };
  }

  function webhookBody(orderCode: number, amount: number, reference: string) {
    const data = { orderCode, amount, description: "ZX", accountNumber: "12345678", reference, transactionDateTime: "2026-12-05 10:00:00", currency: "VND", paymentLinkId: `pl${orderCode}`, code: "00", desc: "success", counterAccountBankId: "", counterAccountBankName: "", counterAccountName: null, counterAccountNumber: "", virtualAccountName: null, virtualAccountNumber: "" };
    return { code: "00", desc: "success", success: true, data, signature: sign(data, CHECKSUM) };
  }

  async function deliver(body: unknown) {
    const { POST } = await import("@/app/api/payos/webhook/route");
    const response = await POST(new Request("http://localhost/api/payos/webhook", { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) }));
    return { status: response.status, body: await response.json() as Json };
  }

  async function settle() { await new Promise((resolve) => setTimeout(resolve, 60)); }

  before(async () => {
    ({ signPayosData: sign } = await import("@/lib/payments/payos/signature"));
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("https://exp.host/")) {
        const messages = JSON.parse(String(init?.body)) as ExpoMessage[];
        pushes.push(...messages);
        return new Response(JSON.stringify({ data: messages.map(() => ({ status: "ok" })) }), { status: 200 });
      }
      if (url.startsWith("https://payos.test/")) {
        const path = url.slice("https://payos.test".length);
        const headers = new Headers(init?.headers);
        assert.equal(headers.get("x-client-id"), "test-client");
        assert.equal(headers.get("x-api-key"), "test-api-key");
        payosCalls.push(`${init?.method} ${path}`);
        if (path === "/v2/payment-requests" && init?.method === "POST") {
          const body = JSON.parse(String(init.body)) as Json;
          const { signPayosPaymentRequest } = await import("@/lib/payments/payos/signature");
          assert.equal(body.signature, signPayosPaymentRequest(body as never, CHECKSUM));
          assert.ok(String(body.description).length <= 9);
          const link: FakeLink = { orderCode: Number(body.orderCode), amount: Number(body.amount), amountPaid: 0, status: "PENDING", description: String(body.description) };
          payosLinks.set(link.orderCode, link);
          return ok({ bin: "970422", accountNumber: "12345678", accountName: "ZHAOXI TEST", amount: link.amount, description: link.description, orderCode: link.orderCode, currency: "VND", paymentLinkId: `pl${link.orderCode}`, status: "PENDING", checkoutUrl: `https://pay.payos.test/web/pl${link.orderCode}`, qrCode: `00020101021238570010A000000727${link.orderCode}` });
        }
        const match = /^\/v2\/payment-requests\/(\d+)(\/cancel)?$/.exec(path);
        const link = match ? payosLinks.get(Number(match[1])) : undefined;
        if (!link) return new Response(JSON.stringify({ code: "101", desc: "Không tìm thấy" }), { status: 200 });
        if (match?.[2]) {
          if (link.status === "PAID") return new Response(JSON.stringify({ code: "20", desc: "Đã thanh toán" }), { status: 200 });
          link.status = "CANCELLED";
        }
        return ok({ id: `pl${link.orderCode}`, orderCode: link.orderCode, amount: link.amount, amountPaid: link.amountPaid, amountRemaining: link.amount - link.amountPaid, status: link.status, createdAt: new Date().toISOString(), transactions: [], canceledAt: null, cancellationReason: null });
      }
      return realFetch(input, init);
    }) as typeof fetch;

    const postgres = (await import("postgres")).default;
    sql = postgres(testUrl, { max: 1, onnotice: () => undefined });
    const { sessionService } = await import("@/lib/services/session-service");
    await sql`insert into languages (code, name, native_name) values ('zh-CN','Chinese','中文'), ('vi-VN','Vietnamese','Tiếng Việt') on conflict do nothing`;
    await sql`insert into modules (code, route) values ('visa', '/visa') on conflict (code) do nothing`;
    const digits = runId.replace(/\D/g, "").padEnd(7, "3").slice(0, 7);
    const [customer] = await sql`insert into users (nickname, phone) values ('Khách QR', ${"+8492" + digits}) returning id`;
    const [owner] = await sql`insert into users (nickname, phone) values ('Chủ QR', ${"+8493" + digits}) returning id`;
    const [org] = await sql`insert into organizations (code, type, name, status, address_text) values (${"ZX-PAYOS-" + runId}, 'visa-service', 'Gian hàng QR', 'active', 'Hải Châu') returning id`;
    orgId = org.id;
    await sql`insert into organization_members (organization_id, user_id, role, is_active) values (${orgId}, ${owner.id}, 'owner', true)`;
    await sql`insert into partner_mobile_push_devices (user_id, organization_id, expo_push_token, platform) values (${owner.id}, ${orgId}, ${`ExponentPushToken[p${runId}]`}, 'ios')`;
    await sql`insert into customer_mobile_push_devices (user_id, expo_push_token, platform, locale) values (${customer.id}, ${`ExponentPushToken[c${runId}]`}, 'ios', 'vi-VN')`;
    const [service] = await sql`insert into services (module_id, organization_id, code, price_from, metadata) select id, ${orgId}, ${"visa-qr-" + runId}, 50000, '{}'::jsonb from modules where code = 'visa' returning id`;
    serviceId = service.id;
    customerToken = (await sessionService.issue({ userId: customer.id, role: "customer" })).accessToken;
    partnerToken = (await sessionService.issue({ userId: owner.id, role: "partner", organizationId: orgId })).accessToken;
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    await sql?.end();
  });

  let first: { orderId: string; paymentId: string; orderCode: number };

  it("creates a QR order the store neither sees nor can accept before payment", async () => {
    const before = pushes.length;
    const { orderId, paymentId } = await placeOrder();
    await settle();
    assert.equal(pushes.slice(before).filter((p) => p.to.includes(`p${runId}`)).length, 0, "no store alert before payment");
    const { GET } = await import("@/app/api/service-requests/route");
    const queue = await (await GET(call(partnerToken, "GET", `/api/service-requests?scope=operations&organizationId=${orgId}`))).json() as { data: Array<{ id: string }> };
    assert.ok(Array.isArray(queue.data), JSON.stringify(queue));
    assert.equal(queue.data.some((row) => row.id === orderId), false);
    // The kitchen screen lists orders the store prepares for its own courier.
    await sql`update service_requests set details = details || '{"deliveryFulfillmentMode":"external_manual"}'::jsonb where id = ${orderId}`;
    const kitchen = await import("@/app/api/partner-kitchen/route");
    const cooking = await (await kitchen.GET(call(partnerToken, "GET", `/api/partner-kitchen?organizationId=${orgId}`))).json() as { data: { items: Array<{ requestId: string }> } };
    assert.ok(Array.isArray(cooking.data?.items), JSON.stringify(cooking));
    assert.equal(cooking.data.items.some((row) => row.requestId === orderId), false, "not on the kitchen screen before payment");
    const { PATCH } = await import("@/app/api/service-requests/[id]/status/route");
    const blocked = await PATCH(call(partnerToken, "PATCH", `/api/service-requests/${orderId}/status`, { status: "accepted" }), params(orderId));
    assert.equal(blocked.status, 409);
    assert.equal((await blocked.json()).error?.details?.code, "PAYOS_PAYMENT_REQUIRED");

    const qr = await openQr(paymentId);
    assert.equal(qr.checkout.status, "pending");
    assert.equal(qr.checkout.amount, 50_000);
    assert.match(qr.checkout.qrDataUrl, /^data:image\/png;base64,/);
    assert.match(qr.checkout.checkoutUrl, /^https:\/\/pay\.payos\.test\//);
    const again = await openQr(paymentId);
    assert.equal(again.checkout.orderCode, qr.checkout.orderCode, "the open QR is reused");
    assert.equal(payosCalls.filter((c) => c === "POST /v2/payment-requests").length, 1);
    first = { orderId, paymentId, orderCode: qr.checkout.orderCode };
  });

  it("rejects a webhook whose signature does not match, and changes nothing", async () => {
    const body = webhookBody(first.orderCode, 50_000, `FT${runId}A`);
    const forged = { ...body, data: { ...body.data, amount: 50_000_000 } };
    assert.equal((await deliver(forged)).status, 400);
    assert.equal((await deliver({ ...body, signature: "00".repeat(32) })).status, 400);
    assert.equal((await deliver("{not json")).status, 400);
    const [payment] = await sql`select status from payment_transactions where id = ${first.paymentId}`;
    assert.equal(payment.status, "awaiting_payment");
  });

  it("marks the payment and order paid once, however often PayOS delivers it", async () => {
    const before = pushes.length;
    payosLinks.get(first.orderCode)!.status = "PAID";
    const body = webhookBody(first.orderCode, 50_000, `FT${runId}A`);
    const firstDelivery = await deliver(body);
    assert.equal(firstDelivery.status, 200);
    assert.equal(firstDelivery.body.status, "processed");
    const replay = await deliver(body);
    assert.equal(replay.status, 200);
    assert.equal(replay.body.status, "duplicate");
    await settle();

    const [payment] = await sql`select status, provider_reference from payment_transactions where id = ${first.paymentId}`;
    assert.equal(payment.status, "paid");
    assert.equal(payment.provider_reference, String(first.orderCode));
    const [order] = await sql`select status, details from service_requests where id = ${first.orderId}`;
    assert.equal(order.details.paymentStatus, "paid");
    assert.equal(order.status, "assigned");
    assert.equal((await sql`select 1 from payment_events where payment_id = ${first.paymentId} and event_type = 'PAYMENT_PAID'`).length, 1);
    assert.equal((await sql`select 1 from service_request_status_history where request_id = ${first.orderId} and note = 'PAYMENT_PAYOS_PAID'`).length, 1);
    assert.equal((await sql`select 1 from payment_provider_events where provider = 'payos' and provider_event_id = ${`${first.orderCode}:FT${runId}A`}`).length, 1);

    const fresh = pushes.slice(before);
    const store = fresh.filter((p) => p.to.includes(`p${runId}`));
    assert.equal(store.length, 1, "one store alert");
    assert.equal(store[0].title, "💳 Gian hàng QR · Đơn mới đã thanh toán QR");
    const customer = fresh.filter((p) => p.to.includes(`c${runId}`));
    assert.equal(customer.length, 1, "one customer push");
    assert.equal(customer[0].title, "✅ Đã thanh toán");
    assert.equal(customer[0].data.url, `/order/${first.orderId}`);

    // Now the store sees the order and may accept it.
    const { GET } = await import("@/app/api/service-requests/route");
    const queue = await (await GET(call(partnerToken, "GET", `/api/service-requests?scope=operations&organizationId=${orgId}`))).json() as { data: Array<{ id: string }> };
    assert.equal(queue.data.some((row) => row.id === first.orderId), true);
    const { PATCH } = await import("@/app/api/service-requests/[id]/status/route");
    assert.equal((await PATCH(call(partnerToken, "PATCH", `/api/service-requests/${first.orderId}/status`, { status: "accepted" }), params(first.orderId))).status, 200);
  });

  it("processes concurrent duplicate deliveries exactly once", async () => {
    const { orderId, paymentId } = await placeOrder(70_000);
    const { checkout } = await openQr(paymentId);
    payosLinks.get(checkout.orderCode)!.status = "PAID";
    const body = webhookBody(checkout.orderCode, 70_000, `FT${runId}B`);
    const results = await Promise.all([deliver(body), deliver(body), deliver(body), deliver(body)]);
    assert.deepEqual(results.map((r) => r.status), [200, 200, 200, 200]);
    assert.equal(results.filter((r) => r.body.status === "processed").length, 1);
    assert.equal((await sql`select 1 from payment_events where payment_id = ${paymentId} and event_type = 'PAYMENT_PAID'`).length, 1);
    assert.equal((await sql`select 1 from service_request_status_history where request_id = ${orderId} and note = 'PAYMENT_PAYOS_PAID'`).length, 1);
  });

  it("does not mark a partial transfer as paid", async () => {
    const { paymentId } = await placeOrder(90_000);
    const { checkout } = await openQr(paymentId);
    const result = await deliver(webhookBody(checkout.orderCode, 10_000, `FT${runId}P`));
    assert.equal(result.status, 200);
    assert.equal(result.body.reason, "partial_payment");
    const [payment] = await sql`select status from payment_transactions where id = ${paymentId}`;
    assert.equal(payment.status, "awaiting_payment");
  });

  it("acknowledges PayOS's test delivery for an unknown order code", async () => {
    const result = await deliver(webhookBody(123, 1_000, "TEST"));
    assert.equal(result.status, 200);
    assert.equal(result.body.reason, "unknown_order_code");
  });

  it("cancels payment and order when the QR expires", async () => {
    const before = pushes.length;
    const { orderId, paymentId } = await placeOrder();
    const { checkout } = await openQr(paymentId);
    await sql`update payos_payment_links set expires_at = now() - interval '5 minutes' where order_code = ${checkout.orderCode}`;
    const route = await import("@/app/api/payments/[id]/payos/route");
    const state = (await (await route.GET(call(customerToken, "GET", `/api/payments/${paymentId}/payos`), params(paymentId))).json()).data as { paymentStatus: string; orderStatus: string; checkout: { status: string; qrDataUrl: string | null } };
    assert.equal(state.checkout.status, "expired");
    assert.equal(state.checkout.qrDataUrl, null);
    assert.equal(state.paymentStatus, "cancelled");
    assert.equal(state.orderStatus, "cancelled");
    assert.equal(payosLinks.get(checkout.orderCode)!.status, "CANCELLED", "cancelled at PayOS too");
    assert.equal((await sql`select 1 from service_request_status_history where request_id = ${orderId} and note = 'PAYMENT_PAYOS_EXPIRED'`).length, 1);
    await settle();
    assert.equal(pushes.slice(before).filter((p) => p.to.includes(`c${runId}`) && p.title === "⌛ Mã QR đã hết hạn").length, 1);
  });

  it("lets the customer cancel an unpaid QR order", async () => {
    const { orderId, paymentId } = await placeOrder();
    const { checkout } = await openQr(paymentId);
    const route = await import("@/app/api/payments/[id]/payos/route");
    const response = await route.DELETE(call(customerToken, "DELETE", `/api/payments/${paymentId}/payos`), params(paymentId));
    assert.equal(response.status, 200);
    const [order] = await sql`select status from service_requests where id = ${orderId}`;
    assert.equal(order.status, "cancelled");
    assert.equal(payosLinks.get(checkout.orderCode)!.status, "CANCELLED");
    assert.equal((await route.DELETE(call(customerToken, "DELETE", `/api/payments/${paymentId}/payos`), params(paymentId))).status, 409);
  });

  it("records money that arrives after the order was cancelled, for a refund", async () => {
    const { orderId, paymentId } = await placeOrder();
    const { checkout } = await openQr(paymentId);
    const route = await import("@/app/api/payments/[id]/payos/route");
    await route.DELETE(call(customerToken, "DELETE", `/api/payments/${paymentId}/payos`), params(paymentId));
    const result = await deliver(webhookBody(checkout.orderCode, 50_000, `FT${runId}L`));
    assert.equal(result.status, 200);
    const [order] = await sql`select status, details from service_requests where id = ${orderId}`;
    assert.equal(order.status, "cancelled");
    assert.equal(order.details.paymentException.code, "PAYOS_PAID_AFTER_CANCEL");
    assert.equal(order.details.paymentException.requiresRefund, true);
  });

  it("dispatches another purpose registered with registerPayosPurpose through the same webhook", async () => {
    const { registerPayosPurpose, openPayosLink } = await import("@/lib/payments/payos");
    const seen: string[] = [];
    registerPayosPurpose("store_platform_fee", {
      async onPaid({ link }) { seen.push(`paid:${link.referenceId}`); return () => { seen.push("after-commit"); }; },
    });
    const link = await openPayosLink({
      purpose: "store_platform_fee", referenceId: `fee-${runId}`, amount: 1_000_000, description: "ZXFEE1",
      expiresAt: new Date(Date.now() + 3_600_000), returnUrl: "https://x/r", cancelUrl: "https://x/c",
    });
    const body = webhookBody(link.orderCode, 1_000_000, `FT${runId}F`);
    await Promise.all([deliver(body), deliver(body)]);
    assert.deepEqual(seen, [`paid:fee-${runId}`, "after-commit"]);
  });
});
