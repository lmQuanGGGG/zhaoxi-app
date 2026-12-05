// Văn bản chính sách bảo mật và điều khoản sử dụng của ZhaoXi (trang công khai /privacy, /terms).
// Đây là văn bản pháp lý: chủ dự án cần đọc lại trước khi dùng cho App Store, Google Play và Google OAuth.

export type LegalDoc = "privacy" | "terms";
type Section = { heading: string; body: string[] };
type Page = { title: string; intro: string; sections: Section[] };
type LegalLocaleCopy = { updated: string; contactHeading: string; contactBody: string } & Record<LegalDoc, Page>;

export const LEGAL_UPDATED_AT = "2026-12-05";
export const SUPPORT_ZALO = "0961499943";

const vi: LegalLocaleCopy = {
  updated: "Cập nhật",
  contactHeading: "Liên hệ",
  contactBody: "Mọi câu hỏi về chính sách này, vui lòng liên hệ bộ phận hỗ trợ ZhaoXi qua",
  privacy: {
    title: "Chính sách bảo mật",
    intro: "ZhaoXi là nền tảng kết nối khách hàng với các gian hàng và dịch vụ đời sống (ăn uống, đi lại, nhà ở, du lịch…). Chính sách này giải thích dữ liệu nào chúng tôi thu thập khi bạn dùng web và ứng dụng ZhaoXi, dùng vào việc gì và bạn kiểm soát chúng ra sao.",
    sections: [
      { heading: "1. Dữ liệu chúng tôi thu thập", body: [
        "Thông tin tài khoản: tên hiển thị, số điện thoại, email; khi bạn đăng nhập bằng Google, chúng tôi nhận tên, email và ảnh hồ sơ Google của bạn.",
        "Thông tin đơn hàng: dịch vụ đã đặt, địa chỉ nhận hàng hoặc đón, ghi chú, lịch sử thanh toán, tin nhắn với gian hàng và bộ phận hỗ trợ.",
        "Vị trí: chỉ khi bạn cho phép, để gợi ý dịch vụ gần bạn và tính phí giao.",
        "Thông tin thiết bị: mã thông báo đẩy, ngôn ngữ, loại thiết bị, để gửi thông báo và giữ phiên đăng nhập.",
      ] },
      { heading: "2. Mục đích sử dụng", body: [
        "Tạo và bảo vệ tài khoản, xác minh số điện thoại bằng mã OTP.",
        "Xử lý đơn hàng, thanh toán, giao nhận và chăm sóc khách hàng.",
        "Gửi thông báo về đơn hàng, tin nhắn và (nếu bạn đồng ý) khuyến mãi.",
        "Cải thiện chất lượng dịch vụ, phát hiện gian lận và tuân thủ pháp luật.",
      ] },
      { heading: "3. Chia sẻ dữ liệu", body: [
        "Chúng tôi chỉ chia sẻ phần dữ liệu cần thiết với gian hàng và đơn vị giao nhận để thực hiện đơn của bạn, với đối tác thanh toán để xử lý giao dịch, và với cơ quan nhà nước khi pháp luật yêu cầu.",
        "Chúng tôi không bán dữ liệu cá nhân của bạn.",
      ] },
      { heading: "4. Lưu trữ và bảo mật", body: [
        "Dữ liệu được lưu trên máy chủ có mã hoá đường truyền, chỉ nhân sự có thẩm quyền được truy cập. Chúng tôi giữ dữ liệu trong thời gian bạn dùng dịch vụ và theo thời hạn pháp luật yêu cầu.",
      ] },
      { heading: "5. Quyền của bạn", body: [
        "Bạn có thể xem, sửa thông tin cá nhân trong mục Tài khoản, tắt thông báo khuyến mãi, thu hồi quyền vị trí, và yêu cầu xoá tài khoản cùng dữ liệu liên quan bằng cách liên hệ bộ phận hỗ trợ.",
      ] },
      { heading: "6. Trẻ em", body: [ "ZhaoXi không dành cho người dưới 16 tuổi tự đăng ký tài khoản." ] },
      { heading: "7. Thay đổi chính sách", body: [ "Khi chính sách thay đổi, chúng tôi cập nhật ngày ở đầu trang và thông báo trong ứng dụng nếu thay đổi quan trọng." ] },
    ],
  },
  terms: {
    title: "Điều khoản sử dụng",
    intro: "Bằng việc dùng web và ứng dụng ZhaoXi, bạn đồng ý với các điều khoản dưới đây.",
    sections: [
      { heading: "1. Dịch vụ", body: [ "ZhaoXi là nền tảng trung gian: các gian hàng và đối tác chịu trách nhiệm về sản phẩm, dịch vụ họ cung cấp; ZhaoXi hỗ trợ đặt đơn, thanh toán và giải quyết khiếu nại." ] },
      { heading: "2. Tài khoản", body: [ "Bạn chịu trách nhiệm giữ an toàn tài khoản và thông tin đăng nhập, cung cấp thông tin chính xác và không dùng tài khoản của người khác." ] },
      { heading: "3. Đơn hàng và thanh toán", body: [ "Giá, phí giao và thời gian dự kiến hiển thị trước khi bạn đặt. Đơn đã thanh toán được huỷ, hoàn tiền theo chính sách của từng dịch vụ và gian hàng." ] },
      { heading: "4. Gian hàng", body: [ "Gian hàng đăng ký trên ZhaoXi phải được duyệt, cung cấp thông tin trung thực, tuân thủ pháp luật và thanh toán phí sàn theo thông báo của ZhaoXi." ] },
      { heading: "5. Hành vi bị cấm", body: [ "Không gian lận, đặt đơn giả, quấy rối gian hàng hoặc người giao, đăng nội dung vi phạm pháp luật, hay can thiệp trái phép vào hệ thống." ] },
      { heading: "6. Giới hạn trách nhiệm", body: [ "ZhaoXi nỗ lực duy trì dịch vụ ổn định nhưng không bảo đảm dịch vụ không bao giờ gián đoạn. Trong phạm vi pháp luật cho phép, ZhaoXi không chịu trách nhiệm cho thiệt hại gián tiếp phát sinh từ việc dùng dịch vụ." ] },
      { heading: "7. Thay đổi điều khoản", body: [ "Chúng tôi có thể cập nhật điều khoản; việc tiếp tục sử dụng sau khi cập nhật nghĩa là bạn đồng ý với bản mới." ] },
    ],
  },
};

