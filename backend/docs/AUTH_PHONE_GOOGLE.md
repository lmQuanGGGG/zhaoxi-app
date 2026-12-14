# Đăng nhập bằng Google và số điện thoại (OTP qua SMS hoặc Zalo)

Tài liệu cho bản cập nhật đăng nhập của ZhaoXi: web khách hàng, web đối tác và app khách hàng
(`customer-mobile`) đều có **Tiếp tục với Google** và **Số điện thoại + mã OTP**. Đăng nhập bằng tên
đăng nhập / mật khẩu, mã PIN và WeChat vẫn giữ nguyên.

## 1. Chọn nhà cung cấp SMS OTP cho số Việt Nam

Tra cứu ngày 05/12/2026. Nhiều trang giá (esms.vn, speedsms.vn, stringee.com) không mở trực tiếp được
từ môi trường làm việc, nên một số con số lấy từ đoạn trích kết quả tìm kiếm hoặc bài viết của bên thứ
ba: những số đó ghi **(chưa xác minh)**. Hãy hỏi lại báo giá khi ký hợp đồng.

| Nhà cung cấp | Giá / tin OTP (số VN) | Tốc độ, độ ổn định | Thủ tục | Ghi chú |
|---|---|---|---|---|
| **eSMS.vn** | Brandname CSKH ≈ 520đ; đầu số cố định ≈ 450đ (chưa xác minh) | Đi thẳng nhà mạng VN bằng brandname, thường vài giây | Đăng ký brandname 3–5 ngày làm việc; có sandbox (`Sandbox=1`) để thử không tốn tiền | Có API OTP đa kênh (ZNS trước, SMS dự phòng); hỗ trợ nạp trước |
| SpeedSMS | Brandname CSKH ≈ 450–790đ, Vietnamobile ≈ 1.500đ (chưa xác minh) | Tốt trong nước | Phí khởi tạo / duy trì ≈ 200.000đ (chưa xác minh) | Giá thay đổi theo nhà mạng |
| Stringee | Chỉ báo giá theo yêu cầu (bài blog cũ: VinaPhone 430–600đ) | Tốt | Hợp đồng doanh nghiệp | Mạnh về thoại / call center |
| Zalo ZNS | ≈ 400đ/tin OTP từ 11/2026 (trước đó 300đ) | Rất nhanh, nhưng chỉ tới người dùng có Zalo | OA đã xác thực, duyệt mẫu 1–2 ngày | Không thay được SMS: khách nước ngoài thường không có Zalo |
| Firebase Phone Auth | ≈ 0,13 USD ≈ 3.400đ/tin; 10 tin miễn phí/ngày | Ổn định, toàn cầu | Không cần brandname | Đắt gấp ~6 lần; khó gắn vào backend riêng của ZhaoXi |
| Twilio Verify | 0,05 USD + 0,2852 USD/tin VN ≈ 8.700đ | Số VN không đăng ký brandname chỉ "best-effort" | Tài khoản Twilio | Đắt nhất, dễ bị chặn ở VN |
| Unimatrix (đang dùng) | ≈ 0,1053 USD ≈ 2.700đ | Tốt cho +86 (Trung Quốc), dùng được ngay không cần brandname VN | Đã có tài khoản | Hợp làm dự phòng và tuyến Trung Quốc |

**Pháp lý:** theo Nghị định 91/2020 (và dự thảo thay thế 09/2026), tin nhắn gửi tới thuê bao VN từ
doanh nghiệp phải dùng **brandname đã đăng ký**; Nghị định 330/2026 phạt tới 200 triệu đồng khi vi
phạm. Đăng ký brandname: 3–5 ngày làm việc, ≈ 200.000đ/tên, phí duy trì 50.000–200.000đ/mạng/tháng
(chưa xác minh). Nên tách brandname OTP (CSKH) khỏi brandname quảng cáo.

### Đề xuất

- **Chính: eSMS.vn, brandname CSKH** — rẻ nhất trong nhóm đi brandname (≈ 450–520đ/tin), nhanh, có
  sandbox, API đơn giản (đã có adapter `esms`). Sau này có thể bật OTP đa kênh ZNS→SMS để giảm giá.
