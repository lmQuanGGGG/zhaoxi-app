// Platform fee paid by PayOS VietQR (purpose "store_platform_fee") against a throwaway local Postgres,
// with PayOS and Expo faked at the fetch boundary: overdue store → QR in the Partner app → webhook →
// fee recorded, store takes orders again, one "fee received" push; replay and re-checkout change nothing.
// Runs only with TEST_DATABASE_URL=postgres://...@localhost:PORT/db (schema from `drizzle-kit push`).
import assert from "node:assert/strict";
import { after as afterAll, before, describe, it } from "node:test";

const testUrl = process.env.TEST_DATABASE_URL || "";
const isLocal = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(testUrl);
if (isLocal) {
  process.env.DATABASE_URL = testUrl;
  delete process.env.POSTGRES_URL;
}
const CHECKSUM = "fee-checksum-key";
process.env.PAYOS_CLIENT_ID = "fee-client";
process.env.PAYOS_API_KEY = "fee-api-key";
process.env.PAYOS_CHECKSUM_KEY = CHECKSUM;
process.env.PAYOS_API_BASE_URL = "https://payos.test";

type Json = Record<string, unknown>;
type ExpoMessage = { to: string; title: string; body: string; data: Json };
type FakeLink = { orderCode: number; amount: number; amountPaid: number; status: string; description: string };
type FeeState = { fee: { status: string; acceptingOrders: boolean; paymentRef: string | null }; checkout: { orderCode: number; status: string; amount: number; description: string; qrDataUrl: string | null; accountNumber: string | null } | null };

