// Pure rules of the ZhaoXi support chat, kept apart from the database so they are unit-tested
// (tests/support-chat-rules.test.ts) and shared by the service, the cron route and the admin page.

export const SUPPORT_MINIAPP_ID = "zhaoxi.support";
export const DEFAULT_ZALO_PHONE = "0961499943";
export const DEFAULT_ZALO_MINUTES = 15;
export const MIN_ZALO_MINUTES = 1;
export const MAX_ZALO_MINUTES = 24 * 60;

// "emergency" comes from the app's Emergency help screen: the thread is marked urgent and listed first for staff.
export const SUPPORT_TOPICS = ["emergency", "order", "payment", "delivery", "account", "app", "other"] as const;
export type SupportTopic = (typeof SUPPORT_TOPICS)[number];

export type SupportLocale = "vi-VN" | "en-US" | "zh-CN" | "zh-TW" | "ko-KR";
const LOCALES: readonly SupportLocale[] = ["vi-VN", "en-US", "zh-CN", "zh-TW", "ko-KR"];

export function supportLocale(value?: string | null): SupportLocale {
  const raw = String(value || "");
  const exact = LOCALES.find((locale) => locale.toLowerCase() === raw.toLowerCase());
  if (exact) return exact;
  const lower = raw.toLowerCase();
  if (lower.startsWith("zh-tw") || lower.startsWith("zh-hk") || lower.startsWith("zh-hant")) return "zh-TW";
  if (lower.startsWith("zh")) return "zh-CN";
  if (lower.startsWith("en")) return "en-US";
  if (lower.startsWith("ko")) return "ko-KR";
  return "vi-VN";
}

export function supportTopic(value: unknown): SupportTopic {
  const topic = String(value || "").trim().toLowerCase();
  return (SUPPORT_TOPICS as readonly string[]).includes(topic) ? (topic as SupportTopic) : "other";
}

/**
 * Vietnamese mobile number as Zalo uses it in `zalo.me/<number>`: digits only, national form
 * ("0961 499 943", "+84 961 499 943" and "84961499943" all give "0961499943"). Null when it is not one.
 */