- **Dự phòng: Unimatrix** — đã tích hợp, gửi được ngay cả khi brandname chưa duyệt, và là tuyến chính
  cho số +86. Đắt hơn (≈ 2.700đ) nên chỉ dùng khi eSMS lỗi.

Cấu hình: `AUTH_SMS_OTP_PROVIDER=esms`, `AUTH_SMS_OTP_FALLBACK_PROVIDER=unimatrix`.

### Định tuyến theo quốc gia (từ 12/2026)

Backend tự chọn đường rẻ nhất, không phụ thuộc thứ tự trong hai biến trên:

| Số | Cách nhận | Đi qua | Giá ước tính |
|---|---|---|---|
| +84 | **Zalo** (người dùng chọn) | `AUTH_ZALO_OTP_PROVIDER`: gọi thẳng API ZNS của Zalo (`zalo_direct`, xem mục 6) hoặc qua eSMS (`esms_zns`, mặc định); lỗi thì tự gửi SMS | ≈ 300–400đ (đối chiếu bảng giá ZBS) |
| +84 | **SMS** (mặc định) | eSMS brandname; Unimatrix chỉ khi eSMS lỗi | ≈ 450–520đ |
| +86, +852, +1… | SMS | thẳng Unimatrix, **không** thử eSMS (eSMS không gửi được quốc tế) | ≈ 2.700đ |

`AUTH_SMS_OTP_PROVIDER` / `AUTH_SMS_OTP_FALLBACK_PROVIDER` chỉ thêm các nhà cung cấp thử sau đường
chính ở trên. Ví dụ cấu hình production hiện tại (`unimatrix` / `esms`) cho kết quả: số VN đi eSMS rồi
mới tới Unimatrix; số nước ngoài chỉ đi Unimatrix.

### Nhận mã qua Zalo (ZNS)

- Chỉ hiện với số +84 và khi backend đã đặt `ESMS_ZNS_OA_ID` + `ESMS_ZNS_TEMPLATE_ID`
  (`capabilities` trả `methods.zaloOtp.available`). Trên máy dev, chế độ thử đóng vai Zalo.
- Gửi bằng API `SendZaloMessage_V5_post` của eSMS; mã do ZhaoXi tạo, đặt vào tham số
  `ESMS_ZNS_OTP_PARAM` (mặc định `otp`) của mẫu ZNS. Bảng lưu `channel = 'zalo'`,
  `provider = 'esms_zns'`; mã Zalo chỉ dùng được với `channel: "zalo"` khi xác nhận.
- **eSMS từ chối ngay** (mẫu chưa duyệt, OA chưa liên kết, hết tiền…): API trả `ZALO_OTP_FAILED`
  (`details.suggestChannel = "sms"`, `details.providerCode`), không tính vào giới hạn gửi. Giao diện
  báo rõ và hiện nút **Nhận mã qua SMS**, bấm là gửi được ngay.
- **Số không có Zalo**: Zalo chỉ báo lỗi này *sau* khi gửi (qua callback), nên lúc gửi vẫn là thành công.
  Vì vậy, sau `AUTH_OTP_ZALO_TO_SMS_SECONDS` giây (mặc định 20, ngắn hơn 60 giây gửi lại thường),
  màn nhập mã hiện **Không nhận được tin Zalo? Nhận mã qua SMS**.
- **Tự động chuyển sang SMS (tuỳ chọn, mặc định tắt)**: đặt `ESMS_ZNS_SMS_FALLBACK=1` thì backend gọi
  `MultiChannelMessage` (kênh `zalo` rồi `sms`): khi tin Zalo không tới được, chính eSMS gửi SMS
  brandname **cùng mã**. Chỉ trả tiền SMS khi SMS thật sự được gửi. Cần `ESMS_BRANDNAME`. Nên thử bằng
  một số không có Zalo trước khi bật trên production.
- Số nước ngoài gửi `channel: "zalo"` → `OTP_CHANNEL_NOT_SUPPORTED`; production chưa cấu hình ZNS →
  `ZALO_OTP_NOT_CONFIGURED`. Cả hai đều kèm `suggestChannel: "sms"`.

### Nguồn

