// The admin overview endpoint against a real database: only admin sessions may read it, and the
// numbers it returns are the rows in the database (a new customer, partner and completed order
// move the totals by exactly that much).
// Runs only against a throwaway local Postgres: TEST_DATABASE_URL=postgres://...@localhost:PORT/db
import assert from "node:assert/strict";
import { after as afterAll, before, describe, it } from "node:test";

const testUrl = process.env.TEST_DATABASE_URL || "";
const isLocal = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(testUrl);
if (isLocal) {
  process.env.DATABASE_URL = testUrl;
  delete process.env.POSTGRES_URL;
}

type Overview = {
  periodDays: number;
  days: string[];
  customers: { total: number; value: number };
  partners: { total: number; value: number };
  transactions: { value: number; completed: number };
  gmv: { value: number; daily: number[] };
  topPartners: { code: string; gmv: number; orders: number }[];
  modules: { code: string; orders: number; gmv: number }[];
};
type Envelope<T> = { ok: boolean; data: T; error?: { code?: string } };

describe("admin overview API", { skip: isLocal ? false : "set TEST_DATABASE_URL to a local Postgres" }, () => {
  const runId = crypto.randomUUID().slice(0, 8);
  const digits = runId.replace(/\D/g, "").padEnd(7, "5").slice(0, 7);
  let sql: import("postgres").Sql;
  let adminToken = "";
  let customerToken = "";
  let partnerToken = "";
  let moduleId = "";
  let organizationId = "";
  let customerId = "";

  const get = async (path: string, token?: string) => {
    const route = await import("@/app/api/admin-overview/route");
    const response = await route.GET(new Request(`http://localhost${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} }));
    return { status: response.status, body: (await response.json()) as Envelope<Overview> };
  };
  // The service keeps a result for 30 s per instance; tests need fresh numbers.
  const fresh = async () => {
    const { adminOverviewService } = await import("@/lib/services/admin-overview-service");
    (adminOverviewService as unknown as { cache: unknown }).cache = new (await import("@/lib/ttl-cache")).TtlCache(30_000, 3);
  };

  before(async () => {
    const postgres = (await import("postgres")).default;
    sql = postgres(testUrl, { max: 1, onnotice: () => undefined });
    const { sessionService } = await import("@/lib/services/session-service");
    await sql`insert into languages (code, name, native_name) values ('zh-CN','Chinese','中文'), ('vi-VN','Vietnamese','Tiếng Việt') on conflict do nothing`;
    const [admin] = await sql`insert into users (nickname, phone) values ('Admin tổng quan', ${"+8491" + digits}) returning id`;
    const [customer] = await sql`insert into users (nickname, phone) values ('Khách tổng quan', ${"+8492" + digits}) returning id`;
    const [partner] = await sql`insert into users (nickname, phone) values ('Đối tác tổng quan', ${"+8493" + digits}) returning id`;
    customerId = customer.id;
    await sql`insert into user_roles (user_id, role, is_active) values (${admin.id}, 'admin', true), (${customer.id}, 'customer', true), (${partner.id}, 'partner', true)`;
    const [mod] = await sql`insert into modules (code, route, sort_order) values (${"t-" + runId}, ${"/t-" + runId}, 99) returning id`;
    moduleId = mod.id;
    await sql`insert into module_translations (module_id, locale, name) values (${moduleId}, 'vi-VN', ${"Dịch vụ thử " + runId})`;
    const [org] = await sql`insert into organizations (code, type, name, status) values (${"ZX-T-" + runId}, 'life-service', ${"Đối tác thử " + runId}, 'active') returning id`;
    organizationId = org.id;
    adminToken = (await sessionService.issue({ userId: admin.id, role: "admin" })).accessToken;
    customerToken = (await sessionService.issue({ userId: customer.id, role: "customer" })).accessToken;
    partnerToken = (await sessionService.issue({ userId: partner.id, role: "partner" })).accessToken;
  });

  afterAll(async () => {
    await sql`delete from service_requests where module_id = ${moduleId}`;
    await sql`delete from modules where id = ${moduleId}`;
    await sql`delete from organizations where id = ${organizationId}`;
    await sql?.end({ timeout: 5 });
  });

  it("needs a signed-in admin", async () => {
    assert.equal((await get("/api/admin-overview")).status, 401);
    const asCustomer = await get("/api/admin-overview", customerToken);
    assert.equal(asCustomer.status, 403);
    assert.equal(asCustomer.body.error?.code, "ADMIN_REQUIRED");
    assert.equal((await get("/api/admin-overview", partnerToken)).status, 403);
  });

  it("returns the period asked for, or 7 days", async () => {
    await fresh();
    const week = await get("/api/admin-overview?days=abc", adminToken);
    assert.equal(week.status, 200);
    assert.equal(week.body.data.periodDays, 7);
    assert.equal(week.body.data.days.length, 7);
    const month = await get("/api/admin-overview?days=30", adminToken);
    assert.equal(month.body.data.periodDays, 30);
    assert.equal(month.body.data.gmv.daily.length, 30);
  });

  it("counts what is in the database", async () => {
    await fresh();
    const before = (await get("/api/admin-overview", adminToken)).body.data;
    assert.ok(before.customers.total >= 1, "the customer created above is counted");
    const code = (n: number) => `ZX-T-${runId}-${n}`;
    await sql`insert into service_requests (request_code, module_id, customer_id, assigned_organization_id, customer_name, customer_phone, title, status, details) values
      (${code(1)}, ${moduleId}, ${customerId}, ${organizationId}, 'Khách', '0900', 'Đơn 1', 'completed', ${sql.json({ totalAmount: 250000 })}),
      (${code(2)}, ${moduleId}, ${customerId}, ${organizationId}, 'Khách', '0900', 'Đơn 2', 'completed', ${sql.json({ itemSubtotal: 100000, deliveryFee: 20000 })}),
      (${code(3)}, ${moduleId}, ${customerId}, ${organizationId}, 'Khách', '0900', 'Đơn 3', 'cancelled', ${sql.json({ totalAmount: 999999 })})`;
    await fresh();
    const after = (await get("/api/admin-overview", adminToken)).body.data;
    assert.equal(after.transactions.value - before.transactions.value, 3);
    assert.equal(after.transactions.completed - before.transactions.completed, 2);
    assert.equal(after.gmv.value - before.gmv.value, 370000, "cancelled orders are not GMV");
    assert.equal(after.gmv.daily.reduce((s, x) => s + x, 0), after.gmv.value);
    const mine = after.modules.find((m) => m.code === `t-${runId}`);
    assert.deepEqual(mine && [mine.orders, mine.gmv], [3, 370000]);
    const partner = after.topPartners.find((p) => p.code === `ZX-T-${runId}`);
    if (partner) assert.deepEqual([partner.gmv, partner.orders], [370000, 3]);
    else assert.ok(after.topPartners.length === 5 && after.topPartners.every((p) => p.gmv >= 370000), "only left out when five partners earned more");
  });
});
