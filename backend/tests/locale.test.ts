import assert from "node:assert/strict";
import { test } from "node:test";
import { contentLocaleFallback, contentLocaleFromRequest, isContentOnlyLocale, localeFromRequest, normalizeContentLocale, normalizeLocale, SUPPORTED_LOCALES, withLocaleFallback } from "../lib/locale";
import { localizedName, pickTranslation } from "../lib/services/catalog-translation";

test("Korean from the customer app is served in English", () => {
  assert.equal(normalizeLocale("ko-KR"), "en-US");
  assert.equal(normalizeLocale("ko"), "en-US");
  assert.equal(withLocaleFallback("ko-KR"), "en-US");
});

test("supported and unknown locales keep their behaviour", () => {
  assert.equal(normalizeLocale("vi-VN"), "vi-VN");
  assert.equal(normalizeLocale("zh-HK"), "zh-TW");
  assert.equal(normalizeLocale("fr-FR"), "zh-CN");
  assert.equal(normalizeLocale(null), "zh-CN");
  assert.equal(withLocaleFallback("zh-TW"), "zh-TW");
  assert.equal(withLocaleFallback("fr-FR"), "fr-FR");
});

test("Korean is a content locale for catalog names only", () => {
  assert.equal(normalizeContentLocale("ko-KR"), "ko-KR");
  assert.equal(normalizeContentLocale("ko"), "ko-KR");
  assert.equal(normalizeContentLocale("KO_kr"), "ko-KR");
  assert.equal(contentLocaleFallback("ko-KR"), "en-US");
  assert.equal(isContentOnlyLocale("ko-KR"), true);
  assert.deepEqual([...SUPPORTED_LOCALES], ["zh-CN", "zh-TW", "vi-VN", "en-US"]);
  for (const locale of SUPPORTED_LOCALES) {
    assert.equal(normalizeContentLocale(locale), locale);
    assert.equal(contentLocaleFallback(locale), locale);
    assert.equal(isContentOnlyLocale(locale), false);
  }
  assert.equal(normalizeContentLocale("fr-FR"), "zh-CN");
  assert.equal(normalizeContentLocale(null), "zh-CN");
  assert.equal(isContentOnlyLocale("fr-FR"), false);
});

test("a request asks for Korean names with ?locale or Accept-Language, and for nothing else", () => {
  const korean = new Request("http://localhost/api/modules?locale=ko-KR");
  assert.equal(contentLocaleFromRequest(korean), "ko-KR");
  assert.equal(localeFromRequest(korean), "en-US");
  const header = new Request("http://localhost/api/modules", { headers: { "accept-language": "ko-KR,ko;q=0.9,en;q=0.8" } });
  assert.equal(contentLocaleFromRequest(header), "ko-KR");
  assert.equal(contentLocaleFromRequest(new Request("http://localhost/api/modules?locale=vi-VN", { headers: { "accept-language": "ko-KR" } })), "vi-VN");
  assert.equal(contentLocaleFromRequest(new Request("http://localhost/api/modules")), "zh-CN");
});

test("a partner's localized name falls back to English for Korean only", () => {
  const names = { "en-US": "Test kitchen", "zh-CN": "测试厨房" };
  assert.equal(localizedName(names, "ko-KR"), "Test kitchen");
  assert.equal(localizedName({ ...names, "ko-KR": "테스트 키친" }, "ko-KR"), "테스트 키친");
  assert.equal(localizedName(names, "zh-CN"), "测试厨房");
  assert.equal(localizedName(names, "vi-VN"), undefined);
  assert.equal(localizedName(undefined, "ko-KR"), undefined);
});

test("translation rows already in memory are picked with the same fallback", () => {
  const rows = [{ locale: "vi-VN", name: "Phở bò" }, { locale: "en-US", name: "Beef pho" }];
  assert.equal(pickTranslation(rows, "ko-KR")?.name, "Beef pho");
  assert.equal(pickTranslation([...rows, { locale: "ko-KR", name: "소고기 쌀국수" }], "ko-KR")?.name, "소고기 쌀국수");
  assert.equal(pickTranslation(rows, "vi-VN")?.name, "Phở bò");
  // A supported locale never borrows another one's row; callers keep their own last resort.
  assert.equal(pickTranslation(rows, "zh-CN"), undefined);
  assert.equal(pickTranslation([{ locale: "vi-VN", name: "Chè" }], "ko-KR"), undefined);
});
