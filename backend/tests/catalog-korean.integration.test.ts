// Korean (ko-KR) is a content locale: service and service-group names are read in Korean when a
// row has a Korean translation and in English when it does not, while the four interface locales
// keep reading exactly their own row. Also applies migrations/0015_korean_catalog.sql twice.
// Runs only against a throwaway local Postgres: TEST_DATABASE_URL=postgres://...@localhost:PORT/db
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after as afterAll, before, describe, it } from "node:test";

import { nextRequestScope } from "./helpers/next-request-scope";

const testUrl = process.env.TEST_DATABASE_URL || "";
const isLocal = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(testUrl);
if (isLocal) {
  process.env.DATABASE_URL = testUrl;
  delete process.env.POSTGRES_URL;
}

type OrderRow = { requestCode: string; serviceName: string | null; moduleName: string | null; moduleCode: string };
type ServiceRow = { id: string; code: string; name: string | null; summary: string | null; description: string | null };
type ModuleRow = { code: string; name: string | null };

describe("Korean catalog names with an English fallback", { skip: isLocal ? false : "set TEST_DATABASE_URL to a local Postgres" }, () => {
  const runId = crypto.randomUUID().slice(0, 8);
  const plainModule = `zz-plain-${runId}`;
  const migration = readFileSync(new URL("../migrations/0015_korean_catalog.sql", import.meta.url), "utf8");
  let sql: import("postgres").Sql;
  let partnerToken = "";
  let orgId = "";
  let foodNames = { vi: "", en: "" };
  const ids = { korean: "", englishOnly: "", vietnameseOnly: "", plain: "", migrated: "", renamed: "" };
  const orderIds: Record<string, string> = {};

  // The order routes schedule their timer sweep with next/server `after()`.
  let inRequestScope: Awaited<ReturnType<typeof nextRequestScope>>;
  const get = (url: string, token?: string) =>
    new Request(`http://localhost${url}`, { headers: token ? { authorization: `Bearer ${token}` } : undefined });
  const data = async <T>(response: Response) => {
    assert.equal(response.status, 200);
    return ((await response.json()) as { data: T }).data;
  };
  const orders = async (locale: string) => {
    const { GET } = await import("@/app/api/service-requests/route");
    const rows = await data<OrderRow[]>(await inRequestScope(() => GET(get(`/api/service-requests?scope=operations&organizationId=${orgId}&locale=${locale}`, partnerToken))));
    return new Map(rows.map((row) => [row.requestCode, row]));
  };
  const code = (name: string) => `ZX-KO-${runId}-${name}`.toUpperCase();

  async function service(moduleCode: string, name: string, translations: Record<string, { name: string; summary?: string }>) {
    const [row] = await sql`insert into services (module_id, organization_id, code, price_from)
      select id, ${orgId}, ${`ko-${runId}-${name}`}, 50000 from modules where code = ${moduleCode} returning id`;
    for (const [locale, value] of Object.entries(translations)) {
      await sql`insert into service_translations (service_id, locale, name, summary) values (${row.id}, ${locale}, ${value.name}, ${value.summary ?? null})`;
    }
    return row.id as string;
  }
  /** A service under one of the codes the migration lists, with the given Vietnamese name and no Korean row yet. */
  async function listedService(serviceCode: string, vietnameseName: string) {
    await sql`insert into services (module_id, code) select id, ${serviceCode} from modules where code = 'food' on conflict (code) do nothing`;
    const [row] = await sql`select id from services where code = ${serviceCode}`;
    await sql`insert into service_translations (service_id, locale, name) values (${row.id}, 'vi-VN', ${vietnameseName})
      on conflict (service_id, locale) do update set name = excluded.name`;
    await sql`delete from service_translations where service_id = ${row.id} and locale = 'ko-KR'`;
    return row.id as string;
  }

  before(async () => {
    inRequestScope = await nextRequestScope();
    const postgres = (await import("postgres")).default;
    sql = postgres(testUrl, { max: 1, onnotice: () => undefined });
    const { sessionService } = await import("@/lib/services/session-service");
    await sql`insert into languages (code, name, native_name) values ('zh-CN','Chinese','中文'), ('zh-TW','Chinese','繁體中文'), ('vi-VN','Vietnamese','Tiếng Việt'), ('en-US','English','English') on conflict do nothing`;
    await sql`insert into modules (code, route) values ('food', '/food') on conflict (code) do nothing`;
    await sql`insert into modules (code, route, sort_order) values (${plainModule}, '/plain', 99)`;
    await sql`insert into module_translations (module_id, locale, name) select id, 'vi-VN', 'Đặt món' from modules where code = 'food' on conflict do nothing`;
    await sql`insert into module_translations (module_id, locale, name) select id, 'en-US', 'Food delivery' from modules where code = 'food' on conflict do nothing`;
    await sql`insert into module_translations (module_id, locale, name) select id, v.locale, v.name from modules, (values ('vi-VN', 'Nhóm thử'), ('en-US', 'Plain group')) as v(locale, name) where code = ${plainModule}`;
    const names = await sql`select t.locale, t.name from module_translations t join modules m on m.id = t.module_id where m.code = 'food' and t.locale in ('vi-VN', 'en-US')`;
    foodNames = { vi: names.find((row) => row.locale === "vi-VN")?.name, en: names.find((row) => row.locale === "en-US")?.name };

    const [owner] = await sql`insert into users (nickname, phone) values ('Chủ quán Hàn', ${"+8493" + runId.replace(/\D/g, "").padEnd(7, "3").slice(0, 7)}) returning id`;
    const [org] = await sql`insert into organizations (code, type, name, status, address_text, metadata)
      values (${"ZX-KO-" + runId}, 'restaurant', 'Quán thử', 'active', 'Hải Châu', ${sql.json({ localizedNames: { "en-US": "Test kitchen" } })}) returning id`;
    orgId = org.id;
    await sql`insert into organization_members (organization_id, user_id, role, is_active) values (${orgId}, ${owner.id}, 'owner', true)`;

    // hy-garden-a4 is listed in the migration as "Cà phê muối"; hy-garden-a5 was renamed after it was translated.
    ids.migrated = await listedService("hy-garden-a4", "Cà phê muối");
    ids.renamed = await listedService("hy-garden-a5", `Món đã đổi ${runId}`);
    // Applied twice, and before any Korean row is written: the migration adds the ko-KR language the rows reference.
    await sql.unsafe(migration);
    await sql.unsafe(migration);

    ids.korean = await service("food", "korean", {
      "vi-VN": { name: "Phở bò", summary: "Món nước" }, "en-US": { name: "Beef pho", summary: "Noodle soup" }, "ko-KR": { name: "소고기 쌀국수", summary: "국수" },
    });
    ids.englishOnly = await service("food", "english", { "vi-VN": { name: "Bánh mì" }, "en-US": { name: "Banh mi", summary: "Sandwich" } });
    ids.vietnameseOnly = await service("food", "vietnamese", { "vi-VN": { name: "Chè ba màu" } });
    ids.plain = await service(plainModule, "plain", { "vi-VN": { name: "Dịch vụ thử" }, "en-US": { name: "Plain service" }, "ko-KR": { name: "일반 서비스" } });
    for (const [name, moduleCode, serviceId] of [["korean", "food", ids.korean], ["english", "food", ids.englishOnly], ["plain", plainModule, ids.plain]] as const) {
      const [order] = await sql`insert into service_requests (request_code, module_id, service_id, assigned_organization_id, locale, customer_name, customer_phone, title)
        select ${code(name)}, id, ${serviceId}, ${orgId}, 'vi-VN', 'Khách thử', '+84900000009', 'Tiêu đề đơn' from modules where code = ${moduleCode} returning id`;
      orderIds[name] = order.id;
    }
    partnerToken = (await sessionService.issue({ userId: owner.id, role: "partner", organizationId: orgId })).accessToken;
  });

  afterAll(async () => {
    await sql?.end();
  });

  it("applies the migration twice: Korean rows keyed by code, a renamed service is skipped", async () => {
    const [language] = await sql`select is_enabled, is_default from languages where code = 'ko-KR'`;
    assert.deepEqual({ ...language }, { is_enabled: false, is_default: false });
    const [group] = await sql`select t.name from module_translations t join modules m on m.id = t.module_id where m.code = 'food' and t.locale = 'ko-KR'`;
    assert.equal(group.name, "음식 배달");
    const korean = await sql`select service_id, name from service_translations where locale = 'ko-KR' and service_id in ${sql([ids.migrated, ids.renamed])}`;
    assert.deepEqual(korean.map((row) => ({ ...row })), [{ service_id: ids.migrated, name: "소금커피" }]);
    const [counts] = await sql`select count(*)::int as rows, count(distinct service_id)::int as services from service_translations where locale = 'ko-KR'`;
    assert.equal(counts.rows, counts.services);
  });

  it("gives the partner queue Korean names for ko-KR and English where a row has no Korean", async () => {
    const korean = await orders("ko-KR");
    assert.equal(korean.get(code("korean"))?.serviceName, "소고기 쌀국수");
    assert.equal(korean.get(code("korean"))?.moduleName, "음식 배달");
    assert.equal(korean.get(code("english"))?.serviceName, "Banh mi");
    assert.equal(korean.get(code("plain"))?.serviceName, "일반 서비스");
    assert.equal(korean.get(code("plain"))?.moduleName, "Plain group");
    assert.equal(korean.size, 3, "the fallback join must not duplicate or drop orders");
    assert.equal((await orders("ko")).get(code("korean"))?.serviceName, "소고기 쌀국수");
  });

  it("keeps the four interface locales on their own rows", async () => {
    const vietnamese = await orders("vi-VN");
    assert.equal(vietnamese.get(code("korean"))?.serviceName, "Phở bò");
    assert.equal(vietnamese.get(code("korean"))?.moduleName, foodNames.vi);
    assert.equal(vietnamese.get(code("plain"))?.moduleName, "Nhóm thử");
    const english = await orders("en-US");
    assert.equal(english.get(code("korean"))?.serviceName, "Beef pho");
    assert.equal(english.get(code("korean"))?.moduleName, foodNames.en);
    // No zh-CN rows were seeded: a supported locale still reads only its own row, never Korean or English.
    const chinese = await orders("zh-CN");
    assert.equal(chinese.get(code("korean"))?.serviceName, null);
    assert.equal(chinese.get(code("plain"))?.moduleName, null);
  });

  it("reads one order in Korean", async () => {
    const { GET } = await import("@/app/api/service-requests/[id]/route");
    const detail = (id: string, locale: string) =>
      inRequestScope(() => GET(get(`/api/service-requests/${id}?locale=${locale}`, partnerToken), { params: Promise.resolve({ id }) })).then((response) => data<OrderRow>(response));
    assert.equal((await detail(orderIds.korean, "ko-KR")).serviceName, "소고기 쌀국수");
    assert.equal((await detail(orderIds.english, "ko-KR")).serviceName, "Banh mi");
    assert.equal((await detail(orderIds.korean, "vi-VN")).serviceName, "Phở bò");
  });

  it("lists a store's services in Korean, falling back row by row and never to an empty name", async () => {
    const { GET } = await import("@/app/api/services/route");
    const list = async (locale: string, drafts = false) => {
      const response = await GET(get(`/api/services?organizationId=${orgId}&locale=${locale}${drafts ? "&includeDrafts=1" : ""}`, drafts ? partnerToken : undefined));
      const body = (await response.clone().json()) as { locale: string };
      const rows = await data<Array<ServiceRow & { organizationName: string }>>(response);
      return { locale: body.locale, rows: new Map(rows.map((row) => [row.id, row])) };
    };
    const korean = await list("ko-KR");
    assert.equal(korean.locale, "ko-KR");
    assert.deepEqual([korean.rows.get(ids.korean)?.name, korean.rows.get(ids.korean)?.summary], ["소고기 쌀국수", "국수"]);
    assert.deepEqual([korean.rows.get(ids.englishOnly)?.name, korean.rows.get(ids.englishOnly)?.summary], ["Banh mi", "Sandwich"]);
    assert.equal(korean.rows.get(ids.vietnameseOnly)?.name, "Chè ba màu");
    assert.equal(korean.rows.get(ids.korean)?.organizationName, "Test kitchen");
    assert.equal(korean.rows.size, 4);
    const vietnamese = await list("vi-VN");
    assert.equal(vietnamese.locale, "vi-VN");
    assert.equal(vietnamese.rows.get(ids.korean)?.name, "Phở bò");
    assert.equal(vietnamese.rows.get(ids.korean)?.organizationName, "Quán thử");
    // The partner's menu editor writes back what it reads, and Korean is not an editable locale.
    const editor = await list("ko-KR", true);
    assert.equal(editor.locale, "en-US");
    assert.equal(editor.rows.get(ids.korean)?.name, "Beef pho");
  });

  it("reads one service and the service groups in Korean", async () => {
    const { GET: getService } = await import("@/app/api/services/[id]/route");
    const one = (id: string, locale: string) =>
      getService(get(`/api/services/${id}?locale=${locale}`), { params: Promise.resolve({ id }) }).then((response) => data<ServiceRow>(response));
    assert.equal((await one(ids.korean, "ko-KR")).name, "소고기 쌀국수");
    assert.equal((await one(ids.englishOnly, "ko-KR")).name, "Banh mi");
    assert.equal((await one(ids.korean, "en-US")).name, "Beef pho");

    const { GET: getModules } = await import("@/app/api/modules/route");
    const groups = async (locale: string) => new Map((await data<ModuleRow[]>(await getModules(get(`/api/modules?locale=${locale}`)))).map((row) => [row.code, row.name]));
    const korean = await groups("ko-KR");
    assert.equal(korean.get("food"), "음식 배달");
    assert.equal(korean.get(plainModule), "Plain group");
    assert.equal((await groups("en-US")).get("food"), foodNames.en);
    assert.equal((await groups("vi-VN")).get(plainModule), "Nhóm thử");
  });

  it("searches and lists order updates in Korean with the same fallback", async () => {
    const { unifiedServiceDiscoveryService } = await import("@/lib/services/unified-service-discovery-service");
    const found = async (locale: string) => {
      const result = await unifiedServiceDiscoveryService.search({ locale, organizationId: orgId, limit: 50 });
      return new Map((result.services as Array<{ id: string; name: string; organizationName: string }>).map((row) => [row.id, row]));
    };
    const korean = await found("ko-KR");
    assert.equal(korean.get(ids.korean)?.name, "소고기 쌀국수");
    assert.equal(korean.get(ids.englishOnly)?.name, "Banh mi");
    assert.equal(korean.get(ids.korean)?.organizationName, "Test kitchen");
    assert.equal((await found("vi-VN")).get(ids.korean)?.name, "Phở bò");

    await sql`insert into service_request_status_history (request_id, to_status, note) values (${orderIds.korean}, 'accepted', 'TEST'), (${orderIds.english}, 'accepted', 'TEST')`;
    const { GET } = await import("@/app/api/notifications/route");
    const updates = async (locale: string) => {
      const rows = await data<Array<{ requestId: string; serviceName: string | null; moduleName: string | null }>>(
        await inRequestScope(() => GET(get(`/api/notifications?audience=partner&organizationId=${orgId}&locale=${locale}`, partnerToken))));
      return new Map(rows.map((row) => [row.requestId, row]));
    };
    const koreanUpdates = await updates("ko-KR");
    assert.deepEqual([koreanUpdates.get(orderIds.korean)?.serviceName, koreanUpdates.get(orderIds.korean)?.moduleName], ["소고기 쌀국수", "음식 배달"]);
    assert.equal(koreanUpdates.get(orderIds.english)?.serviceName, "Banh mi");
    assert.equal((await updates("en-US")).get(orderIds.korean)?.serviceName, "Beef pho");
  });

  it("reads favourites in Korean with the same fallback", async () => {
    const [customer] = await sql`insert into users (nickname, phone) values ('Khách Hàn', ${"+8494" + runId.replace(/\D/g, "").padEnd(7, "4").slice(0, 7)}) returning id`;
    await sql`insert into customer_favorites (user_id, service_id) values (${customer.id}, ${ids.korean}), (${customer.id}, ${ids.englishOnly})`;
    const { customerPersonalizationService } = await import("@/lib/services/customer-personalization-service");
    const names = async (locale: string) => new Map((await customerPersonalizationService.favorites(customer.id, locale)).map((row) => [row.id, row.name]));
    assert.deepEqual([(await names("ko-KR")).get(ids.korean), (await names("ko-KR")).get(ids.englishOnly)], ["소고기 쌀국수", "Banh mi"]);
    assert.deepEqual([(await names("vi-VN")).get(ids.korean), (await names("vi-VN")).get(ids.englishOnly)], ["Phở bò", "Bánh mì"]);
  });
});
