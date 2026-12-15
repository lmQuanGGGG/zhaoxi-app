import type { MiniAppLocale } from "@zhaoxi/miniapp-sdk";

export type Topic = "emergency" | "order" | "payment" | "delivery" | "account" | "app" | "other";

const vi = {
  title: "Hỗ trợ ZhaoXi",
  subtitle: "Nhân viên ZhaoXi trả lời ngay trong ứng dụng",
  newChat: "Cuộc trò chuyện mới",
  history: "Lịch sử hỗ trợ",
  empty: "Chưa có cuộc trò chuyện nào. Bạn cần giúp gì cứ nhắn cho ZhaoXi nhé.",
  loading: "Đang tải…",
  retry: "Thử lại",
  loadFailed: "Không tải được dữ liệu. Kiểm tra mạng rồi thử lại.",
  signIn: "Đăng nhập để chat với ZhaoXi",
  signInHint: "Cuộc trò chuyện gắn với tài khoản để nhân viên xem được đơn hàng của bạn.",
  signInButton: "Đăng nhập",
  disabled: "Chat hỗ trợ đang tạm dừng. Bạn liên hệ ZhaoXi qua Zalo nhé.",
  chooseTopic: "Bạn cần hỗ trợ về",
  topics: { emergency: "Khẩn cấp", order: "Đơn hàng", payment: "Thanh toán", delivery: "Giao hàng", account: "Tài khoản", app: "Lỗi ứng dụng", other: "Câu hỏi khác" } satisfies Record<Topic, string>,
  attachOrder: "Gắn đơn hàng (không bắt buộc)",
  noOrder: "Không gắn đơn",
  describe: "Mô tả vấn đề của bạn…",
  addPhoto: "Thêm ảnh",
  start: "Gửi cho ZhaoXi",
  sending: "Đang gửi…",
  message: "Nhắn tin…",
  send: "Gửi",
  sent: "Đã gửi",
  seen: "Đã xem",
  pending: "Đang gửi",
  failed: "Chưa gửi được · chạm để gửi lại",
  you: "Bạn",
  staff: "ZhaoXi",
  system: "ZhaoXi",
  waiting: (minutes: number) => `Đang chờ nhân viên trả lời. Nếu sau ${minutes} phút chưa ai trả lời, ZhaoXi sẽ gửi số Zalo để bạn liên hệ trực tiếp.`,
  waitingShort: "Đang chờ trả lời",
  answered: "Đã trả lời",
  closed: "Đã đóng",
  reopenHint: "Cuộc trò chuyện đã đóng. Nhắn tiếp để mở lại.",
  openZalo: "Nhắn Zalo",
  zaloCardTitle: "Cần gấp? Nhắn Zalo ZhaoXi",
  zaloCardBody: (phone: string) => `Zalo ${phone} · nhân viên trực trả lời nhanh nhất`,
  zaloFallbackTitle: "Liên hệ ZhaoXi qua Zalo",
  zaloFallbackBody: (phone: string, minutes: number) => `Xin lỗi, nhân viên ZhaoXi chưa kịp trả lời bạn trong ${minutes} phút. Bạn nhắn Zalo ${phone} để được hỗ trợ ngay nhé.`,
  help: "Trung tâm trợ giúp",
  emergency: "Khẩn cấp",
  photo: "Ảnh",
  photoFailed: "Không gửi được ảnh",
  photoTooLarge: "Ảnh quá lớn",
  assigned: (name: string) => `${name} đang hỗ trợ bạn`,
  justNow: "vừa xong",
  minutesAgo: (n: number) => `${n} phút trước`,
  today: "Hôm nay",
  yesterday: "Hôm qua",
  back: "Quay lại",
};

type Copy = typeof vi;

