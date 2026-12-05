# Đăng nhập bằng Google và số điện thoại (OTP SMS)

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
| `GET /api/auth/identity/capabilities` | Cho client biết SMS có dùng được không (`methods.smsOtp.available`, `testMode`) và Google web client ID (`methods.google.webClientId`). |
| `POST /api/auth/identity/otp/start` | `{ channel: "sms", phone }` → `{ challengeId, maskedPhone, codeLength, expiresInSeconds, resendAfterSeconds, testMode }`. |
| `POST /api/auth/identity/otp/verify` | `{ phone, challengeId, code, role, locale, deviceId, deviceName }` → phiên đăng nhập + `isNewUser`, `mergedGuest`, `linked`, `needsProfileCompletion`. |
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
- Nhà cung cấp: thử lần lượt chính → dự phòng; số +86 đi Unimatrix trước.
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
TEST_DATABASE_URL=postgres://… npm run test:auth   # 22 test tích hợp (Postgres thật)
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