- eSMS: https://esms.vn/chinh-sach-gia · https://developers.esms.vn/esms-api/moi-truong-test-sandbox ·
  https://developers.esms.vn/en/esms-api/send-sms-api/the-multichannel-auto-generated-otp
- SpeedSMS: https://speedsms.vn/bang-gia-dich-vu-tin-nhan-thuong-hieu-cskh/
- Stringee: https://stringeex.com/vi/blog/post/sms-brandname-vinaphone · https://stringee.com/en/use-cases/sms-brandname
- Zalo ZNS: https://adtek.agency/zalo-oa-zns-crm/ · https://helpcenter.esms.vn/cau-hoi-thuong-gap/zalo-oa ·
  https://dichvusmsvn.com/bang-gia-zalo-zns/
- Firebase: https://cloud.google.com/identity-platform/pricing · https://supertokens.com/blog/firebase-pricing ·
  https://markaicode.com/pricing/firebase-authentication-pricing/
- Twilio: https://www.twilio.com/en-us/sms/pricing/vn · https://www.twilio.com/en-us/verify/pricing ·
  https://www.twilio.com/en-us/guidelines/vn/sms · https://close.com/telephony-pricing/vietnam
- Unimatrix: https://www.unimtx.com/sms/vn
- Brandname / pháp lý: https://www.brandsvietnam.com/congdong/topic/doanh-nghiep-can-biet-checklist-ho-so-dang-ky-sms-brandname-va-zalo-zbs ·
  https://nhanh.vn/bang-gia-dich-vu-sms-marketing-n66489.html · https://viettelbinhdinh.vn/tin-nhan-thuong-hieu-viettel/ ·
  https://luatvietnam.vn/thong-tin/du-thao-nghi-dinh-chong-tin-nhan-rac-thu-dien-tu-rac-va-cuoc-goi-rac-447610-d10.html ·
  https://vnen.vn/bai-viet/phat-tin-nhan-email-goi-dien-quang-cao-nghi-dinh-330-2026

## 2. Cách hoạt động

### API (backend)

| Route | Việc |
|---|---|
| `GET /api/auth/identity/capabilities` | Cho client biết SMS có dùng được không (`methods.smsOtp.available`, `testMode`), Zalo có dùng được không (`methods.zaloOtp.available`, `testMode`, `countryCodes: ["84"]`) và Google web client ID (`methods.google.webClientId`). |
| `POST /api/auth/identity/otp/start` | `{ channel: "sms" \| "zalo", phone }` → `{ channel, challengeId, maskedPhone, codeLength, expiresInSeconds, resendAfterSeconds, testMode }`; với Zalo thêm `smsSwitchAfterSeconds`. |
| `POST /api/auth/identity/otp/verify` | `{ channel, phone, challengeId, code, role, locale, deviceId, deviceName }` → phiên đăng nhập + `isNewUser`, `mergedGuest`, `linked`, `needsProfileCompletion`. |
| `POST /api/auth/identity/google` | `{ idToken \| credential, role, locale, deviceId, deviceName }` → như trên. |

Mã nguồn chính: `lib/services/otp-identity-service.ts`, `lib/services/sms-otp-providers.ts`,
`lib/services/google-id-token.ts`, `lib/services/account-linking-service.ts`.

### Mã OTP

- Lưu trong bảng `auth_otp_challenges` (không còn lưu trong bộ nhớ — trên Vercel mỗi request có thể chạy
  ở máy khác). Chỉ lưu **HMAC** của mã (khoá `AUTH_OTP_CHALLENGE_SECRET`), không lưu mã thật.
- Hết hạn sau 5 phút; tối đa 5 lần nhập sai (đếm nguyên tử trong DB), mã đã dùng không dùng lại được,
  gửi mã mới thì mã cũ hết hiệu lực.
- Giới hạn gửi: 60 giây giữa hai lần, 5 mã/giờ và 10 mã/ngày cho mỗi số, 30 mã/giờ cho mỗi IP,
  1.000 mã/giờ toàn hệ thống. Chỉ gửi tới mã quốc gia trong `AUTH_OTP_ALLOWED_COUNTRY_CODES`
  (mặc định 84, 86, 852, 1) để chống "SMS pumping".