const en: Copy = {
  title: "ZhaoXi Support",
  subtitle: "The ZhaoXi team answers right in the app",
  newChat: "New conversation",
  history: "Your conversations",
  empty: "No conversations yet. Whatever you need, just message ZhaoXi.",
  loading: "Loading…",
  retry: "Try again",
  loadFailed: "Couldn't load. Check your connection and try again.",
  signIn: "Sign in to chat with ZhaoXi",
  signInHint: "Chats are tied to your account so the team can see your orders.",
  signInButton: "Sign in",
  disabled: "Support chat is paused. Please reach ZhaoXi on Zalo.",
  chooseTopic: "What do you need help with?",
  topics: { emergency: "Emergency", order: "Order", payment: "Payment", delivery: "Delivery", account: "Account", app: "App problem", other: "Something else" },
  attachOrder: "Attach an order (optional)",
  noOrder: "No order",
  describe: "Describe the problem…",
  addPhoto: "Add photo",
  start: "Send to ZhaoXi",
  sending: "Sending…",
  message: "Message…",
  send: "Send",
  sent: "Sent",
  seen: "Seen",
  pending: "Sending",
  failed: "Not sent · tap to retry",
  you: "You",
  staff: "ZhaoXi",
  system: "ZhaoXi",
  waiting: (minutes) => `Waiting for the team. If nobody answers within ${minutes} minutes, ZhaoXi will send you a Zalo number to reach us directly.`,
  waitingShort: "Waiting for reply",
  answered: "Answered",
  closed: "Closed",
  reopenHint: "This conversation is closed. Write again to reopen it.",
  openZalo: "Open Zalo",
  zaloCardTitle: "In a hurry? Message ZhaoXi on Zalo",
  zaloCardBody: (phone) => `Zalo ${phone} · the fastest way to reach the team`,
  zaloFallbackTitle: "Reach ZhaoXi on Zalo",
  zaloFallbackBody: (phone, minutes) => `Sorry, no one has answered within ${minutes} minutes. Message us on Zalo at ${phone} for help right away.`,
  help: "Help center",
  emergency: "Emergency",
  photo: "Photo",
  photoFailed: "Couldn't send the photo",
  photoTooLarge: "Photo is too large",
  assigned: (name) => `${name} is helping you`,
  justNow: "just now",
  minutesAgo: (n) => `${n} min ago`,
  today: "Today",
  yesterday: "Yesterday",
  back: "Back",
};

const zhCN: Copy = {
  title: "赵喜客服",
  subtitle: "赵喜客服在应用内为您解答",
  newChat: "新建会话",
  history: "我的会话",
  empty: "还没有会话。有任何问题，直接发消息给赵喜。",
  loading: "加载中…",
  retry: "重试",
  loadFailed: "加载失败，请检查网络后重试。",
  signIn: "登录后与赵喜客服聊天",
  signInHint: "会话与账号绑定，客服可以查看您的订单。",
  signInButton: "登录",
  disabled: "在线客服暂停中，请通过 Zalo 联系赵喜。",
  chooseTopic: "您需要哪方面的帮助？",
  topics: { emergency: "紧急求助", order: "订单", payment: "支付", delivery: "配送", account: "账号", app: "应用问题", other: "其他问题" },
  attachOrder: "关联订单（可选）",
  noOrder: "不关联订单",
  describe: "请描述您遇到的问题…",
  addPhoto: "添加图片",
  start: "发送给赵喜",
  sending: "发送中…",
  message: "输入消息…",
  send: "发送",
  sent: "已发送",
  seen: "已读",
  pending: "发送中",
  failed: "发送失败 · 点击重试",
  you: "我",
  staff: "赵喜",
  system: "赵喜",
  waiting: (minutes) => `正在等待客服回复。若 ${minutes} 分钟内无人回复，赵喜会发送 Zalo 号码供您直接联系。`,
  waitingShort: "等待回复",
  answered: "已回复",
  closed: "已关闭",
  reopenHint: "会话已关闭，继续发送消息即可重新打开。",
  openZalo: "打开 Zalo",
  zaloCardTitle: "着急？通过 Zalo 联系赵喜",
  zaloCardBody: (phone) => `Zalo ${phone} · 最快联系到客服`,
  zaloFallbackTitle: "通过 Zalo 联系赵喜",
  zaloFallbackBody: (phone, minutes) => `抱歉，客服 ${minutes} 分钟内未能回复您。请通过 Zalo ${phone} 联系我们，立即获得帮助。`,
  help: "帮助中心",
  emergency: "紧急求助",
  photo: "图片",
  photoFailed: "图片发送失败",
  photoTooLarge: "图片太大",
  assigned: (name) => `${name} 正在为您服务`,
  justNow: "刚刚",
  minutesAgo: (n) => `${n} 分钟前`,
  today: "今天",
  yesterday: "昨天",
  back: "返回",
};

