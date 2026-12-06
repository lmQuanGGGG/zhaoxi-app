import type { ZhaoXiAppLocale } from "@zhaoxi/i18n";

// Chuỗi của chat "Hỗ trợ ZhaoXi" trên web khách; câu chữ theo mini app zhaoxi.support
// (frontend/apps/miniapp_zhaoxi_support/src/copy.ts) để khách thấy cùng một giọng ở mọi nơi.

const vi = {
  title: "Hỗ trợ ZhaoXi",
  subtitle: "Nhân viên ZhaoXi trả lời trực tiếp cho bạn",
  startTitle: "Bạn cần ZhaoXi giúp gì?",
  startHint: "Nhắn cho ZhaoXi, nhân viên sẽ trả lời ngay trong cuộc trò chuyện này.",
  describe: "Mô tả vấn đề của bạn…",
  history: "Lịch sử hỗ trợ",
  historyEmpty: "Chưa có cuộc trò chuyện nào.",
  newChat: "Cuộc trò chuyện mới",
  message: "Nhắn tin…",
  send: "Gửi",
  addPhoto: "Thêm ảnh",
  removePhoto: "Bỏ ảnh",
  photo: "Ảnh",
  photoLimit: "Tối đa 5 ảnh mỗi tin.",
  photoFailed: "Không đọc được ảnh này.",
  loading: "Đang tải…",
  loadFailed: "Không tải được dữ liệu. Kiểm tra mạng rồi thử lại.",
  retry: "Thử lại",
  resend: "Gửi lại",
  discard: "Bỏ",
  signIn: "Đăng nhập để chat với ZhaoXi",
  signInHint: "Cuộc trò chuyện gắn với tài khoản để nhân viên xem được đơn hàng của bạn.",
  signInButton: "Đăng nhập",
  disabled: "Chat hỗ trợ đang tạm dừng. Bạn liên hệ ZhaoXi qua Zalo nhé.",
  startFailed: "Chưa gửi được. Thử lại nhé.",
  you: "Bạn",
  staff: "ZhaoXi",
  sent: "Đã gửi",
  seen: "Đã xem",
  pending: "Đang gửi",
  failed: "Chưa gửi được",
  closed: "Đã đóng",
  reopenHint: "Cuộc trò chuyện đã đóng. Nhắn tiếp để mở lại.",
  openZalo: "Nhắn Zalo",
  zaloFallbackTitle: "Liên hệ ZhaoXi qua Zalo",
  zaloFallbackBody: (phone: string, minutes: number) => `Xin lỗi, nhân viên ZhaoXi chưa kịp trả lời bạn trong ${minutes} phút. Bạn nhắn Zalo ${phone} để được hỗ trợ ngay nhé.`,
  close: "Đóng",
  today: "Hôm nay",
  yesterday: "Hôm qua",
  back: "Quay lại",
};

export type SupportCopy = typeof vi;

const en: SupportCopy = {
  title: "ZhaoXi Support",
  subtitle: "The ZhaoXi team answers you directly",
  startTitle: "What can ZhaoXi help you with?",
  startHint: "Message ZhaoXi and the team replies right in this conversation.",
  describe: "Describe the problem…",
  history: "Your conversations",
  historyEmpty: "No conversations yet.",
  newChat: "New conversation",
  message: "Message…",
  send: "Send",
  addPhoto: "Add photo",
  removePhoto: "Remove photo",
  photo: "Photo",
  photoLimit: "Up to 5 photos per message.",
  photoFailed: "Couldn't read this photo.",
  loading: "Loading…",
  loadFailed: "Couldn't load. Check your connection and try again.",
  retry: "Try again",
  resend: "Resend",
  discard: "Discard",
  signIn: "Sign in to chat with ZhaoXi",
  signInHint: "Chats are tied to your account so the team can see your orders.",
  signInButton: "Sign in",
  disabled: "Support chat is paused. Please reach ZhaoXi on Zalo.",
  startFailed: "Couldn't send. Please try again.",
  you: "You",
  staff: "ZhaoXi",
  sent: "Sent",
  seen: "Seen",
  pending: "Sending",
  failed: "Not sent",
  closed: "Closed",
  reopenHint: "This conversation is closed. Write again to reopen it.",
  openZalo: "Open Zalo",
  zaloFallbackTitle: "Reach ZhaoXi on Zalo",
  zaloFallbackBody: (phone, minutes) => `Sorry, no one has answered within ${minutes} minutes. Message us on Zalo at ${phone} for help right away.`,
  close: "Close",
  today: "Today",
  yesterday: "Yesterday",
  back: "Back",
};