const en: LegalLocaleCopy = {
  updated: "Last updated",
  contactHeading: "Contact",
  contactBody: "For any question about this policy, contact ZhaoXi support via",
  privacy: {
    title: "Privacy Policy",
    intro: "ZhaoXi connects customers with stores and everyday services (food, rides, housing, travel and more). This policy explains what data we collect when you use the ZhaoXi website and app, why, and how you control it.",
    sections: [
      { heading: "1. Data we collect", body: [
        "Account details: display name, phone number, email; when you sign in with Google we receive your Google name, email and profile photo.",
        "Order details: services you book, delivery or pickup addresses, notes, payment history, messages with stores and support.",
        "Location: only with your permission, to suggest nearby services and calculate delivery fees.",
        "Device details: push token, language and device type, to send notifications and keep you signed in.",
      ] },
      { heading: "2. How we use it", body: [
        "To create and protect your account and verify your phone number with a one-time code.",
        "To process orders, payments, delivery and customer care.",
        "To notify you about orders, messages and, if you agree, promotions.",
        "To improve the service, prevent fraud and comply with the law.",
      ] },
      { heading: "3. Sharing", body: [
        "We share only what is needed with stores and delivery partners to fulfil your order, with payment partners to process transactions, and with authorities when the law requires it.",
        "We do not sell your personal data.",
      ] },
      { heading: "4. Storage and security", body: [ "Data is stored on servers with encrypted connections and is accessible only to authorised staff. We keep it while you use the service and for as long as the law requires." ] },
      { heading: "5. Your rights", body: [ "You can view and edit your details in Account, turn off promotional notifications, revoke location access, and ask support to delete your account and related data." ] },
      { heading: "6. Children", body: [ "ZhaoXi accounts are not intended for people under 16." ] },
      { heading: "7. Changes", body: [ "When this policy changes we update the date above and notify you in the app about significant changes." ] },
    ],
  },
  terms: {
    title: "Terms of Use",
    intro: "By using the ZhaoXi website and app you agree to these terms.",
    sections: [
      { heading: "1. The service", body: [ "ZhaoXi is a marketplace: stores and partners are responsible for the products and services they provide; ZhaoXi handles ordering, payment and dispute support." ] },
      { heading: "2. Accounts", body: [ "You are responsible for keeping your account secure, providing accurate information and not using someone else's account." ] },
      { heading: "3. Orders and payment", body: [ "Prices, delivery fees and estimated times are shown before you order. Cancellations and refunds of paid orders follow the policy of each service and store." ] },
      { heading: "4. Stores", body: [ "Stores on ZhaoXi must be approved, provide truthful information, follow the law and pay the platform fee as notified by ZhaoXi." ] },
      { heading: "5. Prohibited conduct", body: [ "No fraud, fake orders, harassment of stores or couriers, unlawful content, or unauthorised interference with the system." ] },
      { heading: "6. Limitation of liability", body: [ "ZhaoXi works to keep the service available but does not guarantee it will never be interrupted. To the extent permitted by law, ZhaoXi is not liable for indirect damages arising from use of the service." ] },
      { heading: "7. Changes", body: [ "We may update these terms; continuing to use the service after an update means you accept the new version." ] },
    ],
  },
};

