/**
 * Platform fee notice shared by the partner web and the ZhaoXi Partner app: a new store has a 2-month free
 * trial after Admin approves it, is reminded 7 days before the end, and stops taking orders when the trial
 * ends unpaid (its data stays). The state comes from GET /api/partner-platform-fee (backend platform-fee-service).
 * Plain TypeScript, no React, so both apps render it their own way.
 */

export type PlatformFeeStatus = "exempt" | "trial" | "due_soon" | "overdue" | "paid";

/** What GET /api/partner-platform-fee returns (dates as ISO strings). */
export type PlatformFeeState = {
  status: PlatformFeeStatus;
  acceptingOrders: boolean;
  trialStartedAt: string | null;
  trialEndsAt: string | null;
  /** Whole days left in the trial: 0 on its last day, negative once it is over. */
  daysLeft: number | null;
  paidAt: string | null;
  paymentRef: string | null;
  amountDue: number | null;
  feeAmount: number;
};

/** Every ZhaoXi app language, Korean included (the Partner app and partner web show Korean). */
export type PlatformFeeLocale = "vi-VN" | "en-US" | "zh-CN" | "zh-TW" | "ko-KR";

export type PlatformFeeCopy = {
  trial: (days: number) => string;
  dueSoonTitle: (days: number) => string;
  dueSoonBody: (amount: string) => string;
  overdueTitle: string;
  overdueBody: (amount: string) => string;
  endsOn: (date: string) => string;
  pay: (amount: string) => string;
  paying: string;
  notReady: string;
  failed: string;
};

export function formatFee(amount: number, locale: PlatformFeeLocale): string {
  return locale === "vi-VN" ? `${amount.toLocaleString("vi-VN")}đ` : `${amount.toLocaleString("en-US")} VND`;
}