- Chống dò số: `otp/start` trả lời giống hệt nhau dù số đã có tài khoản hay chưa.
- Nhà cung cấp: xem "Định tuyến theo quốc gia" ở mục 1 (số VN đi eSMS trước, số nước ngoài đi Unimatrix).
- Web proxy (customer/partner) chuyển IP thật của khách kèm `AUTH_PROXY_SHARED_SECRET`; backend chỉ tin
  IP đó khi khoá khớp.

### Chế độ thử (test mode)

Không gửi SMS thật, mã cố định `AUTH_OTP_TEST_CODE` (mặc định `123456`).

- Máy dev / Vercel Preview: bật khi `AUTH_SMS_OTP_PROVIDER=test` hoặc chưa cấu hình nhà cung cấp nào.
- **Production không bao giờ bật** chế độ thử, trừ các số trong `AUTH_OTP_TEST_PHONES` (ví dụ tài
  khoản cho Apple/Google duyệt app).
- Giao diện hiện dòng "Chế độ thử nghiệm" khi đang ở chế độ này.

### Gộp tài khoản

- Cùng **số điện thoại đã xác minh** → cùng một tài khoản (cột mới `users.phone_verified_at`; số khách
  tự gõ vào hồ sơ mà chưa xác minh OTP **không** được dùng để đăng nhập).
- Cùng **Google** (`auth_identities.provider='google'`, `subject` = `sub` của Google) → cùng tài khoản.
- Google trả email **đã xác minh** trùng email đã xác minh của một tài khoản (`users.email_verified_at`)
  → vào tài khoản đó. Email tự gõ chưa xác minh thì không gộp (tránh chiếm tài khoản).
- Đang là **khách vãng lai** mà đăng nhập vào tài khoản có sẵn → đơn hàng, địa chỉ, yêu thích… của
  khách được chuyển sang tài khoản đó (`mergeGuestInto`), khách cũ được đánh dấu `merged_into_user_id`.
  Nếu là số / Google mới → tài khoản khách được nâng cấp thành tài khoản thật, giữ nguyên mọi thứ.
- Đang đăng nhập tài khoản thật mà xác minh SĐT/Google mới → gắn thêm vào tài khoản; nếu thuộc tài khoản
  khác → lỗi `IDENTITY_IN_USE`.

### Google

ID token (JWT) được kiểm tra trên server bằng khoá công khai của Google
(`https://www.googleapis.com/oauth2/v3/certs`): chữ ký RS256, `iss`, `aud` (một trong các client ID
web/iOS/Android), `exp`. **Không cần client secret.**

- Web: nút Google Identity Services (popup, FedCM).
- App: `@react-native-google-signin/google-signin` 17 (Expo config plugin, cần bản build EAS — không
  chạy trong Expo Go; khi thiếu module, nút Google tự ẩn).

### Migration

`migrations/0019_phone_google_sign_in.sql` (chỉ thêm, chạy lại được): thêm `users.phone_verified_at`,
`users.email_verified_at`, `users.merged_into_user_id`, bảng `auth_identities`, `auth_otp_challenges`,
chỉ mục duy nhất cho SĐT đã xác minh; điền `phone_verified_at` từ `phone_otp_registrations.verified_at`.

```bash
npm run db:apply:phone-google-sign-in -- --check   # chỉ xem trạng thái
npm run db:apply:phone-google-sign-in              # áp dụng (một transaction)
```

**Chưa chạy trên production.** Chạy trên Preview/Neon branch trước, sau đó mới production.

### Kiểm thử

```bash
TEST_DATABASE_URL=postgres://… npm run test:auth   # 4 test định tuyến + 34 test tích hợp (Postgres thật)
```

## 3. Biến môi trường

Chỉ tên biến; giá trị bí mật đặt trên Vercel, không commit. Xem thêm `backend/.env.example`.

**Backend (Vercel project backend)**