const zhCN: LegalLocaleCopy = {
  updated: "更新日期",
  contactHeading: "联系我们",
  contactBody: "如对本政策有任何疑问，请通过以下方式联系 ZhaoXi 客服：",
  privacy: {
    title: "隐私政策",
    intro: "ZhaoXi 连接顾客与各类商家及生活服务（餐饮、出行、住房、旅游等）。本政策说明您使用 ZhaoXi 网站和应用时我们收集哪些数据、用途以及您如何管理。",
    sections: [
      { heading: "1. 我们收集的数据", body: [
        "账户信息：昵称、手机号、邮箱；使用 Google 登录时，我们会获得您的 Google 姓名、邮箱和头像。",
        "订单信息：预订的服务、收货或上车地址、备注、支付记录，以及与商家和客服的消息。",
        "位置：仅在您允许时使用，用于推荐附近服务和计算配送费。",
        "设备信息：推送令牌、语言和设备类型，用于发送通知和保持登录。",
      ] },
      { heading: "2. 使用目的", body: [ "创建并保护账户，通过验证码验证手机号。", "处理订单、支付、配送和客户服务。", "发送订单、消息通知，以及（经您同意的）优惠信息。", "改进服务、防范欺诈并遵守法律。" ] },
      { heading: "3. 数据共享", body: [ "我们仅向商家和配送方共享完成订单所需的数据，向支付合作方共享处理交易所需的数据，并在法律要求时提供给主管机关。", "我们不会出售您的个人数据。" ] },
      { heading: "4. 存储与安全", body: [ "数据存储在加密传输的服务器上，仅授权人员可访问。我们在您使用服务期间及法律要求的期限内保存数据。" ] },
      { heading: "5. 您的权利", body: [ "您可以在“账户”中查看和修改个人信息、关闭优惠通知、撤销位置权限，并可联系客服申请删除账户及相关数据。" ] },
      { heading: "6. 未成年人", body: [ "ZhaoXi 账户不面向 16 岁以下用户。" ] },
      { heading: "7. 政策变更", body: [ "政策变更时我们会更新上方日期，重大变更会在应用内通知。" ] },
    ],
  },
  terms: {
    title: "使用条款",
    intro: "使用 ZhaoXi 网站和应用即表示您同意以下条款。",
    sections: [
      { heading: "1. 服务", body: [ "ZhaoXi 是交易平台：商家和合作方对其提供的商品与服务负责；ZhaoXi 提供下单、支付和纠纷处理支持。" ] },
      { heading: "2. 账户", body: [ "您应妥善保管账户，提供真实信息，不得使用他人账户。" ] },
      { heading: "3. 订单与支付", body: [ "下单前会显示价格、配送费和预计时间。已支付订单的取消与退款按各服务及商家的规定处理。" ] },
      { heading: "4. 商家", body: [ "在 ZhaoXi 开店须经审核，提供真实信息，遵守法律，并按 ZhaoXi 通知缴纳平台费。" ] },
      { heading: "5. 禁止行为", body: [ "禁止欺诈、虚假下单、骚扰商家或配送员、发布违法内容或未经授权干扰系统。" ] },
      { heading: "6. 责任限制", body: [ "ZhaoXi 努力保持服务稳定，但不保证服务永不中断。在法律允许范围内，ZhaoXi 不对使用服务产生的间接损失负责。" ] },
      { heading: "7. 条款变更", body: [ "我们可能更新本条款；更新后继续使用即表示您接受新版本。" ] },
    ],
  },
};