export function formatFeeDate(iso: string | null, locale: PlatformFeeLocale): string {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(locale, { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** Statuses the apps show a banner for; "exempt" (stores from before the trial) and "paid" show nothing. */
export const platformFeeNeedsBanner = (state: PlatformFeeState | null | undefined): state is PlatformFeeState =>
  !!state && (state.status === "trial" || state.status === "due_soon" || state.status === "overdue");

export const platformFeeCopy: Record<PlatformFeeLocale, PlatformFeeCopy> = {
  "vi-VN": {
    trial: (days) => (days > 0 ? `Đang dùng thử miễn phí · còn ${days} ngày` : "Đang dùng thử miễn phí · hôm nay là ngày cuối"),
    dueSoonTitle: (days) => (days > 0 ? `Còn ${days} ngày dùng thử miễn phí` : "Hôm nay là ngày dùng thử cuối cùng"),
    dueSoonBody: (amount) => `Thanh toán phí sàn ${amount} trước khi hết hạn để gian hàng tiếp tục nhận đơn.`,
    overdueTitle: "Gian hàng đang tạm ngưng nhận đơn",
    overdueBody: (amount) => `2 tháng dùng thử đã hết và phí sàn ${amount} chưa được thanh toán. Dữ liệu gian hàng vẫn giữ nguyên; thanh toán xong là nhận đơn lại ngay.`,
    endsOn: (date) => `Hết hạn dùng thử: ${date}`,
    pay: (amount) => `Thanh toán phí sàn ${amount}`,
    paying: "Đang mở thanh toán…",
    notReady: "Thanh toán online đang được kết nối. Vui lòng liên hệ ZhaoXi để đóng phí sàn; gian hàng tự mở lại khi ZhaoXi ghi nhận thanh toán.",
    failed: "Chưa mở được thanh toán. Vui lòng thử lại.",
  },
  "en-US": {
    trial: (days) => (days > 0 ? `Free trial · ${days} days left` : "Free trial · last day today"),
    dueSoonTitle: (days) => (days > 0 ? `${days} days of free trial left` : "Today is the last day of your free trial"),
    dueSoonBody: (amount) => `Pay the ${amount} platform fee before the trial ends to keep taking orders.`,
    overdueTitle: "This store has stopped taking orders",
    overdueBody: (amount) => `The 2-month free trial is over and the ${amount} platform fee is unpaid. Your store data is kept; orders resume as soon as you pay.`,
    endsOn: (date) => `Trial ends: ${date}`,
    pay: (amount) => `Pay platform fee ${amount}`,
    paying: "Opening payment…",
    notReady: "Online payment is being connected. Please contact ZhaoXi to pay the platform fee; your store reopens as soon as ZhaoXi records it.",
    failed: "Couldn't open payment. Please try again.",
  },
  "zh-CN": {
    trial: (days) => (days > 0 ? `免费试用中 · 剩余 ${days} 天` : "免费试用中 · 今天是最后一天"),
    dueSoonTitle: (days) => (days > 0 ? `免费试用还剩 ${days} 天` : "今天是免费试用的最后一天"),
    dueSoonBody: (amount) => `请在试用结束前支付平台费 ${amount}，店铺才能继续接单。`,
    overdueTitle: "店铺已暂停接单",
    overdueBody: (amount) => `2 个月免费试用已结束，平台费 ${amount} 尚未支付。店铺数据全部保留，付款后立即恢复接单。`,
    endsOn: (date) => `试用到期：${date}`,
    pay: (amount) => `支付平台费 ${amount}`,
    paying: "正在打开支付…",
    notReady: "在线支付正在接入中。请联系 ZhaoXi 支付平台费，ZhaoXi 确认收款后店铺会自动恢复。",
    failed: "暂时无法打开支付，请重试。",
  },
  "zh-TW": {
    trial: (days) => (days > 0 ? `免費試用中 · 剩餘 ${days} 天` : "免費試用中 · 今天是最後一天"),
    dueSoonTitle: (days) => (days > 0 ? `免費試用還剩 ${days} 天` : "今天是免費試用的最後一天"),
    dueSoonBody: (amount) => `請在試用結束前支付平台費 ${amount}，店鋪才能繼續接單。`,
    overdueTitle: "店鋪已暫停接單",
    overdueBody: (amount) => `2 個月免費試用已結束，平台費 ${amount} 尚未支付。店鋪資料全部保留，付款後立即恢復接單。`,
    endsOn: (date) => `試用到期：${date}`,
    pay: (amount) => `支付平台費 ${amount}`,
    paying: "正在開啟支付…",
    notReady: "線上支付正在串接中。請聯絡 ZhaoXi 支付平台費，ZhaoXi 確認收款後店鋪會自動恢復。",
    failed: "暫時無法開啟支付，請重試。",
  },
  "ko-KR": {
    trial: (days) => (days > 0 ? `무료 체험 중 · ${days}일 남음` : "무료 체험 중 · 오늘이 마지막 날"),
    dueSoonTitle: (days) => (days > 0 ? `무료 체험 ${days}일 남음` : "오늘이 무료 체험 마지막 날입니다"),
    dueSoonBody: (amount) => `체험이 끝나기 전에 플랫폼 이용료 ${amount}을(를) 결제해야 계속 주문을 받을 수 있습니다.`,
    overdueTitle: "매장이 주문 접수를 중단했습니다",
    overdueBody: (amount) => `2개월 무료 체험이 끝났고 플랫폼 이용료 ${amount}이(가) 미결제 상태입니다. 매장 데이터는 그대로 유지되며 결제하면 바로 주문을 다시 받습니다.`,
    endsOn: (date) => `체험 종료일: ${date}`,
    pay: (amount) => `플랫폼 이용료 ${amount} 결제`,
    paying: "결제 화면 여는 중…",
    notReady: "온라인 결제를 연결하는 중입니다. ZhaoXi에 문의해 플랫폼 이용료를 결제하세요. ZhaoXi가 확인하면 매장이 자동으로 다시 열립니다.",
    failed: "결제 화면을 열지 못했습니다. 다시 시도해 주세요.",
  },
};
