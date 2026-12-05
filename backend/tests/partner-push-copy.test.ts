import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pickPartnerPushTargets, storeAlertTitle, type PartnerPushDeviceRow } from "@/lib/services/partner-mobile-push-targets";
import type { PartnerOrderKind } from "@/lib/services/partner-order-presentation";
import {
  PARTNER_PUSH_LANGUAGES,
  newOrderPushBody,
  newOrderPushTitle,
  partnerPushLanguageFromRequest,
  partnerPushLanguageOfDevice,
  paymentReportedPushTitle,
  titlesByLanguage,
  type PartnerPushLanguage,
} from "@/lib/services/partner-push-copy";

const KINDS: PartnerOrderKind[] = ["food_delivery", "housing_inquiry", "travel_booking", "service_booking"];

describe("partnerPushLanguageFromRequest", () => {
  it("keeps the four languages the Partner app has", () => {
    for (const language of PARTNER_PUSH_LANGUAGES) assert.equal(partnerPushLanguageFromRequest(language), language);
  });

  it("reads a locale tag by its language", () => {
    assert.equal(partnerPushLanguageFromRequest("ko-KR"), "ko");
    assert.equal(partnerPushLanguageFromRequest("zh-TW"), "zh");
    assert.equal(partnerPushLanguageFromRequest("zh_CN"), "zh");
    assert.equal(partnerPushLanguageFromRequest(" VI "), "vi");
  });

  it("a registration without a language says nothing, so the device keeps what it has", () => {
    assert.equal(partnerPushLanguageFromRequest(undefined), undefined);
    assert.equal(partnerPushLanguageFromRequest(null), undefined);
    assert.equal(partnerPushLanguageFromRequest(""), undefined);
  });

  it("a language the backend does not know reads English", () => {
    assert.equal(partnerPushLanguageFromRequest("ja"), "en");
    assert.equal(partnerPushLanguageFromRequest("fr-FR"), "en");
    assert.equal(partnerPushLanguageFromRequest(42), "en");
    assert.equal(partnerPushLanguageFromRequest({ code: "ko" }), "en");
  });
});

describe("partnerPushLanguageOfDevice", () => {
  it("a device row without a known language reads Vietnamese, as before the column existed", () => {
    assert.equal(partnerPushLanguageOfDevice(undefined), "vi");
    assert.equal(partnerPushLanguageOfDevice(null), "vi");
    assert.equal(partnerPushLanguageOfDevice(""), "vi");
    assert.equal(partnerPushLanguageOfDevice("ja"), "vi");
    assert.equal(partnerPushLanguageOfDevice("ko"), "ko");
  });
});

describe("store alert titles", () => {
  it("Vietnamese titles are the ones sent before devices had a language", () => {
    assert.equal(newOrderPushTitle("food_delivery", "vi"), "🔔 Có đơn hàng mới");
    assert.equal(newOrderPushTitle("housing_inquiry", "vi"), "🏠 Có yêu cầu thuê nhà mới");
    assert.equal(newOrderPushTitle("travel_booking", "vi"), "🧭 Có yêu cầu đặt tour mới");
    assert.equal(newOrderPushTitle("service_booking", "vi"), "🔔 Có đơn dịch vụ mới");
    assert.equal(paymentReportedPushTitle("vi"), "💳 Khách đã báo chuyển khoản");
  });

  it("names the kind of order in each language", () => {
    assert.equal(newOrderPushTitle("food_delivery", "en"), "🔔 New order");
    assert.match(newOrderPushTitle("housing_inquiry", "en"), /rental/);
    assert.match(newOrderPushTitle("travel_booking", "en"), /tour/);
    assert.match(newOrderPushTitle("service_booking", "en"), /service/);
    assert.equal(newOrderPushTitle("food_delivery", "zh"), "🔔 有新订单");
    assert.match(newOrderPushTitle("housing_inquiry", "zh"), /租房/);
    assert.equal(newOrderPushTitle("food_delivery", "ko"), "🔔 새 주문이 들어왔어요");
    assert.match(newOrderPushTitle("travel_booking", "ko"), /투어/);
    assert.match(paymentReportedPushTitle("en"), /bank transfer/);
    assert.match(paymentReportedPushTitle("zh"), /转账/);
    assert.match(paymentReportedPushTitle("ko"), /계좌이체/);
  });

  it("every language has its own title for every alert, starting with an emoji the store name goes after", () => {
    const leadingEmoji = /^\p{Extended_Pictographic}️? \S/u;
    for (const kind of KINDS) {
      const titles = PARTNER_PUSH_LANGUAGES.map((language) => newOrderPushTitle(kind, language));
      assert.equal(new Set(titles).size, PARTNER_PUSH_LANGUAGES.length, kind);
      for (const title of titles) assert.match(title, leadingEmoji, title);
    }
    const payment = PARTNER_PUSH_LANGUAGES.map(paymentReportedPushTitle);
    assert.equal(new Set(payment).size, PARTNER_PUSH_LANGUAGES.length);
    for (const title of payment) assert.match(title, leadingEmoji, title);
  });

  it("the store name is added the same way in every language", () => {
    assert.equal(storeAlertTitle("Lẩu bò", newOrderPushTitle("food_delivery", "ko")), "🔔 Lẩu bò · 새 주문이 들어왔어요");
    assert.equal(storeAlertTitle("Lẩu bò", newOrderPushTitle("housing_inquiry", "en")), "🏠 Lẩu bò · New rental inquiry");
    assert.equal(storeAlertTitle("Lẩu bò", paymentReportedPushTitle("zh")), "💳 Lẩu bò · 客户已通知转账");
    assert.equal(storeAlertTitle("", paymentReportedPushTitle("ko")), "💳 고객이 계좌이체 완료를 알렸어요");
  });
});

