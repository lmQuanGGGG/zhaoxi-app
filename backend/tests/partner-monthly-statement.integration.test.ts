// Monthly partner revenue and payouts against a throwaway local Postgres, through the real route
// handlers: figures come from orders + payments + PayOS links, only admins mark payouts, and a store
// reads its own month and nothing else.
// Runs only with TEST_DATABASE_URL=postgres://...@localhost:PORT/db (schema from `drizzle-kit push`
// or the migrations, including 0022_partner_monthly_payouts.sql).
import assert from "node:assert/strict";
import { after as afterAll, before, describe, it } from "node:test";
import type { PartnerMonthlyStatementService, PayoutView } from "@/lib/services/partner-monthly-statement-service";

const testUrl = process.env.TEST_DATABASE_URL || "";
const isLocal = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(testUrl);
if (isLocal) {
  process.env.DATABASE_URL = testUrl;
  delete process.env.POSTGRES_URL;
}

type Json = Record<string, unknown>;
type AdminMonth = Awaited<ReturnType<PartnerMonthlyStatementService["adminMonth"]>>;
type StoreMonth = Awaited<ReturnType<PartnerMonthlyStatementService["organizationMonth"]>>;
type Ok<T> = { data: T };
type Failed = { error: { code: string } };

/** YYYY-MM of the month before `now` in Vietnam time (a closed month). */
function previousMonth(now = new Date()) {
  const vn = new Date(now.getTime() + 7 * 3_600_000);
  const d = new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth() - 1, 1));
  return d.toISOString().slice(0, 7);
}