const zhTW: Copy = {
  ...zhCN,
  title: "趙喜客服",
  subtitle: "趙喜客服在應用內為您解答",
  newChat: "新增對話",
  history: "我的對話",
  empty: "還沒有對話。有任何問題，直接傳訊息給趙喜。",
  loading: "載入中…",
  retry: "重試",
  loadFailed: "載入失敗，請檢查網路後重試。",
  signIn: "登入後與趙喜客服聊天",
  signInHint: "對話與帳號綁定，客服可以查看您的訂單。",
  signInButton: "登入",
  disabled: "線上客服暫停中，請透過 Zalo 聯絡趙喜。",
  chooseTopic: "您需要哪方面的協助？",
  topics: { emergency: "緊急求助", order: "訂單", payment: "付款", delivery: "配送", account: "帳號", app: "應用問題", other: "其他問題" },
  attachOrder: "關聯訂單（可選）",
  noOrder: "不關聯訂單",
  describe: "請描述您遇到的問題…",
  addPhoto: "新增圖片",
  start: "傳送給趙喜",
  sending: "傳送中…",
  message: "輸入訊息…",
  send: "傳送",
  sent: "已傳送",
  seen: "已讀",
  pending: "傳送中",
  failed: "傳送失敗 · 點擊重試",
  staff: "趙喜",
  system: "趙喜",
  waiting: (minutes) => `正在等待客服回覆。若 ${minutes} 分鐘內無人回覆，趙喜會傳送 Zalo 號碼供您直接聯絡。`,
  waitingShort: "等待回覆",
  answered: "已回覆",
  closed: "已關閉",
  reopenHint: "對話已關閉，繼續傳送訊息即可重新開啟。",
  openZalo: "開啟 Zalo",
  zaloCardTitle: "著急？透過 Zalo 聯絡趙喜",
  zaloCardBody: (phone) => `Zalo ${phone} · 最快聯絡到客服`,
  zaloFallbackTitle: "透過 Zalo 聯絡趙喜",
  zaloFallbackBody: (phone, minutes) => `抱歉，客服 ${minutes} 分鐘內未能回覆您。請透過 Zalo ${phone} 聯絡我們，立即獲得協助。`,
  help: "說明中心",
  emergency: "緊急求助",
  photo: "圖片",
  photoFailed: "圖片傳送失敗",
  photoTooLarge: "圖片太大",
  assigned: (name) => `${name} 正在為您服務`,
  justNow: "剛剛",
  minutesAgo: (n) => `${n} 分鐘前`,
  today: "今天",
  yesterday: "昨天",
  back: "返回",
};