const zhCN: SupportCopy = {
  title: "赵喜客服",
  subtitle: "赵喜客服直接为您解答",
  startTitle: "需要赵喜帮您什么？",
  startHint: "给赵喜发消息，客服会在此会话中直接回复您。",
  describe: "请描述您遇到的问题…",
  history: "我的会话",
  historyEmpty: "还没有会话。",
  newChat: "新建会话",
  message: "输入消息…",
  send: "发送",
  addPhoto: "添加图片",
  removePhoto: "移除图片",
  photo: "图片",
  photoLimit: "每条消息最多 5 张图片。",
  photoFailed: "无法读取这张图片。",
  loading: "加载中…",
  loadFailed: "加载失败，请检查网络后重试。",
  retry: "重试",
  resend: "重新发送",
  discard: "放弃",
  signIn: "登录后与赵喜客服聊天",
  signInHint: "会话与账号绑定，客服可以查看您的订单。",
  signInButton: "登录",
  disabled: "在线客服暂停中，请通过 Zalo 联系赵喜。",
  startFailed: "发送失败，请重试。",
  you: "我",
  staff: "赵喜",
  sent: "已发送",
  seen: "已读",
  pending: "发送中",
  failed: "发送失败",
  closed: "已关闭",
  reopenHint: "会话已关闭，继续发送消息即可重新打开。",
  openZalo: "打开 Zalo",
  zaloFallbackTitle: "通过 Zalo 联系赵喜",
  zaloFallbackBody: (phone, minutes) => `抱歉，客服 ${minutes} 分钟内未能回复您。请通过 Zalo ${phone} 联系我们，立即获得帮助。`,
  close: "关闭",
  today: "今天",
  yesterday: "昨天",
  back: "返回",
};

const zhTW: SupportCopy = {
  title: "趙喜客服",
  subtitle: "趙喜客服直接為您解答",
  startTitle: "需要趙喜幫您什麼？",
  startHint: "傳訊息給趙喜，客服會在此對話中直接回覆您。",
  describe: "請描述您遇到的問題…",
  history: "我的對話",
  historyEmpty: "還沒有對話。",
  newChat: "新增對話",
  message: "輸入訊息…",
  send: "傳送",
  addPhoto: "新增圖片",
  removePhoto: "移除圖片",
  photo: "圖片",
  photoLimit: "每則訊息最多 5 張圖片。",
  photoFailed: "無法讀取這張圖片。",
  loading: "載入中…",
  loadFailed: "載入失敗，請檢查網路後重試。",
  retry: "重試",
  resend: "重新傳送",
  discard: "放棄",
  signIn: "登入後與趙喜客服聊天",
  signInHint: "對話與帳號綁定，客服可以查看您的訂單。",
  signInButton: "登入",
  disabled: "線上客服暫停中，請透過 Zalo 聯絡趙喜。",
  startFailed: "傳送失敗，請重試。",
  you: "我",
  staff: "趙喜",
  sent: "已傳送",
  seen: "已讀",
  pending: "傳送中",
  failed: "傳送失敗",
  closed: "已關閉",
  reopenHint: "對話已關閉，繼續傳送訊息即可重新開啟。",
  openZalo: "開啟 Zalo",
  zaloFallbackTitle: "透過 Zalo 聯絡趙喜",
  zaloFallbackBody: (phone, minutes) => `抱歉，客服 ${minutes} 分鐘內未能回覆您。請透過 Zalo ${phone} 聯絡我們，立即獲得協助。`,
  close: "關閉",
  today: "今天",
  yesterday: "昨天",
  back: "返回",
};

