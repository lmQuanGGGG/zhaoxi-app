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

/** The fee's PayOS VietQR, as GET/POST /api/partner-platform-fee/checkout return it (same shape as an order QR). */
export type PlatformFeeCheckout = {
  provider: "payos";
  orderCode: number;
  status: "creating" | "pending" | "paid" | "cancelled" | "expired" | "failed";
  amount: number;
  description: string;
  expiresAt: string;
  paidAt: string | null;
  checkoutUrl: string | null;
  qrCode: string | null;
  qrDataUrl: string | null;
  bankBin: string | null;
  bankName: string | null;
  accountNumber: string | null;
  accountName: string | null;
};

export type PlatformFeePayment = { fee: PlatformFeeState; checkout: PlatformFeeCheckout | null };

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
  /** Fee screen (partner web /phi-san, Partner app sheet). */
  screen: {
    title: string;
    lede: string;
    status: Record<PlatformFeeStatus, string>;
    trialStarted: string;
    trialEnds: string;
    feeLabel: string;
    paidOn: (date: string) => string;
    paidBody: string;
    exemptBody: string;
    trialBody: (amount: string) => string;
  };
  /** The VietQR panel. */
  qr: {
    title: string;
    creating: string;
    expires: string;
    checking: string;
    bank: string;
    accountName: string;
    accountNumber: string;
    amount: string;
    content: string;
    save: string;
    copy: string;
    copied: string;
    hint: string;
    /** Hint for the Partner app, which has no "save image" button: screenshot, or long-press a row to copy it. */
    appHint: string;
    waiting: string;
    paid: string;
    expired: string;
    newQr: string;
    retry: string;
  };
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
    screen: {
      title: "Phí sàn ZhaoXi",
      lede: "Gian hàng mới được dùng thử miễn phí 2 tháng. Sau đó đóng phí sàn để tiếp tục nhận đơn.",
      status: { trial: "Đang dùng thử", due_soon: "Sắp hết hạn dùng thử", overdue: "Quá hạn · ngưng nhận đơn", paid: "Đã thanh toán", exempt: "Không tính phí" },
      trialStarted: "Bắt đầu dùng thử",
      trialEnds: "Hết hạn dùng thử",
      feeLabel: "Phí sàn",
      paidOn: (date) => `Đã thanh toán ngày ${date}`,
      paidBody: "Cảm ơn bạn! Gian hàng nhận đơn bình thường.",
      exemptBody: "Gian hàng này không phải đóng phí sàn.",
      trialBody: (amount) => `Bạn có thể đóng phí sàn ${amount} bất cứ lúc nào trong thời gian dùng thử.`,
    },
    qr: {
      title: "Quét mã để thanh toán phí sàn",
      creating: "Đang tạo mã QR…",
      expires: "Mã hết hạn sau",
      checking: "Đang kiểm tra thanh toán…",
      bank: "Ngân hàng",
      accountName: "Chủ tài khoản",
      accountNumber: "Số tài khoản",
      amount: "Số tiền",
      content: "Nội dung CK",
      save: "Lưu ảnh QR",
      copy: "Sao chép",
      copied: "Đã chép",
      hint: "Mở app ngân hàng → Quét QR, hoặc lưu ảnh QR rồi chọn ảnh trong app ngân hàng. Có thể chuyển khoản tay theo thông tin trên; giữ nguyên số tiền và nội dung.",
      appHint: "Chụp màn hình mã QR rồi mở app ngân hàng → Quét QR → chọn ảnh vừa chụp. Hoặc chuyển khoản tay (nhấn giữ từng dòng để chép); giữ nguyên số tiền và nội dung.",
      waiting: "Đang chờ thanh toán · tự cập nhật khi ZhaoXi nhận được tiền",
      paid: "Đã nhận phí sàn. Gian hàng tiếp tục nhận đơn.",
      expired: "Mã QR đã hết hạn.",
      newQr: "Tạo mã mới",
      retry: "Thử lại",
    },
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
    screen: {
      title: "ZhaoXi platform fee",
      lede: "New stores get a 2-month free trial. After that, pay the platform fee to keep taking orders.",
      status: { trial: "Free trial", due_soon: "Trial ending soon", overdue: "Overdue · not taking orders", paid: "Paid", exempt: "No fee" },
      trialStarted: "Trial started",
      trialEnds: "Trial ends",
      feeLabel: "Platform fee",
      paidOn: (date) => `Paid on ${date}`,
      paidBody: "Thank you! Your store takes orders as usual.",
      exemptBody: "This store does not pay a platform fee.",
      trialBody: (amount) => `You can pay the ${amount} platform fee any time during the trial.`,
    },
    qr: {
      title: "Scan to pay the platform fee",
      creating: "Creating your QR code…",
      expires: "Code expires in",
      checking: "Checking the payment…",
      bank: "Bank",
      accountName: "Account holder",
      accountNumber: "Account number",
      amount: "Amount",
      content: "Transfer content",
      save: "Save QR image",
      copy: "Copy",
      copied: "Copied",
      hint: "Open your banking app → Scan QR, or save the QR image and pick it in your banking app. You can also transfer by hand with the details above; keep the amount and content unchanged.",
      appHint: "Take a screenshot of the QR, then open your banking app → Scan QR → pick the screenshot. Or transfer by hand (long-press a line to copy it); keep the amount and content unchanged.",
      waiting: "Waiting for payment · updates as soon as ZhaoXi receives it",
      paid: "Platform fee received. Your store keeps taking orders.",
      expired: "This QR code has expired.",
      newQr: "New QR code",
      retry: "Try again",
    },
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
    screen: {
      title: "赵喜平台费",
      lede: "新店铺可免费试用 2 个月，之后需支付平台费才能继续接单。",
      status: { trial: "试用中", due_soon: "试用即将结束", overdue: "已逾期 · 暂停接单", paid: "已支付", exempt: "免平台费" },
      trialStarted: "试用开始",
      trialEnds: "试用到期",
      feeLabel: "平台费",
      paidOn: (date) => `已于 ${date} 支付`,
      paidBody: "感谢！店铺正常接单。",
      exemptBody: "此店铺无需支付平台费。",
      trialBody: (amount) => `试用期间可随时支付平台费 ${amount}。`,
    },
    qr: {
      title: "扫码支付平台费",
      creating: "正在生成二维码…",
      expires: "二维码有效期剩余",
      checking: "正在确认付款…",
      bank: "银行",
      accountName: "户名",
      accountNumber: "账号",
      amount: "金额",
      content: "转账内容",
      save: "保存二维码",
      copy: "复制",
      copied: "已复制",
      hint: "打开银行 App → 扫码，或保存二维码后在银行 App 中选择图片。也可按上面的信息手动转账，请勿修改金额和转账内容。",
      appHint: "截图二维码，然后打开银行 App → 扫码 → 选择截图。也可手动转账（长按各行可复制），请勿修改金额和转账内容。",
      waiting: "等待付款 · 赵喜收到款项后自动更新",
      paid: "已收到平台费，店铺继续接单。",
      expired: "二维码已过期。",
      newQr: "重新生成",
      retry: "重试",
    },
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
    screen: {
      title: "趙喜平台費",
      lede: "新店鋪可免費試用 2 個月，之後需支付平台費才能繼續接單。",
      status: { trial: "試用中", due_soon: "試用即將結束", overdue: "已逾期 · 暫停接單", paid: "已支付", exempt: "免平台費" },
      trialStarted: "試用開始",
      trialEnds: "試用到期",
      feeLabel: "平台費",
      paidOn: (date) => `已於 ${date} 支付`,
      paidBody: "感謝！店鋪正常接單。",
      exemptBody: "此店鋪無需支付平台費。",
      trialBody: (amount) => `試用期間可隨時支付平台費 ${amount}。`,
    },
    qr: {
      title: "掃碼支付平台費",
      creating: "正在產生 QR 碼…",
      expires: "QR 碼有效期剩餘",
      checking: "正在確認付款…",
      bank: "銀行",
      accountName: "戶名",
      accountNumber: "帳號",
      amount: "金額",
      content: "轉帳內容",
      save: "儲存 QR 碼",
      copy: "複製",
      copied: "已複製",
      hint: "打開銀行 App → 掃碼，或儲存 QR 碼後在銀行 App 中選擇圖片。也可按上面的資訊手動轉帳，請勿修改金額和轉帳內容。",
      appHint: "截圖 QR 碼，然後打開銀行 App → 掃碼 → 選擇截圖。也可手動轉帳（長按各行可複製），請勿修改金額和轉帳內容。",
      waiting: "等待付款 · 趙喜收到款項後自動更新",
      paid: "已收到平台費，店鋪繼續接單。",
      expired: "QR 碼已過期。",
      newQr: "重新產生",
      retry: "重試",
    },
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
    screen: {
      title: "ZhaoXi 플랫폼 이용료",
      lede: "새 매장은 2개월 무료 체험 후 플랫폼 이용료를 결제해야 계속 주문을 받을 수 있어요.",
      status: { trial: "무료 체험 중", due_soon: "체험 종료 임박", overdue: "기한 초과 · 주문 중단", paid: "결제 완료", exempt: "이용료 없음" },
      trialStarted: "체험 시작",
      trialEnds: "체험 종료",
      feeLabel: "플랫폼 이용료",
      paidOn: (date) => `${date} 결제 완료`,
      paidBody: "감사합니다! 매장이 정상적으로 주문을 받아요.",
      exemptBody: "이 매장은 플랫폼 이용료가 없어요.",
      trialBody: (amount) => `체험 기간 중 언제든 플랫폼 이용료 ${amount}을(를) 결제할 수 있어요.`,
    },
    qr: {
      title: "QR로 플랫폼 이용료 결제",
      creating: "QR 코드를 만드는 중…",
      expires: "QR 만료까지",
      checking: "결제를 확인하는 중…",
      bank: "은행",
      accountName: "예금주",
      accountNumber: "계좌번호",
      amount: "금액",
      content: "이체 내용",
      save: "QR 이미지 저장",
      copy: "복사",
      copied: "복사됨",
      hint: "은행 앱 → QR 스캔을 열거나, QR 이미지를 저장한 뒤 은행 앱에서 선택하세요. 위 정보로 직접 이체해도 돼요. 금액과 이체 내용은 바꾸지 마세요.",
      appHint: "QR 화면을 캡처한 뒤 은행 앱 → QR 스캔 → 캡처한 사진을 선택하세요. 직접 이체해도 돼요(줄을 길게 누르면 복사돼요). 금액과 이체 내용은 바꾸지 마세요.",
      waiting: "결제 대기 중 · ZhaoXi가 입금을 확인하면 자동으로 업데이트돼요",
      paid: "플랫폼 이용료를 받았어요. 매장은 계속 주문을 받아요.",
      expired: "QR 코드가 만료됐어요.",
      newQr: "새 QR 만들기",
      retry: "다시 시도",
    },
  },
};