| Biến | Bắt buộc | Ghi chú |
|---|---|---|
| `AUTH_OTP_CHALLENGE_SECRET` | có | chuỗi ngẫu nhiên ≥ 32 ký tự |
| `AUTH_PROXY_SHARED_SECRET` | nên có | cùng giá trị ở 3 project (backend, customer, partner) |
| `GOOGLE_OAUTH_WEB_CLIENT_ID` | có | `855379016351-gl1ur283ut5s90077fcorggn9p9u4sf2.apps.googleusercontent.com` |
| `GOOGLE_OAUTH_IOS_CLIENT_ID` | có | `855379016351-9b6uu4v0k9n4soaf6tvvb0kl7qa2b558.apps.googleusercontent.com` |
| `GOOGLE_OAUTH_ANDROID_CLIENT_ID` | có | `855379016351-f6bpjij4fs6m5d1dtql61t7evr8vbv92.apps.googleusercontent.com` |
| `GOOGLE_OAUTH_EXTRA_CLIENT_IDS` | tuỳ | thêm client Android cho khoá Google Play App Signing |
| `AUTH_SMS_OTP_PROVIDER` / `AUTH_SMS_OTP_FALLBACK_PROVIDER` | có | `esms` / `unimatrix` |
| `ESMS_API_KEY`, `ESMS_SECRET_KEY`, `ESMS_BRANDNAME` | có (eSMS) | `ESMS_SMS_TYPE` (mặc định 2), `ESMS_SANDBOX` |
| `ESMS_ZNS_OA_ID`, `ESMS_ZNS_TEMPLATE_ID` | có (Zalo) | thiếu một trong hai thì nút "Nhận mã qua Zalo" không hiện |
| `ESMS_ZNS_OTP_PARAM` | tuỳ | tên tham số mã trong mẫu ZNS, mặc định `otp` |
| `ESMS_ZNS_SMS_FALLBACK` | tuỳ | `1` = eSMS tự gửi SMS cùng mã khi tin Zalo không tới; mặc định tắt |
| `AUTH_ZALO_OTP_PROVIDER` | tuỳ | `zalo_direct` \| `esms_zns` \| `off`, hoặc danh sách thử lần lượt (`zalo_direct,esms_zns`). Bỏ trống = `esms_zns` (không đổi gì). Mục 6 |
| `AUTH_OTP_ZALO_SMS_FALLBACK` | tuỳ | mặc định bật: mọi nhà cung cấp Zalo lỗi thì gửi SMS ngay; `0` = trả `ZALO_OTP_FAILED` để người dùng tự chọn SMS |
| `ZALO_APP_ID`, `ZALO_APP_SECRET`, `ZALO_OA_ID`, `ZALO_OA_REFRESH_TOKEN`, `ZALO_ZNS_OTP_TEMPLATE_ID` | có (khi dùng `zalo_direct`) | thiếu một biến thì Zalo trực tiếp không bật |
| `ZALO_ZNS_OTP_PARAM` | tuỳ | tên tham số mã trong mẫu OTP, mặc định `otp` |
| `ZALO_OA_TOKEN_ENCRYPTION_KEY` | nên có | chuỗi ngẫu nhiên dài; mã hóa token lưu trong DB (AES-256-GCM) |
| `AUTH_OTP_ZALO_TO_SMS_SECONDS` | tuỳ | sau bao nhiêu giây được đổi từ Zalo sang SMS, mặc định 20 |
| `AUTH_OTP_SMS_TEMPLATE` | nên có | nội dung tin, `{code}` là mã; phải khớp mẫu đã đăng ký brandname |
| `UNIMTX_ACCESS_KEY_ID`, `UNIMTX_ACCESS_KEY_SECRET`, `UNIMTX_SMS_SIGNATURE` | có (dự phòng) | đã có |
| `AUTH_OTP_ALLOWED_COUNTRY_CODES`, `AUTH_OTP_RESEND_SECONDS`, `AUTH_OTP_MAX_*` | tuỳ | mặc định trong `.env.example` |
| `AUTH_OTP_TEST_PHONES`, `AUTH_OTP_TEST_CODE` | tuỳ | số dùng cho duyệt app |

**Web customer / partner:** `AUTH_PROXY_SHARED_SECRET`; partner thêm `NEXT_PUBLIC_ZHAOXI_CUSTOMER_URL`
(trang chứa `/terms`, `/privacy`). Google web client ID lấy từ backend qua `capabilities`.