const zhTW: LegalLocaleCopy = {
  updated: "更新日期",
  contactHeading: "聯絡我們",
  contactBody: "如對本政策有任何疑問，請透過以下方式聯絡 ZhaoXi 客服：",
  privacy: {
    title: "隱私權政策",
    intro: "ZhaoXi 連結顧客與各類商家及生活服務（餐飲、出行、住房、旅遊等）。本政策說明您使用 ZhaoXi 網站與應用程式時我們蒐集哪些資料、用途以及您如何管理。",
    sections: [
      { heading: "1. 我們蒐集的資料", body: [
        "帳戶資訊：暱稱、手機號碼、電子郵件；使用 Google 登入時，我們會取得您的 Google 姓名、電子郵件與大頭貼。",
        "訂單資訊：預訂的服務、收貨或上車地址、備註、付款紀錄，以及與商家和客服的訊息。",
        "位置：僅在您允許時使用，用於推薦附近服務與計算外送費。",
        "裝置資訊：推播權杖、語言與裝置類型，用於傳送通知與維持登入。",
      ] },
      { heading: "2. 使用目的", body: [ "建立並保護帳戶，以驗證碼驗證手機號碼。", "處理訂單、付款、配送與客戶服務。", "傳送訂單、訊息通知，以及（經您同意的）優惠資訊。", "改善服務、防範詐欺並遵守法律。" ] },
      { heading: "3. 資料分享", body: [ "我們僅向商家與配送方分享完成訂單所需的資料，向金流合作方分享處理交易所需的資料，並於法律要求時提供予主管機關。", "我們不會出售您的個人資料。" ] },
      { heading: "4. 儲存與安全", body: [ "資料儲存於加密傳輸的伺服器，僅授權人員可存取。我們在您使用服務期間及法律要求的期限內保存資料。" ] },
      { heading: "5. 您的權利", body: [ "您可在「帳戶」中檢視與修改個人資訊、關閉優惠通知、撤銷位置權限，並可聯絡客服申請刪除帳戶及相關資料。" ] },
      { heading: "6. 未成年人", body: [ "ZhaoXi 帳戶不提供予未滿 16 歲者。" ] },
      { heading: "7. 政策變更", body: [ "政策變更時我們會更新上方日期，重大變更會於應用程式內通知。" ] },
    ],
  },
  terms: {
    title: "使用條款",
    intro: "使用 ZhaoXi 網站與應用程式即表示您同意以下條款。",
    sections: [
      { heading: "1. 服務", body: [ "ZhaoXi 是交易平台：商家與合作方對其提供的商品與服務負責；ZhaoXi 提供下單、付款與爭議處理支援。" ] },
      { heading: "2. 帳戶", body: [ "您應妥善保管帳戶，提供真實資訊，不得使用他人帳戶。" ] },
      { heading: "3. 訂單與付款", body: [ "下單前會顯示價格、外送費與預計時間。已付款訂單的取消與退款依各服務及商家的規定處理。" ] },
      { heading: "4. 商家", body: [ "於 ZhaoXi 開店須經審核，提供真實資訊，遵守法律，並依 ZhaoXi 通知繳納平台費。" ] },
      { heading: "5. 禁止行為", body: [ "禁止詐欺、虛假下單、騷擾商家或外送員、發布違法內容或未經授權干擾系統。" ] },
      { heading: "6. 責任限制", body: [ "ZhaoXi 致力維持服務穩定，但不保證服務永不中斷。在法律允許範圍內，ZhaoXi 不對使用服務所生之間接損失負責。" ] },
      { heading: "7. 條款變更", body: [ "我們可能更新本條款；更新後繼續使用即表示您接受新版本。" ] },
    ],
  },
};