describe("platform fee paid by PayOS QR", { skip: isLocal ? false : "set TEST_DATABASE_URL to a local Postgres" }, () => {
  const pushes: ExpoMessage[] = [];
  const payosLinks = new Map<number, FakeLink>();
  const realFetch = globalThis.fetch;
  const runId = crypto.randomUUID().slice(0, 8);
  let sql: import("postgres").Sql;
  let partnerToken = "";
  let strangerToken = "";
  let storeId = "";
  let sign: (data: Json, key: string) => string;

  const call = (token: string, method: string, url: string, body?: Json) =>
    new Request(`http://localhost${url}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const ok = (data: Json) => new Response(JSON.stringify({ code: "00", desc: "success", data, signature: sign(data, CHECKSUM) }), { status: 200 });
  const feePushes = () => pushes.filter((push) => String(push.data.kind) === "platform_fee_paid" && push.data.organizationId === storeId);

  async function checkout(method: "GET" | "POST", token = partnerToken) {
    const route = await import("@/app/api/partner-platform-fee/checkout/route");
    const response = method === "POST"
      ? await route.POST(call(token, "POST", "/api/partner-platform-fee/checkout", { organizationId: storeId }))
      : await route.GET(call(token, "GET", `/api/partner-platform-fee/checkout?organizationId=${storeId}`));
    return { status: response.status, body: await response.json() as { data: FeeState; error?: { code: string } } };
  }

  function webhookBody(orderCode: number, amount: number, reference: string) {
    const data = { orderCode, amount, description: "PHI", accountNumber: "12345678", reference, transactionDateTime: "2026-12-06 10:00:00", currency: "VND", paymentLinkId: `pl${orderCode}`, code: "00", desc: "success", counterAccountBankId: "", counterAccountBankName: "", counterAccountName: null, counterAccountNumber: "", virtualAccountName: null, virtualAccountNumber: "" };
    return { code: "00", desc: "success", success: true, data, signature: sign(data, CHECKSUM) };
  }

  async function deliver(body: unknown) {
    const { POST } = await import("@/app/api/payos/webhook/route");
    const response = await POST(new Request("http://localhost/api/payos/webhook", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
    return response.status;
  }

  const settle = () => new Promise((resolve) => setTimeout(resolve, 80));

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
        if (path === "/v2/payment-requests" && init?.method === "POST") {
          const body = JSON.parse(String(init.body)) as Json;
          const link: FakeLink = { orderCode: Number(body.orderCode), amount: Number(body.amount), amountPaid: 0, status: "PENDING", description: String(body.description) };
          payosLinks.set(link.orderCode, link);
          return ok({ bin: "970422", accountNumber: "12345678", accountName: "ZHAOXI ADMIN", amount: link.amount, description: link.description, orderCode: link.orderCode, currency: "VND", paymentLinkId: `pl${link.orderCode}`, status: "PENDING", checkoutUrl: `https://pay.payos.test/web/pl${link.orderCode}`, qrCode: `00020101021238570010A000000727${link.orderCode}` });
        }
        const match = /^\/v2\/payment-requests\/(\d+)(\/cancel)?$/.exec(path);
        const link = match ? payosLinks.get(Number(match[1])) : undefined;
        if (!link) return new Response(JSON.stringify({ code: "101", desc: "Không tìm thấy" }), { status: 200 });
        return ok({ id: `pl${link.orderCode}`, orderCode: link.orderCode, amount: link.amount, amountPaid: link.amountPaid, amountRemaining: link.amount - link.amountPaid, status: link.status, createdAt: new Date().toISOString(), transactions: [], canceledAt: null, cancellationReason: null });
      }
      return realFetch(input, init);
    }) as typeof fetch;

    const postgres = (await import("postgres")).default;
    sql = postgres(testUrl, { max: 1, onnotice: () => undefined });
    const { sessionService } = await import("@/lib/services/session-service");
    const digits = runId.replace(/\D/g, "").padEnd(7, "5").slice(0, 7);
    const [owner] = await sql`insert into users (nickname, phone) values ('Chủ phí sàn', ${"+8494" + digits}) returning id`;
    const [stranger] = await sql`insert into users (nickname, phone) values ('Người lạ', ${"+8495" + digits}) returning id`;
    // A store whose 2-month trial ended yesterday: it no longer takes orders.
    const ended = new Date(Date.now() - 24 * 3600 * 1000);
    const started = new Date(ended.getTime() - 61 * 24 * 3600 * 1000);
    const [org] = await sql`insert into organizations (code, type, name, status, platform_trial_started_at, platform_trial_ends_at) values (${"ZX-P-FEE-" + runId}, 'food', 'Bếp phí sàn', 'active', ${started}, ${ended}) returning id`;
    storeId = org.id;
    const [other] = await sql`insert into organizations (code, type, name, status) values (${"ZX-P-OTHER-" + runId}, 'food', 'Gian hàng khác', 'active') returning id`;
    await sql`insert into organization_members (organization_id, user_id, role, is_active) values (${storeId}, ${owner.id}, 'owner', true), (${other.id}, ${stranger.id}, 'owner', true)`;
    await sql`insert into partner_mobile_push_devices (user_id, organization_id, expo_push_token, platform, language) values (${owner.id}, ${storeId}, ${`ExponentPushToken[fee${runId}]`}, 'ios', 'vi')`;
    partnerToken = (await sessionService.issue({ userId: owner.id, role: "partner", organizationId: storeId })).accessToken;
    strangerToken = (await sessionService.issue({ userId: stranger.id, role: "partner", organizationId: other.id })).accessToken;
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    await sql?.end();
  });

  let orderCode = 0;

  it("an overdue store gets a 1,000,000 VND VietQR to show in the app, and another store cannot open it", async () => {
    const { platformFeeService } = await import("@/lib/services/platform-fee-service");
    assert.equal((await platformFeeService.state(storeId)).acceptingOrders, false);
    const first = await checkout("POST");
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal(first.body.data.fee.status, "overdue");
    const qr = first.body.data.checkout!;
    assert.equal(qr.status, "pending");
    assert.equal(qr.amount, 1_000_000);
    assert.ok(qr.qrDataUrl?.startsWith("data:image/png"));
    assert.ok(qr.description.startsWith("PHI") && qr.description.length <= 9);
    orderCode = qr.orderCode;
    // Opening the fee screen again reuses the open QR.
    const again = await checkout("POST");
    assert.equal(again.body.data.checkout?.orderCode, orderCode);
    assert.equal((await checkout("GET", strangerToken)).status, 404);
  });

  it("the PayOS webhook records the fee once, reopens the store and pushes \"fee received\" once", async () => {
    payosLinks.get(orderCode)!.status = "PAID";
    payosLinks.get(orderCode)!.amountPaid = 1_000_000;
    const body = webhookBody(orderCode, 1_000_000, `FT${runId}`);
    const statuses = await Promise.all([deliver(body), deliver(body)]);
    assert.ok(statuses.every((status) => status === 200), String(statuses));
    await deliver(body);
    await settle();
    const polled = await checkout("GET");
    assert.equal(polled.body.data.fee.status, "paid");
    assert.equal(polled.body.data.fee.acceptingOrders, true);
    assert.equal(polled.body.data.fee.paymentRef, `payos:${orderCode}`);
    assert.equal(polled.body.data.checkout?.status, "paid");
    assert.equal(feePushes().length, 1);
    assert.equal(feePushes()[0].title.includes("Đã nhận phí sàn"), true);
  });

  it("a paid store gets no new QR", async () => {
    const before = payosLinks.size;
    const response = await checkout("POST");
    assert.equal(response.status, 200);
    assert.equal(response.body.data.fee.status, "paid");
    assert.equal(payosLinks.size, before);
  });
});