**App (EAS):** `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`,
`EXPO_PUBLIC_CUSTOMER_WEB_URL` (đã có giá trị mặc định trong `app.config.ts`).

## 4. Việc anh/chị cần tự làm

1. **Google Cloud (project `zhaoxi-516310`)** — client ID web/iOS/Android đã tạo.
   - Màn hình đồng ý (consent screen) đang ở chế độ *Testing*: chỉ tài khoản test đăng nhập được. Cần thêm
     link trang chủ, `/privacy`, `/terms` rồi bấm **Publish app**.
   - Muốn thử web trên máy (`http://localhost:3000`…) thì thêm origin đó vào client web.
   - Phát hành Android qua Google Play có *Play App Signing*: tạo thêm một client Android với SHA-1 của
     khoá ký Play (Play Console → App integrity), đưa ID vào `GOOGLE_OAUTH_EXTRA_CLIENT_IDS`.
2. **eSMS.vn**: mở tài khoản doanh nghiệp, đăng ký brandname CSKH (3–5 ngày), đăng ký mẫu tin OTP, nạp
   tiền; lấy API key/secret đặt vào Vercel. Trong lúc chờ brandname, Unimatrix vẫn gửi được.
3. **Vercel**: đặt các biến ở mục 3 cho backend, customer, partner (Preview trước, Production sau).
4. **Migration**: chạy `npm run db:apply:phone-google-sign-in` trên Neon (branch preview trước).
5. **App**: build mới bằng EAS (thư viện Google Sign-In là native, cần bản build mới, không cập nhật qua
   OTA được).
6. **Nội dung pháp lý** của `/terms` và `/privacy` (làm ở nhánh khác) cần được người phụ trách duyệt.
7. **Bật nhận mã qua Zalo**: xem mục 5.

## 5. Bật nhận mã qua Zalo (ZNS): việc anh/chị tự làm

Khi chưa làm xong các bước này, app và web vẫn chạy như cũ: chỉ có SMS, nút Zalo không hiện.

1. **Tạo Zalo Official Account (OA)** tại https://oa.zalo.me bằng tài khoản Zalo của doanh nghiệp, đặt
   tên và ảnh đại diện ZhaoXi.
2. **Xác thực OA** (bắt buộc để gửi ZNS): trong trang quản lý OA chọn *Xác thực*, nộp giấy phép kinh
   doanh và giấy tờ người đại diện; Zalo duyệt trong vài ngày làm việc.
3. **Liên kết OA với eSMS**: đăng nhập https://account.esms.vn → mục Zalo OA / ZNS → *Thêm OA*, cấp quyền
   cho eSMS. Sau đó lấy **OA ID** (dãy số) để đặt vào `ESMS_ZNS_OA_ID`.
4. **Đăng ký mẫu ZNS loại OTP** qua eSMS (hoặc nhờ nhân viên kinh doanh eSMS): nội dung ví dụ
   "Mã xác thực ZhaoXi của bạn là <otp>. Mã có hiệu lực 5 phút, không chia sẻ cho người khác."
   Tham số chứa mã đặt tên **`otp`** (nếu đặt tên khác thì đặt tên đó vào `ESMS_ZNS_OTP_PARAM`). Zalo
   duyệt mẫu khoảng **1–2 ngày làm việc**; khi duyệt xong sẽ có **Template ID** để đặt vào
   `ESMS_ZNS_TEMPLATE_ID`.
5. **Nạp tiền** vào tài khoản eSMS (ZNS ≈ 400đ/tin, trừ chung số dư với SMS).
6. **Thử trước**: trên Vercel *Preview* đặt `ESMS_ZNS_OA_ID`, `ESMS_ZNS_TEMPLATE_ID`, có thể thêm
   `ESMS_SANDBOX=true` để eSMS nhận yêu cầu mà không gửi, không tính tiền. Bỏ sandbox rồi thử với số
   của mình: chọn **Nhận mã qua Zalo**, kiểm tra tin tới Zalo.