const ko: Copy = {
  title: "ZhaoXi 고객지원",
  subtitle: "ZhaoXi 상담원이 앱에서 바로 답변해 드려요",
  newChat: "새 문의",
  history: "내 문의",
  empty: "아직 문의가 없어요. 필요한 것이 있으면 ZhaoXi에 메시지를 보내 주세요.",
  loading: "불러오는 중…",
  retry: "다시 시도",
  loadFailed: "불러오지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.",
  signIn: "로그인하고 ZhaoXi와 채팅하기",
  signInHint: "문의는 계정에 연결되어 상담원이 주문을 확인할 수 있어요.",
  signInButton: "로그인",
  disabled: "채팅 상담이 일시 중지되었어요. Zalo로 ZhaoXi에 문의해 주세요.",
  chooseTopic: "어떤 도움이 필요하세요?",
  topics: { emergency: "긴급", order: "주문", payment: "결제", delivery: "배달", account: "계정", app: "앱 문제", other: "기타 문의" },
  attachOrder: "주문 연결 (선택)",
  noOrder: "연결 안 함",
  describe: "문제를 설명해 주세요…",
  addPhoto: "사진 추가",
  start: "ZhaoXi에 보내기",
  sending: "보내는 중…",
  message: "메시지 입력…",
  send: "보내기",
  sent: "전송됨",
  seen: "읽음",
  pending: "보내는 중",
  failed: "전송 실패 · 눌러서 다시 보내기",
  you: "나",
  staff: "ZhaoXi",
  system: "ZhaoXi",
  waiting: (minutes) => `상담원 답변을 기다리는 중이에요. ${minutes}분 안에 답변이 없으면 바로 연락할 수 있는 Zalo 번호를 보내 드려요.`,
  waitingShort: "답변 대기 중",
  answered: "답변 완료",
  closed: "종료됨",
  reopenHint: "종료된 문의예요. 메시지를 보내면 다시 열려요.",
  openZalo: "Zalo 열기",
  zaloCardTitle: "급하신가요? Zalo로 문의하기",
  zaloCardBody: (phone) => `Zalo ${phone} · 가장 빠른 상담 연결`,
  zaloFallbackTitle: "Zalo로 ZhaoXi에 문의",
  zaloFallbackBody: (phone, minutes) => `죄송합니다. ${minutes}분 동안 상담원이 답변하지 못했어요. Zalo ${phone}로 메시지를 보내 주시면 바로 도와드릴게요.`,
  help: "도움말 센터",
  emergency: "긴급 상황",
  photo: "사진",
  photoFailed: "사진을 보내지 못했어요",
  photoTooLarge: "사진이 너무 커요",
  assigned: (name) => `${name} 상담원이 도와드리고 있어요`,
  justNow: "방금",
  minutesAgo: (n) => `${n}분 전`,
  today: "오늘",
  yesterday: "어제",
  back: "뒤로",
};

export const copies: Record<MiniAppLocale, Copy> = { "vi-VN": vi, "en-US": en, "zh-CN": zhCN, "zh-TW": zhTW, "ko-KR": ko };
export type SupportCopy = Copy;

/** Host may add a language later: fall back to English, then Vietnamese. */
export function copyFor(locale: string): Copy {
  return copies[locale as MiniAppLocale] ?? en;
}

const intlLocale: Record<string, string> = { "vi-VN": "vi-VN", "en-US": "en-US", "zh-CN": "zh-CN", "zh-TW": "zh-TW", "ko-KR": "ko-KR" };

export function timeLabel(iso: string, locale: string, t: Copy, now = Date.now()) {
  const date = new Date(iso);
  const diff = Math.floor((now - date.getTime()) / 60000);
  if (diff < 1) return t.justNow;
  if (diff < 60) return t.minutesAgo(diff);
  const sameDay = new Date(now).toDateString() === date.toDateString();
  try {
    return date.toLocaleString(intlLocale[locale] || "vi-VN", sameDay ? { hour: "2-digit", minute: "2-digit" } : { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Giờ của một tin trong khung chat, luôn `HH:mm` (ngày nằm ở dải phân cách ngày). */
export function clockLabel(iso: string) {
  const date = new Date(iso);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Khoá ngày theo giờ máy, để gom tin theo ngày. */
export function dayKey(iso: string) {
  const date = new Date(iso);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

/** Dải phân cách ngày: "Hôm nay", "Hôm qua", hoặc ngày tháng (thêm năm nếu khác năm nay). */
export function dayLabel(iso: string, locale: string, t: Copy, now = Date.now()) {
  const date = new Date(iso);
  const today = new Date(now);
  const yesterday = new Date(now);
  yesterday.setDate(today.getDate() - 1);
  if (dayKey(iso) === dayKey(today.toISOString())) return t.today;
  if (dayKey(iso) === dayKey(yesterday.toISOString())) return t.yesterday;
  // Formatted by hand: Intl output differs between Hermes builds (vi-VN gave "01-12").
  const year = date.getFullYear() === today.getFullYear() ? null : date.getFullYear();
  const day = date.getDate();
  const month = date.getMonth() + 1;
  if (locale.startsWith("zh")) return `${year ? `${year}年` : ""}${month}月${day}日`;
  if (locale === "ko-KR") return `${year ? `${year}년 ` : ""}${month}월 ${day}일`;
  if (locale === "en-US") return `${EN_MONTHS[month - 1]} ${day}${year ? `, ${year}` : ""}`;
  return `${pad(day)}/${pad(month)}${year ? `/${year}` : ""}`;
}

const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