const ko: SupportCopy = {
  title: "ZhaoXi 고객지원",
  subtitle: "ZhaoXi 상담원이 직접 답변해 드려요",
  startTitle: "무엇을 도와드릴까요?",
  startHint: "ZhaoXi에 메시지를 보내면 상담원이 이 대화에서 바로 답변해 드려요.",
  describe: "문제를 설명해 주세요…",
  history: "내 문의",
  historyEmpty: "아직 문의가 없어요.",
  newChat: "새 문의",
  message: "메시지 입력…",
  send: "보내기",
  addPhoto: "사진 추가",
  removePhoto: "사진 빼기",
  photo: "사진",
  photoLimit: "메시지당 사진은 최대 5장이에요.",
  photoFailed: "이 사진을 읽을 수 없어요.",
  loading: "불러오는 중…",
  loadFailed: "불러오지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.",
  retry: "다시 시도",
  resend: "다시 보내기",
  discard: "삭제",
  signIn: "로그인하고 ZhaoXi와 채팅하기",
  signInHint: "문의는 계정에 연결되어 상담원이 주문을 확인할 수 있어요.",
  signInButton: "로그인",
  disabled: "채팅 상담이 일시 중지되었어요. Zalo로 ZhaoXi에 문의해 주세요.",
  startFailed: "보내지 못했어요. 다시 시도해 주세요.",
  you: "나",
  staff: "ZhaoXi",
  sent: "전송됨",
  seen: "읽음",
  pending: "보내는 중",
  failed: "전송 실패",
  closed: "종료됨",
  reopenHint: "종료된 문의예요. 메시지를 보내면 다시 열려요.",
  openZalo: "Zalo 열기",
  zaloFallbackTitle: "Zalo로 ZhaoXi에 문의",
  zaloFallbackBody: (phone, minutes) => `죄송합니다. ${minutes}분 동안 상담원이 답변하지 못했어요. Zalo ${phone}로 메시지를 보내 주시면 바로 도와드릴게요.`,
  close: "닫기",
  today: "오늘",
  yesterday: "어제",
  back: "뒤로",
};

export const supportCopy: Record<ZhaoXiAppLocale, SupportCopy> = { "vi-VN": vi, "en-US": en, "zh-CN": zhCN, "zh-TW": zhTW, "ko-KR": ko };

const pad = (n: number) => String(n).padStart(2, "0");

/** Giờ của một tin trong khung chat, luôn `HH:mm` (ngày nằm ở dải phân cách ngày). */
export function clockLabel(iso: string) {
  const date = new Date(iso);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Khoá ngày theo giờ máy, để gom tin theo ngày. */
export function dayKey(iso: string | number | Date) {
  const date = new Date(iso);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Dải phân cách ngày: "Hôm nay", "Hôm qua", hoặc ngày tháng (thêm năm nếu khác năm nay). */
export function dayLabel(iso: string, locale: ZhaoXiAppLocale, t: SupportCopy, now = Date.now()) {
  const date = new Date(iso);
  const today = new Date(now);
  const yesterday = new Date(now);
  yesterday.setDate(today.getDate() - 1);
  if (dayKey(date) === dayKey(today)) return t.today;
  if (dayKey(date) === dayKey(yesterday)) return t.yesterday;
  const year = date.getFullYear() === today.getFullYear() ? null : date.getFullYear();
  const day = date.getDate();
  const month = date.getMonth() + 1;
  if (locale.startsWith("zh")) return `${year ? `${year}年` : ""}${month}月${day}日`;
  if (locale === "ko-KR") return `${year ? `${year}년 ` : ""}${month}월 ${day}일`;
  if (locale === "en-US") return `${EN_MONTHS[month - 1]} ${day}${year ? `, ${year}` : ""}`;
  return `${pad(day)}/${pad(month)}${year ? `/${year}` : ""}`;
}

/** Thời điểm ngắn cho danh sách hội thoại: giờ nếu hôm nay, ngày nếu khác. */
export function listTimeLabel(iso: string, locale: ZhaoXiAppLocale, t: SupportCopy) {
  return dayKey(iso) === dayKey(Date.now()) ? clockLabel(iso) : dayLabel(iso, locale, t);
}