7. **Production**: đặt hai biến trên cho project backend `zhaoxi-app` (Production), redeploy. Muốn eSMS
   tự gửi SMS khi người dùng không có Zalo thì đặt thêm `ESMS_ZNS_SMS_FALLBACK=1` (nên thử với một số
   không dùng Zalo trước).
8. Kiểm tra: `GET https://api.zhaoxi.trieuhymedia.net/api/auth/identity/capabilities` phải có
   `"zaloOtp": { "available": true, "testMode": false, … }`.

## 6. Gửi mã Zalo thẳng qua API của Zalo (`zalo_direct`)

Thay đường eSMS → Zalo bằng gọi thẳng API ZNS của Zalo qua OA **Zhaoxi - Triệu Hỷ** (OA ID
589682777627162551): trả theo tin cho ZBS, không cần gói tháng của eSMS. Mã SMS dự phòng (eSMS
brandname / Unimatrix) và quy tắc chọn tuyến rẻ nhất theo quốc gia **không đổi**.

### Cách hoạt động

- Gọi `POST https://business.openapi.zalo.me/message/template` (header `access_token`) với
  `phone` dạng `84xxxxxxxxx`, `template_id`, `template_data` = `{ "otp": "<mã>" }`, `tracking_id`
  (mã thử thách bỏ dấu gạch). Mã do ZhaoXi tạo và kiểm tra, như các nhà cung cấp "message" khác.
  Nguồn: tài liệu ZBS Template Message, đọc ngày 10/12/2026 (developers.zalo.me).
- **Token OA** (`lib/services/zalo-oa-token-service.ts`): access token sống 25 giờ; mỗi lần làm mới
  Zalo trả **cả access token lẫn refresh token mới** và refresh token cũ **chết ngay** (chỉ dùng một
  lần, hiệu lực 3 tháng). Vì vậy cặp token hiện tại nằm trong bảng `zalo_oa_tokens` (migration
  0023) để mọi máy chủ Vercel cùng đọc, và việc làm mới có khóa (`pg_advisory_xact_lock`) nên hai
  máy không bao giờ dùng chung một refresh token. Làm mới khi access token còn dưới 10 phút, và một
  lần nữa nếu Zalo trả `-124` (token không hợp lệ). `ZALO_OA_REFRESH_TOKEN` chỉ để **khởi tạo**; sau
  đó bản trong DB thắng, trừ khi anh/chị đổi giá trị biến này (cấp quyền lại cho OA) thì hệ thống
  khởi tạo lại từ giá trị mới.
- **Lỗi → SMS**: số không có Zalo (`-118`), hết tiền ZBS (`-115`/`-137`), token hỏng, Zalo sập…
  đều khiến backend gửi **cùng thử thách đó** bằng SMS ngay (không cần bấm lại). Phản hồi
  `otp/start` khi đó có `channel: "sms"` và `fellBackFrom: "zalo"`; app và web đã dùng
  `channel` trả về nên nhập mã bình thường. Không còn SMS nào khả dụng thì trả `ZALO_OTP_FAILED`
  như cũ. Tắt tự chuyển bằng `AUTH_OTP_ZALO_SMS_FALLBACK=0`.
- Log chỉ có mã lỗi Zalo (`[otp.zalo_direct] rejected { error: -118 }`), không có số điện thoại, mã
  OTP, app secret hay token.
- **Thời hạn mã**: backend là 5 phút (`OTP_CODE_TTL_SECONDS = 300`; Unimatrix `ttl: 300`); app và web
  không ghi cứng số phút, chỉ đọc `expiresInSeconds`. Mẫu Zalo ghi "5 phút" nên khớp. **Đừng tăng**
  hằng số này mà chưa sửa mẫu Zalo (có test canh).

### Bật / tắt / quay về eSMS

| Muốn | Đặt `AUTH_ZALO_OTP_PROVIDER` |
|---|---|
| Dùng Zalo trực tiếp | `zalo_direct` |
| Dùng Zalo trực tiếp, lỗi thì thử eSMS ZNS rồi mới SMS | `zalo_direct,esms_zns` |
| **Quay về eSMS** (rollback, không cần redeploy code) | `esms_zns` hoặc bỏ trống |
| Tắt Zalo, chỉ còn SMS | `off` |

### Việc anh/chị tự làm (không phải code)

