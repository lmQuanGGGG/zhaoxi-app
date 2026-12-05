import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clampZaloMinutes,
  isZaloFallbackDue,
  normalizeZaloPhone,
  supportLocale,
  supportSubject,
  waitingTurnAfterCustomerMessage,
  zaloFallbackCopy,
  zaloFallbackDueAt,
  zaloUrl,
} from "../lib/services/support-chat-rules";

const on = { chatEnabled: true, zaloFallbackEnabled: true, zaloFallbackMinutes: 15 };
const t0 = new Date("2026-12-05T08:00:00Z");
const at = (minutes: number) => new Date(t0.getTime() + minutes * 60_000);

describe("Zalo number", () => {
  it("accepts the ways people write a Vietnamese mobile number", () => {
    for (const input of ["0961499943", "0961 499 943", "0961.499.943", "+84 961 499 943", "84961499943", "(0961) 499-943"]) {
      assert.equal(normalizeZaloPhone(input), "0961499943", input);
    }
  });

  it("rejects what is not a phone number", () => {
    for (const input of ["", "abc", "12345", "0961499943999", "zalo.me/0961499943", null, undefined]) {
      assert.equal(normalizeZaloPhone(input), null, String(input));
    }
  });

  it("links to zalo.me", () => {
    assert.equal(zaloUrl("0961499943"), "https://zalo.me/0961499943");
  });

  it("keeps the wait between 1 minute and 24 hours", () => {
    assert.equal(clampZaloMinutes(15), 15);
    assert.equal(clampZaloMinutes("30"), 30);
    assert.equal(clampZaloMinutes(0), 1);
    assert.equal(clampZaloMinutes(100000), 1440);
    assert.equal(clampZaloMinutes("x"), 15);
  });

  it("writes the fallback in every app language with the formatted number", () => {
    for (const locale of ["vi-VN", "en-US", "zh-CN", "zh-TW", "ko-KR"] as const) {
      const copy = zaloFallbackCopy(locale, "0961499943", 15);
      assert.match(copy.body, /0961 499 943/, locale);
      assert.match(copy.body, /15/, locale);
      assert.ok(copy.title.includes("Zalo"), locale);
    }
    assert.equal(supportLocale("ko"), "ko-KR");
    assert.equal(supportLocale("zh-Hant-TW"), "zh-TW");
    assert.equal(supportLocale("fr-FR"), "vi-VN");
  });
});

describe("15-minute rule", () => {
  const waiting = { status: "open", awaitingReplySince: t0, zaloFallbackSentAt: null };

  it("is due exactly when the wait has passed, not before", () => {
    assert.equal(zaloFallbackDueAt(waiting, on)?.toISOString(), at(15).toISOString());
    assert.equal(isZaloFallbackDue(waiting, on, at(14.9)), false);
    assert.equal(isZaloFallbackDue(waiting, on, at(15)), true);
    assert.equal(isZaloFallbackDue(waiting, on, at(60)), true);
  });

  it("follows the configured wait", () => {
    assert.equal(isZaloFallbackDue(waiting, { ...on, zaloFallbackMinutes: 30 }, at(20)), false);
    assert.equal(isZaloFallbackDue(waiting, { ...on, zaloFallbackMinutes: 5 }, at(5)), true);
  });

  it("is sent once per waiting turn", () => {
    assert.equal(isZaloFallbackDue({ ...waiting, zaloFallbackSentAt: at(15) }, on, at(120)), false);
  });

  it("never fires without a waiting customer, on a closed thread, or when switched off", () => {
    assert.equal(isZaloFallbackDue({ ...waiting, awaitingReplySince: null }, on, at(60)), false);
    assert.equal(isZaloFallbackDue({ ...waiting, status: "resolved" }, on, at(60)), false);
    assert.equal(isZaloFallbackDue(waiting, { ...on, zaloFallbackEnabled: false }, at(60)), false);
    assert.equal(isZaloFallbackDue(waiting, { ...on, chatEnabled: false }, at(60)), false);
  });

  it("a second customer message keeps the turn and its sent fallback", () => {
    assert.deepEqual(waitingTurnAfterCustomerMessage(waiting, at(10)), { awaitingReplySince: t0, zaloFallbackSentAt: null });
    assert.deepEqual(waitingTurnAfterCustomerMessage({ ...waiting, zaloFallbackSentAt: at(15) }, at(20)), { awaitingReplySince: t0, zaloFallbackSentAt: at(15) });
  });

  it("after staff answered (turn ended) or on a closed thread, the next message starts a fresh turn", () => {
    assert.deepEqual(waitingTurnAfterCustomerMessage({ status: "open", awaitingReplySince: null, zaloFallbackSentAt: null }, at(30)), { awaitingReplySince: at(30), zaloFallbackSentAt: null });
    assert.deepEqual(waitingTurnAfterCustomerMessage({ status: "resolved", awaitingReplySince: t0, zaloFallbackSentAt: at(15) }, at(30)), { awaitingReplySince: at(30), zaloFallbackSentAt: null });
  });
});

describe("thread subject", () => {
  it("uses the typed subject, else topic + order code, else the first line", () => {
    assert.equal(supportSubject({ subject: "Mã ZX-1", topic: "order", message: "a", locale: "vi-VN" }), "Mã ZX-1");
    assert.equal(supportSubject({ topic: "payment", requestCode: "ZX-42", message: "a", locale: "vi-VN" }), "Thanh toán · ZX-42");
    assert.equal(supportSubject({ topic: "other", message: "Dòng đầu\nDòng hai", locale: "vi-VN" }), "Dòng đầu");
    assert.equal(supportSubject({ topic: "app", message: "", locale: "en-US" }), "App problem");
  });
});