describe("titles per device", () => {
  const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 8, minute));
  const row = (id: string, language: string | null | undefined, minute: number): PartnerPushDeviceRow => ({ id, token: `T-${id}`, deviceId: null, updatedAt: at(minute), language });

  it("each device gets the title of the language it registered with; old devices stay Vietnamese", () => {
    const targets = pickPartnerPushTargets([row("old", undefined, 1), row("blank", "", 2), row("en", "en", 3), row("zh", "zh", 4), row("ko", "ko", 5), row("ko2", "ko", 6), row("vi", "vi", 7)]);
    const languageOf = Object.fromEntries(targets.map((target) => [target.id, target.language]));
    assert.deepEqual(languageOf, { old: "vi", blank: "vi", en: "en", zh: "zh", ko: "ko", ko2: "ko", vi: "vi" });

    const built: PartnerPushLanguage[] = [];
    const titles = titlesByLanguage(targets.map((target) => target.language), (language) => {
      built.push(language);
      return storeAlertTitle("Lẩu bò", newOrderPushTitle("food_delivery", language));
    });
    assert.deepEqual([...built].sort(), ["en", "ko", "vi", "zh"], "one title per language, however many devices share it");
    const titleOf = Object.fromEntries(targets.map((target) => [target.id, titles.get(target.language)]));
    assert.deepEqual(titleOf, {
      old: "🔔 Lẩu bò · Có đơn hàng mới",
      blank: "🔔 Lẩu bò · Có đơn hàng mới",
      vi: "🔔 Lẩu bò · Có đơn hàng mới",
      en: "🔔 Lẩu bò · New order",
      zh: "🔔 Lẩu bò · 有新订单",
      ko: "🔔 Lẩu bò · 새 주문이 들어왔어요",
      ko2: "🔔 Lẩu bò · 새 주문이 들어왔어요",
    });
  });
});

describe("newOrderPushBody", () => {
  const order = { requestCode: "ZX-20261205-ABCD1234", customerName: "Kim" };
  it("is the order code and the customer, the same in every language", () => {
    for (const language of PARTNER_PUSH_LANGUAGES) assert.equal(newOrderPushBody(order, language), "ZX-20261205-ABCD1234 · Kim");
  });
  it("marks a reported bank transfer in the language of the device", () => {
    const reported = { ...order, transferReported: true };
    assert.equal(newOrderPushBody(reported, "vi"), "ZX-20261205-ABCD1234 · Kim (Đã báo CK)");
    assert.equal(newOrderPushBody(reported, "ko"), "ZX-20261205-ABCD1234 · Kim (이체 완료 알림)");
    assert.equal(new Set(PARTNER_PUSH_LANGUAGES.map((language) => newOrderPushBody(reported, language))).size, PARTNER_PUSH_LANGUAGES.length);
  });
});
