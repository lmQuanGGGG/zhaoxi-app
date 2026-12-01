// A dish renamed in the language it is written in must not keep the name of the previous dish in
// the other languages; polishing one translation must leave the other languages alone.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { translateServiceFields } from "../lib/services/auto-translate";
import {
  planTranslationUpdate, serviceSourceLocale, sourceLocaleOfNewService, syncedTranslationWrites, type StoredTranslation,
} from "../lib/services/service-translation-sync";

// TASTING-A11 as production had it: the Vietnamese row is renamed below from the wrap to a sauce.
const stored: StoredTranslation[] = [
  { locale: "vi-VN", name: "A11 · Bánh Cuốn Gà Mexico", summary: "Burger", description: "Burger" },
  { locale: "en-US", name: "A11 · Mexican chicken roll", summary: "Burger", description: "Burger" },
  { locale: "zh-CN", name: "A11 · 墨西哥鸡肉卷", summary: "汉堡", description: "这款鸡肉卷每天现做。" },
  { locale: "zh-TW", name: "A11 · 墨西哥雞肉卷", summary: "漢堡", description: "A11 · 墨西哥雞肉卷" },
];
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test("renaming the source language marks the other three languages stale", () => {
  const plan = planTranslationUpdate({ stored, sourceLocale: "vi-VN", submitted: { "vi-VN": { name: " S01 · Sốt Chua Ngọt ", summary: "Sốt & Topping" } } });
  assert.deepEqual(plan.source, { locale: "vi-VN", changed: { name: "S01 · Sốt Chua Ngọt", summary: "Sốt & Topping" } });
  assert.deepEqual(plan.staleLocales, ["zh-CN", "zh-TW", "en-US"]);
  // The stored description only repeated the old group, so it follows the new summary.
  assert.deepEqual(plan.writes, [{ locale: "vi-VN", name: "S01 · Sốt Chua Ngọt", summary: "Sốt & Topping", description: "Sốt & Topping" }]);
});

test("the stale languages take the translated text; a written description is kept", () => {
  const plan = planTranslationUpdate({ stored, sourceLocale: "vi-VN", submitted: { "vi-VN": { name: "S01 · Sốt Chua Ngọt", summary: "Sốt & Topping" } } });
  const writes = syncedTranslationWrites({ stored, plan, translated: {
    "en-US": { name: "S01 · Sweet & Sour Sauce", summary: "Sauces & Toppings" },
    "zh-CN": { name: "S01 · 酸甜酱", summary: "酱料与加料" },
    "zh-TW": { name: "S01 · 酸甜醬", summary: "醬料與加料" },
  } });
  assert.deepEqual(writes, [
    { locale: "zh-CN", name: "S01 · 酸甜酱", summary: "酱料与加料", description: undefined },
    { locale: "zh-TW", name: "S01 · 酸甜醬", summary: "醬料與加料", description: "S01 · 酸甜醬" },
    { locale: "en-US", name: "S01 · Sweet & Sour Sauce", summary: "Sauces & Toppings", description: "Sauces & Toppings" },
  ]);
});

test("only the summary changed: names stay, summaries follow", () => {
  const plan = planTranslationUpdate({ stored, sourceLocale: "vi-VN", submitted: { "vi-VN": { name: "A11 · Bánh Cuốn Gà Mexico", summary: "Size L 50K" } } });
  assert.deepEqual(plan.source?.changed, { summary: "Size L 50K" });
  const writes = syncedTranslationWrites({ stored, plan, translated: { "en-US": { summary: "Size L 50K" } } });
  assert.deepEqual(writes, [{ locale: "en-US", name: "A11 · Mexican chicken roll", summary: "Size L 50K", description: "Size L 50K" }]);
});

test("polishing a translation changes that language only", () => {
  const plan = planTranslationUpdate({ stored, sourceLocale: "vi-VN", submitted: { "en-US": { name: "A11 · Mexican Chicken Wrap", summary: "Burger" } } });
  assert.equal(plan.source, null);
  assert.deepEqual(plan.staleLocales, []);
  assert.deepEqual(plan.writes, [{ locale: "en-US", name: "A11 · Mexican Chicken Wrap", summary: "Burger", description: undefined }]);
});

test("spacing and capitals are not a rename; a request with all four languages translates nothing", () => {
  const same = planTranslationUpdate({ stored, sourceLocale: "vi-VN", submitted: { "vi-VN": { name: "a11 ·  bánh cuốn gà mexico", summary: "Burger" } } });
  assert.equal(same.source, null);
  const all = planTranslationUpdate({ stored, sourceLocale: "vi-VN", submitted: {
    "vi-VN": { name: "S01 · Sốt Chua Ngọt" }, "en-US": { name: "S01 · Sweet & Sour Sauce" }, "zh-CN": { name: "S01 · 酸甜酱" }, "zh-TW": { name: "S01 · 酸甜醬" },
  } });
  assert.equal(all.source?.locale, "vi-VN");
  assert.deepEqual(all.staleLocales, []);
});

test("the source language comes from the service, Vietnamese when it was never recorded", () => {
  assert.equal(serviceSourceLocale({}), "vi-VN");
  assert.equal(serviceSourceLocale(null), "vi-VN");
  assert.equal(serviceSourceLocale({ sourceLocale: "zh-CN" }), "zh-CN");
  assert.equal(serviceSourceLocale({ sourceLocale: "ko-KR" }), "vi-VN");
  assert.equal(sourceLocaleOfNewService({ "zh-TW": { name: "珍珠奶茶" } }), "zh-TW");
  assert.equal(sourceLocaleOfNewService({ "zh-TW": { name: "珍珠奶茶" }, "en-US": { name: "Bubble tea" } }), null);
  const chinese = planTranslationUpdate({ stored, sourceLocale: "zh-CN", submitted: { "vi-VN": { name: "S01 · Sốt Chua Ngọt" } } });
  assert.equal(chinese.source, null);
});

test("a quota warning from the translation service is never stored as a name", async () => {
  const asked: string[] = [];
  const answer = (body: object) => (async (input: RequestInfo | URL) => { asked.push(new URL(String(input)).searchParams.get("langpair") || ""); return new Response(JSON.stringify(body)); }) as typeof fetch;
  globalThis.fetch = answer({ responseStatus: 429, quotaFinished: true, responseData: { translatedText: "MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY." } });
  assert.deepEqual(await translateServiceFields({ name: "Sốt Chua Ngọt" }, "vi-VN", ["en-US"]), { "en-US": { name: "Sốt Chua Ngọt" } });
  globalThis.fetch = answer({ responseStatus: 200, quotaFinished: false, responseData: { translatedText: "Sweet and sour sauce" } });
  assert.deepEqual(await translateServiceFields({ name: "Sốt Chua Ngọt", summary: "" }, "vi-VN", ["en-US", "vi-VN"]), { "en-US": { name: "Sweet and sour sauce", summary: "" } });
  assert.deepEqual(asked, ["vi|en-US", "vi|en-US"]);
});
