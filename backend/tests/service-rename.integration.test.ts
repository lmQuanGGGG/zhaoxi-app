// PATCH /api/services/[id] keeps the four languages of a dish on the same dish when the partner
// renames it, and migrations/0016_menu_translations_follow_vietnamese.sql repairs the rows that
// were renamed before that. The translation service is stubbed: nothing leaves the machine.
// Runs only against a throwaway local Postgres: TEST_DATABASE_URL=postgres://...@localhost:PORT/db
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after as afterAll, before, beforeEach, describe, it } from "node:test";

const testUrl = process.env.TEST_DATABASE_URL || "";
const isLocal = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(testUrl);
if (isLocal) {
  process.env.DATABASE_URL = testUrl;
  delete process.env.POSTGRES_URL;
}

type Json = Record<string, unknown>;
type Row = { name: string; summary: string | null; description: string | null };

describe("a renamed dish names the same dish in every language", { skip: isLocal ? false : "set TEST_DATABASE_URL to a local Postgres" }, () => {
  const realFetch = globalThis.fetch;
  const runId = crypto.randomUUID().slice(0, 8);
  const migration = readFileSync(new URL("../migrations/0016_menu_translations_follow_vietnamese.sql", import.meta.url), "utf8");
  const translationCalls: string[] = [];
  let sql: import("postgres").Sql;
  let partnerToken = "";
  let orgId = "";
  let serviceId = "";

  const call = (method: string, url: string, body: Json) =>
    new Request(`http://localhost${url}`, { method, headers: { authorization: `Bearer ${partnerToken}`, "content-type": "application/json" }, body: JSON.stringify(body) });
  const patch = async (id: string, body: Json) => {
    const { PATCH } = await import("@/app/api/services/[id]/route");
    const response = await PATCH(call("PATCH", `/api/services/${id}`, body), { params: Promise.resolve({ id }) });
    assert.equal(response.status, 200);
    return ((await response.json()) as { data: { metadata: Json; priceFrom: string } }).data;
  };
  const rows = async (id: string) => {
    const found = await sql<(Row & { locale: string })[]>`select locale, name, summary, description from service_translations where service_id = ${id}`;
    return Object.fromEntries(found.map(({ locale, ...row }) => [locale, row])) as Record<string, Row>;
  };
  async function listedService(code: string, translations: Record<string, Row>, metadata: Json = {}) {
    await sql`insert into services (module_id, code, metadata) select id, ${code}, ${sql.json(metadata as never)} from modules where code = 'food'
      on conflict (code) do update set metadata = excluded.metadata`;
    const [service] = await sql`select id from services where code = ${code}`;
    await sql`delete from service_translations where service_id = ${service.id}`;
    for (const [locale, row] of Object.entries(translations)) {
      await sql`insert into service_translations (service_id, locale, name, summary, description) values (${service.id}, ${locale}, ${row.name}, ${row.summary}, ${row.description})`;
    }
    return service.id as string;
  }

  before(async () => {
    // MyMemory stand-in: "<target language>: <text>", so a test can see what was translated from what.
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.hostname !== "api.mymemory.translated.net") return realFetch(input, init);
      const [, target] = (url.searchParams.get("langpair") || "").split("|");
      translationCalls.push(`${target}: ${url.searchParams.get("q")}`);
      return new Response(JSON.stringify({ responseStatus: 200, responseData: { translatedText: `${target}: ${url.searchParams.get("q")}` } }));
    }) as typeof fetch;

    const postgres = (await import("postgres")).default;
    sql = postgres(testUrl, { max: 1, onnotice: () => undefined });
    const { sessionService } = await import("@/lib/services/session-service");
    await sql`insert into languages (code, name, native_name, is_enabled) values ('zh-CN','Chinese','简体中文',true), ('zh-TW','Chinese','繁體中文',true),
      ('vi-VN','Vietnamese','Tiếng Việt',true), ('en-US','English','English',true), ('ko-KR','Korean','한국어',false) on conflict do nothing`;
    await sql`insert into modules (code, route) values ('food', '/food') on conflict (code) do nothing`;
    const [owner] = await sql`insert into users (nickname, phone) values ('Chủ quán', ${"+8493" + runId.replace(/\D/g, "").padEnd(7, "3").slice(0, 7)}) returning id`;
    const [org] = await sql`insert into organizations (code, type, name, status) values (${"ZX-RENAME-" + runId}, 'restaurant', 'Quán test', 'active') returning id`;
    orgId = org.id;
    await sql`insert into organization_members (organization_id, user_id, role, is_active) values (${orgId}, ${owner.id}, 'owner', true)`;
    partnerToken = (await sessionService.issue({ userId: owner.id, role: "partner", organizationId: orgId })).accessToken;
  });

  beforeEach(async () => {
    translationCalls.length = 0;
    // A burger wrap in four languages plus a Korean catalog row, as the menu was seeded.
    const [service] = await sql`insert into services (module_id, organization_id, code, price_from, metadata)
      select id, ${orgId}, ${`rename-${runId}-${crypto.randomUUID().slice(0, 6)}`}, 65000, ${sql.json({ dishCategory: "Burger", imageUrl: "https://example.test/wrap.png" })} from modules where code = 'food' returning id`;
    serviceId = service.id;
    await sql`insert into service_translations (service_id, locale, name, summary, description) values
      (${serviceId}, 'vi-VN', 'A11 · Bánh Cuốn Gà Mexico', 'Burger', 'Burger'),
      (${serviceId}, 'en-US', 'A11 · Mexican chicken roll', 'Burger', 'Burger'),
      (${serviceId}, 'zh-CN', 'A11 · 墨西哥鸡肉卷', '汉堡', '每天现做的鸡肉卷。'),
      (${serviceId}, 'zh-TW', 'A11 · 墨西哥雞肉卷', '漢堡', '漢堡'),
      (${serviceId}, 'ko-KR', 'A11 · 멕시칸 치킨 랩', '버거', '버거')`;
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    await sql?.end();
  });

  it("rewrites the other languages when the Vietnamese name becomes another dish", async () => {
    const updated = await patch(serviceId, { organizationId: orgId, price: 5000, isEnabled: true, translations: { "vi-VN": { name: "S01 · Sốt Chua Ngọt", summary: "Sốt & Topping" } } });
    assert.equal(Number(updated.priceFrom), 5000);
    assert.equal(updated.metadata.imageUrl, "https://example.test/wrap.png");
    assert.deepEqual(await rows(serviceId), {
      "vi-VN": { name: "S01 · Sốt Chua Ngọt", summary: "Sốt & Topping", description: "Sốt & Topping" },
      "en-US": { name: "en-US: S01 · Sốt Chua Ngọt", summary: "en-US: Sốt & Topping", description: "en-US: Sốt & Topping" },
      // A description somebody wrote is not replaced by a machine translation of the group name.
      "zh-CN": { name: "zh-CN: S01 · Sốt Chua Ngọt", summary: "zh-CN: Sốt & Topping", description: "每天现做的鸡肉卷。" },
      "zh-TW": { name: "zh-TW: S01 · Sốt Chua Ngọt", summary: "zh-TW: Sốt & Topping", description: "zh-TW: Sốt & Topping" },
      // The Korean row named the old dish and cannot be rewritten here: it is gone, readers fall back to English.
    });
    assert.equal(translationCalls.length, 6);
  });

  it("keeps the other languages when one translation is polished, and when nothing was renamed", async () => {
    const start = await rows(serviceId);
    await patch(serviceId, { organizationId: orgId, isEnabled: true, translations: { "en-US": { name: "A11 · Mexican Chicken Wrap", summary: "Burgers" } } });
    await patch(serviceId, { organizationId: orgId, price: 70000, isEnabled: true, translations: { "vi-VN": { name: "A11 · Bánh Cuốn Gà Mexico", summary: "Burger" } } });
    await patch(serviceId, { organizationId: orgId, isEnabled: true, metadata: { isAvailable: false } });
    assert.deepEqual(await rows(serviceId), { ...start, "en-US": { name: "A11 · Mexican Chicken Wrap", summary: "Burgers", description: "Burgers" } });
    assert.deepEqual(translationCalls, []);
  });

  it("follows the language a service was created in", async () => {
    const { POST } = await import("@/app/api/services/route");
    const response = await POST(call("POST", "/api/services", { organizationId: orgId, moduleCode: "food", price: 45000, autoTranslate: true,
      metadata: { emoji: "🍽️" }, translations: { "zh-CN": { name: "珍珠奶茶", summary: "奶茶", description: "奶茶" } } }));
    assert.equal(response.status, 201);
    const created = ((await response.json()) as { data: { id: string; metadata: Json } }).data;
    assert.deepEqual(created.metadata, { sourceLocale: "zh-CN", emoji: "🍽️" });
    assert.equal((await rows(created.id))["vi-VN"].name, "vi: 珍珠奶茶");
    // Vietnamese is a translation of this item: correcting it must not touch the Chinese original.
    await patch(created.id, { organizationId: orgId, isEnabled: true, translations: { "vi-VN": { name: "Trà sữa trân châu" } } });
    assert.equal((await rows(created.id))["zh-CN"].name, "珍珠奶茶");
    await patch(created.id, { organizationId: orgId, isEnabled: true, translations: { "zh-CN": { name: "芒果冰沙" } } });
    const after = await rows(created.id);
    assert.equal(after["vi-VN"].name, "vi: 芒果冰沙");
    assert.equal(after["en-US"].name, "en-US: 芒果冰沙");
  });

  it("migration 0016 rewrites the listed rows once and skips a dish renamed since", async () => {
    const wrap = { name: "A11 · Mexican chicken roll", summary: "Burger", description: "Burger" };
    const sauce = await listedService("TASTING-A11", { "vi-VN": { name: "S01 · Sốt Chua Ngọt", summary: "Sốt & Topping", description: "Burger" }, "en-US": wrap, "ko-KR": { name: "S01 · 새콤달콤 소스", summary: null, description: null } }, { dishCategory: "Burger", isAvailable: true });
    const renamed = await listedService("TASTING-A12", { "vi-VN": { name: "D9 · Nước Cam", summary: "Nước Thêm", description: null }, "en-US": wrap }, { dishCategory: "Burger" });
    await sql.unsafe(migration);
    assert.deepEqual(await rows(sauce), {
      "vi-VN": { name: "S01 · Sốt Chua Ngọt", summary: "Sốt & Topping", description: "Burger" },
      "en-US": { name: "S01 · Sweet & Sour Sauce", summary: "Sauces & Toppings", description: "Sauces & Toppings" },
      "zh-CN": { name: "S01 · 酸甜酱", summary: "酱料与加料", description: "酱料与加料" },
      "zh-TW": { name: "S01 · 酸甜醬", summary: "醬料與加料", description: "醬料與加料" },
      "ko-KR": { name: "S01 · 새콤달콤 소스", summary: null, description: null },
    });
    const [service] = await sql`select metadata from services where id = ${sauce}`;
    assert.deepEqual(service.metadata, { dishCategory: "Sốt & Topping", isAvailable: true });
    assert.deepEqual(await rows(renamed), { "vi-VN": { name: "D9 · Nước Cam", summary: "Nước Thêm", description: null }, "en-US": wrap });
    assert.equal((await sql`select metadata from services where id = ${renamed}`)[0].metadata.dishCategory, "Burger");
    // A second run finds every row already as the migration writes it.
    const snapshot = async () => JSON.stringify(await sql`select s.code, s.metadata, s.updated_at, t.locale, t.name, t.summary, t.description, t.xmin::text as version
      from services s join service_translations t on t.service_id = s.id where s.id in (${sauce}, ${renamed}) order by s.code, t.locale`);
    const applied = await snapshot();
    await sql.unsafe(migration);
    assert.equal(await snapshot(), applied);
  });
});
