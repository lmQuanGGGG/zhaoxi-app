// Wording of the store alerts the backend writes itself (new order, payment reported), in the language each
// partner device registered with (`partner_mobile_push_devices.language`). Same four languages and the same
// wording as the Partner app (`frontend/apps/partner-mobile/src/i18n.ts`, `push.newOrder`), so the push and
// the app's own local alert read alike. The order-chat push has no wording of its own (customer name · order code).

import type { PartnerOrderKind } from "@/lib/services/partner-order-presentation";

export const PARTNER_PUSH_LANGUAGES = ["vi", "en", "zh", "ko"] as const;
export type PartnerPushLanguage = (typeof PARTNER_PUSH_LANGUAGES)[number];

/** Devices that never said which language they show: app versions before this field, and the ZhaoXi host. */
export const DEFAULT_PARTNER_PUSH_LANGUAGE: PartnerPushLanguage = "vi";

const isLanguage = (value: string): value is PartnerPushLanguage => (PARTNER_PUSH_LANGUAGES as readonly string[]).includes(value);

/**
 * Language sent with a registration (`language` of `POST /api/partner-push/mobile`).
 * Missing → `undefined`: the caller keeps what the device already has (Vietnamese for a new row).
 * A locale tag counts by its language (`ko-KR` → `ko`, `zh-TW` → `zh`).
 * Anything else (a language the app adds before the backend does) → English, as the app itself falls back.
 */
export function partnerPushLanguageFromRequest(value: unknown): PartnerPushLanguage | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const code = typeof value === "string" ? value.trim().toLowerCase().split(/[-_]/)[0] : "";
  return isLanguage(code) ? code : "en";
}

/** Language of a stored device row; an empty or unknown value reads Vietnamese, as before the column existed. */
export function partnerPushLanguageOfDevice(value: string | null | undefined): PartnerPushLanguage {
  return value && isLanguage(value) ? value : DEFAULT_PARTNER_PUSH_LANGUAGE;
}

const NEW_ORDER: Record<PartnerPushLanguage, Record<PartnerOrderKind, string>> = {
  vi: { food_delivery: "🔔 Có đơn hàng mới", housing_inquiry: "🏠 Có yêu cầu thuê nhà mới", travel_booking: "🧭 Có yêu cầu đặt tour mới", service_booking: "🔔 Có đơn dịch vụ mới" },
  en: { food_delivery: "🔔 New order", housing_inquiry: "🏠 New rental inquiry", travel_booking: "🧭 New tour booking request", service_booking: "🔔 New service order" },
  zh: { food_delivery: "🔔 有新订单", housing_inquiry: "🏠 有新的租房意向", travel_booking: "🧭 有新的旅游预订", service_booking: "🔔 有新的服务订单" },
  ko: { food_delivery: "🔔 새 주문이 들어왔어요", housing_inquiry: "🏠 새 임대 문의가 들어왔어요", travel_booking: "🧭 새 투어 예약 요청이 들어왔어요", service_booking: "🔔 새 서비스 주문이 들어왔어요" },
};

const PAYMENT_REPORTED: Record<PartnerPushLanguage, string> = {
  vi: "💳 Khách đã báo chuyển khoản",
  en: "💳 Customer reported a bank transfer",
  zh: "💳 客户已通知转账",
  ko: "💳 고객이 계좌이체 완료를 알렸어요",
};

const TRANSFER_REPORTED: Record<PartnerPushLanguage, string> = {
  vi: "Đã báo CK",
  en: "transfer reported",
  zh: "已通知转账",
  ko: "이체 완료 알림",
};

/** Body of the "new order" alert: order code and customer, marked when the customer already reported a bank transfer. */
export function newOrderPushBody(order: { requestCode: string; customerName: string; transferReported?: boolean }, language: PartnerPushLanguage): string {
  return `${order.requestCode} · ${order.customerName}${order.transferReported ? ` (${TRANSFER_REPORTED[language]})` : ""}`;
}

/** Title of the "new order" alert, before the store name is added (`storeAlertTitle`). */
export function newOrderPushTitle(kind: PartnerOrderKind, language: PartnerPushLanguage): string {
  return NEW_ORDER[language][kind];
}

/** Title of the "customer reported a bank transfer" alert, before the store name is added. */
export function paymentReportedPushTitle(language: PartnerPushLanguage): string {
  return PAYMENT_REPORTED[language];
}

/** One title per language in use, built once however many devices share it. */
export function titlesByLanguage(languages: Iterable<PartnerPushLanguage>, title: (language: PartnerPushLanguage) => string) {
  const titles = new Map<PartnerPushLanguage, string>();
  for (const language of languages) if (!titles.has(language)) titles.set(language, title(language));
  return titles;
}