describe("partner monthly statements", { skip: isLocal ? false : "set TEST_DATABASE_URL to a local Postgres" }, () => {
  const runId = crypto.randomUUID().slice(0, 8);
  const month = previousMonth();
  // 10:00 VN on the 10th of that month; the 1st 06:00 VN of the current month is outside it.
  const inMonth = new Date(`${month}-10T03:00:00Z`);
  let sql: import("postgres").Sql;
  let adminToken = "", partnerToken = "", otherPartnerToken = "";
  let orgId = "", otherOrgId = "", moduleId = "", customerId = "";
  const codes: Record<string, string> = {};

  const call = (token: string, method: string, url: string, body?: Json) =>
    new Request(`http://localhost${url}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const orgParams = (organizationId: string) => ({ params: Promise.resolve({ organizationId }) });

  /** Inserts a completed (or other) order with its status history, payment and PayOS link. */
  async function seedOrder(key: string, o: { org?: string; status?: string; completedAt?: Date; method: string; paymentStatus: string; total: number; details?: Json; link?: { status: string; amountPaid: number | null } }) {
    const code = `ZX-ST-${runId}-${key}`;
    codes[key] = code;
    const at = o.completedAt || inMonth;
    const [row] = await sql`insert into service_requests (request_code, module_id, assigned_organization_id, customer_id, customer_name, customer_phone, title, status, details, created_at, updated_at)
      values (${code}, ${moduleId}, ${o.org || orgId}, ${customerId}, 'Khách', '+84900000000', ${"Đơn " + key}, ${o.status || "completed"}, ${sql.json({ totalAmount: o.total, paymentMethod: o.method, ...(o.details || {}) })}, ${new Date(at.getTime() - 3_600_000)}, ${new Date(at.getTime() + 60_000)}) returning id`;
    if ((o.status || "completed") === "completed") {
      await sql`insert into service_request_status_history (request_id, from_status, to_status, created_at) values (${row.id}, 'in_progress', 'completed', ${at})`;
    }
    const [payment] = await sql`insert into payment_transactions (request_id, method, provider, status, amount, idempotency_key)
      values (${row.id}, ${o.method}, ${o.method === "payos_qr" ? "payos" : "zhaoxi_cod"}, ${o.paymentStatus}, ${String(o.total)}, ${`st:${runId}:${key}`}) returning id`;
    await sql`update service_requests set details = details || ${sql.json({ paymentId: payment.id })} where id = ${row.id}`;
    if (o.link) {
      await sql`insert into payos_payment_links (order_code, purpose, reference_id, amount, description, status, expires_at, amount_paid)
        values (${Math.floor(Math.random() * 1e12)}, 'order', ${payment.id}, ${o.total}, 'ZXTEST', ${o.link.status}, now(), ${o.link.amountPaid})`;
    }
    return row.id as string;
  }

  before(async () => {
    const postgres = (await import("postgres")).default;
    sql = postgres(testUrl, { max: 1, onnotice: () => undefined });
    const { sessionService } = await import("@/lib/services/session-service");
    await sql`insert into languages (code, name, native_name) values ('zh-CN','Chinese','中文'), ('vi-VN','Vietnamese','Tiếng Việt') on conflict do nothing`;
    await sql`insert into modules (code, route) values ('food', '/food') on conflict (code) do nothing`;
    moduleId = (await sql`select id from modules where code = 'food'`)[0].id;
    const digits = runId.replace(/\D/g, "").padEnd(7, "4").slice(0, 7);
    const [admin] = await sql`insert into users (nickname, phone) values ('Admin đối soát', ${"+8481" + digits}) returning id`;
    const [owner] = await sql`insert into users (nickname, phone) values ('Chủ quán', ${"+8482" + digits}) returning id`;
    const [otherOwner] = await sql`insert into users (nickname, phone) values ('Chủ quán khác', ${"+8483" + digits}) returning id`;
    const [customer] = await sql`insert into users (nickname, phone) values ('Khách', ${"+8484" + digits}) returning id`;
    customerId = customer.id;
    await sql`insert into user_roles (user_id, role, is_active) values (${admin.id}, 'admin', true), (${owner.id}, 'partner', true), (${otherOwner.id}, 'partner', true)`;
    const [org] = await sql`insert into organizations (code, type, name, status) values (${"ZX-ST-A-" + runId}, 'restaurant', 'Quán Đối Soát', 'active') returning id`;
    const [other] = await sql`insert into organizations (code, type, name, status) values (${"ZX-ST-B-" + runId}, 'visa-service', 'Gian hàng khác', 'active') returning id`;
    orgId = org.id;
    otherOrgId = other.id;
    await sql`insert into organization_members (organization_id, user_id, role, is_active) values (${orgId}, ${owner.id}, 'owner', true), (${otherOrgId}, ${otherOwner.id}, 'owner', true)`;
    // 10% commission on this store.
    await sql`insert into restaurant_commission_policies (scope, organization_id, mode, percentage_bps, enabled) values ('organization', ${orgId}, 'percentage', 1000, true)`;

    // Food order paid by PayOS, shipped by the store: 200k food + 20k delivery → platform owes 200k.
    await seedOrder("payos", { method: "payos_qr", paymentStatus: "paid", total: 220_000, details: { itemSubtotal: 200_000, deliveryCustomerFee: 20_000, deliveryFulfillmentMode: "external_manual" }, link: { status: "paid", amountPaid: 220_000 } });
    // Cash 100k → store owes 10k commission.
    await seedOrder("cash", { method: "cash_on_delivery", paymentStatus: "cash_due", total: 100_000 });
    // Store's own QR 50k → store owes 5k.
    await seedOrder("storeqr", { method: "bank_transfer", paymentStatus: "paid", total: 50_000 });
    // Completed but the PayOS money never arrived (even though details claim it): excluded.
    await seedOrder("unpaid", { method: "payos_qr", paymentStatus: "awaiting_payment", total: 80_000, details: { paymentStatus: "paid" }, link: { status: "pending", amountPaid: null } });
    // Refunded PayOS order: excluded.
    await seedOrder("refunded", { method: "payos_qr", paymentStatus: "refunded", total: 70_000 });
    // Cancelled order: not a revenue order at all.
    await seedOrder("cancelled", { status: "cancelled", method: "cash_on_delivery", paymentStatus: "cancelled", total: 60_000 });
    // Completed in the current month: not part of the statement month.
    const nextMonthStart = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1) - 7 * 3_600_000);
    await seedOrder("later", { method: "cash_on_delivery", paymentStatus: "cash_due", total: 40_000, completedAt: new Date(nextMonthStart.getTime() + 60_000) });
    // Another store, paid by PayOS 30k, no commission policy.
    await seedOrder("other", { org: otherOrgId, method: "payos_qr", paymentStatus: "paid", total: 30_000 });

    adminToken = (await sessionService.issue({ userId: admin.id, role: "admin" })).accessToken;
    partnerToken = (await sessionService.issue({ userId: owner.id, role: "partner", organizationId: orgId })).accessToken;
    otherPartnerToken = (await sessionService.issue({ userId: otherOwner.id, role: "partner", organizationId: otherOrgId })).accessToken;
  });

  afterAll(async () => {
    await sql?.end();
  });

  it("lists every store's month for the admin, from real payments only", async () => {
    const { GET } = await import("@/app/api/admin-partner-statements/route");
    const res = await GET(call(adminToken, "GET", `/api/admin-partner-statements?month=${month}`));
    assert.equal(res.status, 200, await res.clone().text());
    const { data } = await res.json() as Ok<AdminMonth>;
    assert.equal(data.month, month);
    assert.equal(data.closed, true);
    const mine = data.rows.find((r) => r.organization.id === orgId)!;
    assert.ok(mine, "store with orders is listed");
    assert.equal(mine.totals.orderCount, 3);
    assert.equal(mine.totals.customerPaid, 370_000);
    assert.equal(mine.totals.heldByPlatform, 220_000);
    assert.equal(mine.totals.heldByPartner, 150_000);
    assert.equal(mine.totals.commission, 20_000 + 10_000 + 5_000);
    assert.equal(mine.totals.netToPartner, 200_000 - 10_000 - 5_000);
    assert.equal(mine.totals.direction, "platform_to_partner");
    assert.equal(mine.totals.byChannel.payos.orders, 1);
    assert.equal(mine.totals.byChannel.store_qr.customerPaid, 50_000);
    assert.equal(mine.totals.excludedCount, 2);
    assert.equal(mine.payout.status, "unpaid");
    const other = data.rows.find((r) => r.organization.id === otherOrgId)!;
    assert.equal(other.totals.commission, 0);
    assert.equal(other.totals.netToPartner, 30_000);
  });

  it("shows one store's orders and exports them as CSV", async () => {
    const { GET } = await import("@/app/api/admin-partner-statements/[organizationId]/route");
    const res = await GET(call(adminToken, "GET", `/api/admin-partner-statements/${orgId}?month=${month}`), orgParams(orgId));
    assert.equal(res.status, 200);
    const { data } = await res.json() as Ok<StoreMonth>;
    assert.deepEqual(data.lines.map((l) => l.requestCode).sort(), [codes.payos, codes.cash, codes.storeqr].sort());
    assert.deepEqual(Object.fromEntries(data.excluded.map((x) => [x.requestCode, x.reason])), { [codes.unpaid]: "payment_not_received", [codes.refunded]: "refunded" });
    assert.equal(data.commissionPolicy.percentageBps, 1000);

    const csv = await GET(call(adminToken, "GET", `/api/admin-partner-statements/${orgId}?month=${month}&format=csv`), orgParams(orgId));
    assert.match(csv.headers.get("content-type") || "", /text\/csv/);
    const text = await csv.text();
    assert.ok(text.includes(codes.payos) && text.includes(codes.cash));
    const summary = await (await import("@/app/api/admin-partner-statements/route")).GET(call(adminToken, "GET", `/api/admin-partner-statements?month=${month}&format=csv`));
    assert.ok((await summary.text()).includes("Quán Đối Soát"));
  });

  it("keeps stores out of the admin API", async () => {
    const list = await import("@/app/api/admin-partner-statements/route");
    const one = await import("@/app/api/admin-partner-statements/[organizationId]/route");
    const payout = await import("@/app/api/admin-partner-statements/[organizationId]/payout/route");
    assert.equal((await list.GET(call(partnerToken, "GET", `/api/admin-partner-statements?month=${month}`))).status, 403);
    assert.equal((await one.GET(call(partnerToken, "GET", `/api/admin-partner-statements/${orgId}`), orgParams(orgId))).status, 403);
    const put = await payout.PUT(call(partnerToken, "PUT", `/api/admin-partner-statements/${orgId}/payout`, { month, paidOn: `${month}-28` }), orgParams(orgId));
    assert.equal(put.status, 403);
    const del = await payout.DELETE(call(partnerToken, "DELETE", `/api/admin-partner-statements/${orgId}/payout`, { month }), orgParams(orgId));
    assert.equal(del.status, 403);
    assert.equal((await list.GET(new Request(`http://localhost/api/admin-partner-statements`))).status, 403);
  });

  it("lets a store read only its own month, with no way to write", async () => {
    const route = await import("@/app/api/partner-revenue-statements/route");
    assert.deepEqual(Object.keys(route).filter((k) => /^(GET|POST|PUT|PATCH|DELETE)$/.test(k)), ["GET"]);
    const res = await route.GET(call(partnerToken, "GET", `/api/partner-revenue-statements?organizationId=${orgId}&month=${month}`));
    assert.equal(res.status, 200);
    const { data } = await res.json() as Ok<StoreMonth>;
    assert.equal(data.totals.netToPartner, 185_000);
    assert.equal(data.lines.length, 3);
    // Someone else's store.
    const forbidden = await route.GET(call(partnerToken, "GET", `/api/partner-revenue-statements?organizationId=${otherOrgId}&month=${month}`));
    assert.equal(forbidden.status, 403);
    // The other store's owner cannot read this store either, even with the right id.
    assert.equal((await route.GET(call(otherPartnerToken, "GET", `/api/partner-revenue-statements?organizationId=${orgId}&month=${month}`))).status, 403);
    // An admin token is not a store session.
    assert.equal((await route.GET(call(adminToken, "GET", `/api/partner-revenue-statements?organizationId=${orgId}`))).status, 403);
    assert.equal((await route.GET(call(partnerToken, "GET", `/api/partner-revenue-statements?month=2026-13`))).status, 422);
  });

  it("marks a closed month paid with date and note, flags later changes, and can undo", async () => {
    const payout = await import("@/app/api/admin-partner-statements/[organizationId]/payout/route");
    const partner = await import("@/app/api/partner-revenue-statements/route");
    const current = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
    const open = await payout.PUT(call(adminToken, "PUT", "/x", { month: current, paidOn: `${current}-01` }), orgParams(orgId));
    assert.equal(open.status, 409);
    assert.equal((await open.json() as Failed).error.code, "PAYOUT_MONTH_NOT_CLOSED");
    const badDate = await payout.PUT(call(adminToken, "PUT", "/x", { month, paidOn: "2099-01-01" }), orgParams(orgId));
    assert.equal(badDate.status, 422);
    const nothing = await payout.PUT(call(adminToken, "PUT", "/x", { month: "2024-01", paidOn: `${month}-28` }), orgParams(orgId));
    assert.equal(nothing.status, 409);

    const paidOn = `${current}-01`;
    const ok = await payout.PUT(call(adminToken, "PUT", "/x", { month, paidOn, note: "CK Vietcombank #123" }), orgParams(orgId));
    assert.equal(ok.status, 200, await ok.clone().text());
    const marked = (await ok.json() as Ok<PayoutView>).data;
    assert.equal(marked.status, "paid");
    assert.equal(marked.paidOn, paidOn);
    assert.equal(marked.changedSinceMarked, false);
    const audit = await sql`select action from operations_audit_logs where area = 'partner_monthly_payout' and metadata->>'organizationId' = ${orgId}`;
    assert.deepEqual(audit.map((a) => a.action), ["mark_paid"]);

    // The store sees the payout, read-only.
    const seen = (await (await partner.GET(call(partnerToken, "GET", `/api/partner-revenue-statements?organizationId=${orgId}&month=${month}`))).json() as Ok<StoreMonth>).data;
    assert.equal(seen.payout.status, "paid");
    assert.equal(seen.payout.note, "CK Vietcombank #123");

    // An order completed in that month shows up late: the mark is flagged, not silently trusted.
    await seedOrder("late", { method: "cash_on_delivery", paymentStatus: "cash_due", total: 10_000 });
    const after = (await (await partner.GET(call(partnerToken, "GET", `/api/partner-revenue-statements?organizationId=${orgId}&month=${month}`))).json() as Ok<StoreMonth>).data;
    assert.equal(after.payout.changedSinceMarked, true);
    assert.equal(after.payout.recordedNetToPartner, 185_000);
    assert.equal(after.totals.netToPartner, 184_000);

    const undo = await payout.DELETE(call(adminToken, "DELETE", "/x", { month, note: "Nhầm tháng" }), orgParams(orgId));
    assert.equal(undo.status, 200);
    const again = await payout.DELETE(call(adminToken, "DELETE", "/x", { month }), orgParams(orgId));
    assert.equal(again.status, 409);
    const [row] = await sql`select status, paid_on from partner_monthly_payouts where organization_id = ${orgId} and period_month = ${month}`;
    assert.equal(row.status, "unpaid");
    assert.equal(row.paid_on, null);
  });
});
