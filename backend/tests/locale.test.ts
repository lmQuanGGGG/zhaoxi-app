import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeLocale, withLocaleFallback } from "../lib/locale";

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