1. **ZBS** (https://account.zalo.solutions): liên kết OA với ZBS Account. OA phải là OA **đã xác
   thực**, người làm phải là quản trị viên của cả OA lẫn ZBS. Chưa rõ việc liên kết OA vào ZBS có
   xung đột với kết nối eSMS hiện có hay không: nên thử bằng một OA/số thử hoặc hỏi support@zalo.solutions
   trước khi chuyển production; giữ `AUTH_ZALO_OTP_PROVIDER=esms_zns` cho tới khi thử xong.
2. **Template**: tạo mẫu loại **"Mẫu chứa mã xác thực"** (OTP), nội dung có "hiệu lực 5 phút", tham số
   mã tên `otp` (khác thì đặt `ZALO_ZNS_OTP_PARAM`). Chờ duyệt, lấy **Template ID** →
   `ZALO_ZNS_OTP_TEMPLATE_ID`. Lỗi `-131` nghĩa là mẫu chưa được duyệt, `-117` là mẫu thuộc OA/app khác.
   Mẫu OTP chỉ gửi được qua số điện thoại (không qua UID), điều này không ảnh hưởng luồng này.
3. **Nạp tiền ZBS** (lỗi `-115`/`-137` là hết số dư). Giá ZNS OTP: bảng giá ghi 300đ/tin chưa VAT, nhưng
   mục 1 ở trên ghi ≈ 400đ từ 11/2026, hãy đối chiếu https://zalo.solutions/business-message/pricing.
4. **Zalo app** (https://developers.zalo.me): tạo app, **kích hoạt** app (`-103`), liên kết với OA, xin
   quyền **"Gửi tin qua số điện thoại"** (`-138` nếu chưa được duyệt). Lấy **App ID** và **Secret key**
   (`ZALO_APP_ID`, `ZALO_APP_SECRET`).
5. **Lấy refresh token**: cấp quyền cho app trên OA (OAuth v4, hoặc công cụ API Explorer → loại
   *OA Access Token*), sao chép **refresh token** → `ZALO_OA_REFRESH_TOKEN`. Làm nhanh sau khi lấy:
   refresh token chỉ dùng một lần, nếu đã bấm làm mới ở nơi khác thì phải lấy lại.
6. **Migration** (trước khi bật, Neon branch preview trước): `npm run db:apply:zalo-oa-tokens`
   (`-- --check` chỉ báo trạng thái).
7. **Vercel** (project backend, Preview trước): đặt các biến `ZALO_*` ở mục 3 (đặt cả
   `ZALO_OA_TOKEN_ENCRYPTION_KEY` **trước lần gửi đầu tiên**; đổi khóa về sau thì cặp token cũ không đọc
   được và phải lấy lại refresh token), rồi đặt `AUTH_ZALO_OTP_PROVIDER=zalo_direct`, redeploy.
8. **Thử**: `GET …/api/auth/identity/capabilities` phải có `"zaloOtp": { "available": true,
   "testMode": false }`; chọn **Nhận mã qua Zalo** bằng số của mình, rồi bằng một số không dùng Zalo
   (phải nhận SMS ngay, log có `Zalo failed, code sent by SMS`).

### Lưu ý vận hành

- Refresh token hết hạn sau 3 tháng nếu **không** làm mới lần nào; mỗi lần gửi OTP (khi access token
  còn dưới 10 phút) là một lần làm mới, nên với lượng đăng nhập bình thường không phải lo. Nếu một
  quãng dài không ai nhận mã Zalo, hãy gửi thử một mã hoặc lấy refresh token mới.
- Rất hiếm: Zalo đã đổi token nhưng ghi vào DB thất bại ngay lúc đó → cặp token mất, người dùng vẫn
  nhận SMS (tự chuyển), và cần lấy refresh token mới đặt vào `ZALO_OA_REFRESH_TOKEN`.
- Lỗi `-133` (không gửi 22h–7h) áp dụng cho loại tin bị giới hạn giờ; tin OTP/xác thực chưa thấy
  nằm trong nhóm này nhưng hãy thử một mã ban đêm. Nếu bị chặn, bản tự chuyển sang SMS vẫn lo.