const ko: LegalLocaleCopy = {
  updated: "업데이트",
  contactHeading: "문의",
  contactBody: "이 정책에 대한 문의는 다음을 통해 ZhaoXi 고객지원에 연락해 주세요:",
  privacy: {
    title: "개인정보 처리방침",
    intro: "ZhaoXi는 고객과 매장 및 생활 서비스(음식, 이동, 주거, 여행 등)를 연결합니다. 이 방침은 ZhaoXi 웹과 앱을 이용할 때 수집하는 정보, 이용 목적, 그리고 이용자가 이를 관리하는 방법을 설명합니다.",
    sections: [
      { heading: "1. 수집하는 정보", body: [
        "계정 정보: 표시 이름, 전화번호, 이메일. Google로 로그인하면 Google 이름, 이메일, 프로필 사진을 받습니다.",
        "주문 정보: 예약한 서비스, 배송지 또는 탑승지, 메모, 결제 내역, 매장 및 고객지원과의 메시지.",
        "위치: 허용한 경우에만 주변 서비스 추천과 배달비 계산에 사용합니다.",
        "기기 정보: 푸시 토큰, 언어, 기기 종류. 알림 전송과 로그인 유지에 사용합니다.",
      ] },
      { heading: "2. 이용 목적", body: [ "계정 생성 및 보호, 인증번호를 통한 전화번호 확인.", "주문, 결제, 배송 및 고객 지원 처리.", "주문·메시지 알림 및 동의한 경우 프로모션 안내.", "서비스 개선, 부정 이용 방지 및 법령 준수." ] },
      { heading: "3. 정보 공유", body: [ "주문 처리를 위해 매장과 배송 파트너에게, 결제 처리를 위해 결제 파트너에게 필요한 정보만 공유하며, 법령이 요구하는 경우 관계 기관에 제공합니다.", "개인정보를 판매하지 않습니다." ] },
      { heading: "4. 보관 및 보안", body: [ "정보는 암호화된 연결을 사용하는 서버에 저장되며 권한 있는 직원만 접근할 수 있습니다. 서비스 이용 기간과 법령이 요구하는 기간 동안 보관합니다." ] },
      { heading: "5. 이용자의 권리", body: [ "계정 메뉴에서 정보를 확인·수정하고, 프로모션 알림을 끄고, 위치 권한을 철회할 수 있으며, 고객지원에 계정 및 관련 정보 삭제를 요청할 수 있습니다." ] },
      { heading: "6. 아동", body: [ "ZhaoXi 계정은 16세 미만을 대상으로 하지 않습니다." ] },
      { heading: "7. 방침 변경", body: [ "방침이 변경되면 위의 날짜를 업데이트하고, 중요한 변경은 앱에서 안내합니다." ] },
    ],
  },
  terms: {
    title: "이용약관",
    intro: "ZhaoXi 웹과 앱을 이용하면 아래 약관에 동의한 것으로 봅니다.",
    sections: [
      { heading: "1. 서비스", body: [ "ZhaoXi는 중개 플랫폼입니다. 매장과 파트너는 제공하는 상품과 서비스에 책임을 지며, ZhaoXi는 주문, 결제 및 분쟁 처리를 지원합니다." ] },
      { heading: "2. 계정", body: [ "계정을 안전하게 관리하고, 정확한 정보를 제공하며, 타인의 계정을 사용하지 않아야 합니다." ] },
      { heading: "3. 주문 및 결제", body: [ "주문 전에 가격, 배달비, 예상 시간이 표시됩니다. 결제된 주문의 취소와 환불은 각 서비스와 매장의 정책을 따릅니다." ] },
      { heading: "4. 매장", body: [ "ZhaoXi에 입점하는 매장은 승인을 받아야 하며, 정확한 정보를 제공하고 법령을 준수하며 ZhaoXi가 안내하는 플랫폼 수수료를 납부해야 합니다." ] },
      { heading: "5. 금지 행위", body: [ "사기, 허위 주문, 매장이나 배달원 괴롭힘, 불법 콘텐츠 게시, 시스템에 대한 무단 간섭을 금지합니다." ] },
      { heading: "6. 책임의 제한", body: [ "ZhaoXi는 서비스를 안정적으로 유지하기 위해 노력하지만 중단이 없음을 보장하지 않습니다. 법령이 허용하는 범위에서 서비스 이용으로 발생한 간접 손해에 대해 책임지지 않습니다." ] },
      { heading: "7. 약관 변경", body: [ "약관은 변경될 수 있으며, 변경 후 계속 이용하면 새 약관에 동의한 것으로 봅니다." ] },
    ],
  },
};

export const LEGAL_COPY: Record<string, LegalLocaleCopy> = { "vi-VN": vi, "en-US": en, "zh-CN": zhCN, "zh-TW": zhTW, "ko-KR": ko };