export function normalizeZaloPhone(value: unknown): string | null {
  let digits = String(value ?? "").replace(/[\s.\-()]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (!/^\d+$/.test(digits)) return null;
  if (digits.startsWith("84") && digits.length >= 11) digits = `0${digits.slice(2)}`;
  return /^0\d{9,10}$/.test(digits) ? digits : null;
}

export function zaloUrl(phone: string) {
  return `https://zalo.me/${phone}`;
}

/** "0961499943" → "0961 499 943" for display. */
export function formatZaloPhone(phone: string) {
  return phone.length === 10 ? `${phone.slice(0, 4)} ${phone.slice(4, 7)} ${phone.slice(7)}` : phone;
}

export function clampZaloMinutes(value: unknown, fallback = DEFAULT_ZALO_MINUTES) {
  const minutes = Math.round(Number(value));
  if (!Number.isFinite(minutes)) return fallback;
  return Math.min(MAX_ZALO_MINUTES, Math.max(MIN_ZALO_MINUTES, minutes));
}

export type ZaloFallbackSettings = { chatEnabled: boolean; zaloFallbackEnabled: boolean; zaloFallbackMinutes: number };
export type WaitingTurn = { status: string; awaitingReplySince: Date | null; zaloFallbackSentAt: Date | null };

/** Moment the Zalo fallback becomes due for this waiting turn, or null when none is pending. */
export function zaloFallbackDueAt(thread: WaitingTurn, settings: ZaloFallbackSettings): Date | null {
  if (!settings.chatEnabled || !settings.zaloFallbackEnabled) return null;
  if (thread.status === "resolved" || !thread.awaitingReplySince || thread.zaloFallbackSentAt) return null;
  return new Date(thread.awaitingReplySince.getTime() + clampZaloMinutes(settings.zaloFallbackMinutes) * 60_000);
}

export function isZaloFallbackDue(thread: WaitingTurn, settings: ZaloFallbackSettings, now: Date) {
  const due = zaloFallbackDueAt(thread, settings);
  return Boolean(due && due.getTime() <= now.getTime());
}

/**
 * Waiting-turn columns after a customer message: the turn starts at the first unanswered message and
 * keeps its start (and its sent fallback) while the customer keeps writing. A closed thread reopened by
 * the customer starts a fresh turn.
 */
export function waitingTurnAfterCustomerMessage(thread: WaitingTurn, now: Date): Pick<WaitingTurn, "awaitingReplySince" | "zaloFallbackSentAt"> {
  if (thread.status === "resolved" || !thread.awaitingReplySince) return { awaitingReplySince: now, zaloFallbackSentAt: null };
  return { awaitingReplySince: thread.awaitingReplySince, zaloFallbackSentAt: thread.zaloFallbackSentAt };
}

const zaloCopy: Record<SupportLocale, (phone: string, minutes: number) => { title: string; body: string }> = {
  "vi-VN": (phone, minutes) => ({ title: "📞 Liên hệ ZhaoXi qua Zalo", body: `Xin lỗi, nhân viên ZhaoXi chưa kịp trả lời bạn trong ${minutes} phút. Bạn nhắn Zalo ${phone} để được hỗ trợ ngay nhé. Tin nhắn của bạn vẫn được giữ ở đây.` }),
  "en-US": (phone, minutes) => ({ title: "📞 Reach ZhaoXi on Zalo", body: `Sorry, no one from ZhaoXi has answered within ${minutes} minutes. Message us on Zalo at ${phone} for help right away. Your conversation stays here too.` }),
  "zh-CN": (phone, minutes) => ({ title: "📞 通过 Zalo 联系赵喜", body: `抱歉，赵喜客服 ${minutes} 分钟内未能回复您。请通过 Zalo ${phone} 联系我们，立即获得帮助。您的消息仍保留在这里。` }),
  "zh-TW": (phone, minutes) => ({ title: "📞 透過 Zalo 聯絡趙喜", body: `抱歉，趙喜客服 ${minutes} 分鐘內未能回覆您。請透過 Zalo ${phone} 聯絡我們，立即獲得協助。您的訊息仍保留在這裡。` }),
  "ko-KR": (phone, minutes) => ({ title: "📞 Zalo로 ZhaoXi에 문의", body: `죄송합니다. ${minutes}분 동안 ZhaoXi 상담원이 답변하지 못했습니다. Zalo ${phone}로 메시지를 보내 주시면 바로 도와드립니다. 대화 내용은 여기에도 남아 있습니다.` }),
};

export function zaloFallbackCopy(locale: SupportLocale, phone: string, minutes: number) {
  return zaloCopy[locale](formatZaloPhone(phone), minutes);
}

const replyTitle: Record<SupportLocale, string> = {
  "vi-VN": "💬 ZhaoXi hỗ trợ đã trả lời",
  "en-US": "💬 ZhaoXi Support replied",
  "zh-CN": "💬 赵喜客服已回复",
  "zh-TW": "💬 趙喜客服已回覆",
  "ko-KR": "💬 ZhaoXi 고객지원 답변",
};

export function supportReplyTitle(locale: SupportLocale) {
  return replyTitle[locale];
}

const topicTitle: Record<SupportLocale, Record<SupportTopic, string>> = {
  "vi-VN": { emergency: "Khẩn cấp", order: "Đơn hàng", payment: "Thanh toán", delivery: "Giao hàng", account: "Tài khoản", app: "Lỗi ứng dụng", other: "Câu hỏi khác" },
  "en-US": { emergency: "Emergency", order: "Order", payment: "Payment", delivery: "Delivery", account: "Account", app: "App problem", other: "Other question" },
  "zh-CN": { emergency: "紧急求助", order: "订单", payment: "支付", delivery: "配送", account: "账号", app: "应用问题", other: "其他问题" },
  "zh-TW": { emergency: "緊急求助", order: "訂單", payment: "付款", delivery: "配送", account: "帳號", app: "應用問題", other: "其他問題" },
  "ko-KR": { emergency: "긴급", order: "주문", payment: "결제", delivery: "배달", account: "계정", app: "앱 문제", other: "기타 문의" },
};

/** Thread subject: what the customer typed, else "<topic> · <order code>", else the first line of the message. */
export function supportSubject(input: { subject?: unknown; topic: SupportTopic; requestCode?: string | null; message: string; locale: SupportLocale }) {
  const typed = String(input.subject ?? "").trim().slice(0, 180);
  if (typed) return typed;
  if (input.requestCode) return `${topicTitle[input.locale][input.topic]} · ${input.requestCode}`.slice(0, 180);
  const firstLine = input.message.split("\n")[0].trim().slice(0, 80);
  return firstLine || topicTitle[input.locale][input.topic];
}

export function preview(body: string, max = 140) {
  const text = body.replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
