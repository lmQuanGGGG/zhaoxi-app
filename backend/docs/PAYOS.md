# Thanh toán QR PayOS (VietQR)

Khách chọn **"Chuyển khoản QR"** khi đặt đơn và nhận một mã VietQR thật của PayOS. Mọi app ngân hàng
Việt Nam đều quét được mã này. Khi tiền vào, PayOS gọi webhook của ZhaoXi. Lúc đó thanh toán và đơn
được cập nhật, khách và cửa hàng nhận push. Không ai phải xác nhận tay như luồng chuyển khoản cũ.

Mã nguồn: `lib/payments/payos/`. Webhook: `app/api/payos/webhook/route.ts`.

---

## ⚠️ Trước hết: tạo kênh thanh toán riêng cho ZhaoXi

**Mỗi kênh thanh toán PayOS chỉ có một webhook URL.** Nếu dùng chung kênh với dự án khác (ví dụ
GenreForge) và đổi webhook sang ZhaoXi, dự án kia sẽ **không nhận được thông báo thanh toán nữa**.

Nên làm như sau. Tài khoản PayOS vẫn dùng chung được, chỉ cần tách kênh:

1. Vào <https://my.payos.vn>, đăng nhập bằng tài khoản PayOS hiện có.
2. Mở **Kênh thanh toán → Tạo kênh thanh toán**, đặt tên ví dụ "ZhaoXi", rồi chọn tài khoản ngân hàng nhận tiền.
3. Mở kênh vừa tạo và lấy **Client ID**, **Api Key**, **Checksum Key**. Đây là bộ khoá dành riêng cho ZhaoXi.

Nếu buộc phải dùng chung kênh:

- Đừng đổi webhook của kênh đó.
- ZhaoXi vẫn tự cập nhật trạng thái bằng cách hỏi PayOS: khi màn QR đang mở (vài giây một lần),
  khi khách quay lại từ trang PayOS, và trong lượt quét nền. Cách này chậm hơn webhook nhưng không mất đơn.
- `orderCode` của ZhaoXi được sinh để không trùng với dự án kia. Nếu trùng, PayOS trả mã 231
  và ZhaoXi tự đổi sang mã khác.

---

## 1. Biến môi trường (đặt trên Vercel, project backend)

Vào **Vercel → Project backend → Settings → Environment Variables**, thêm cho Production (và Preview nếu muốn thử):

| Biến | Bắt buộc | Ý nghĩa |
| --- | --- | --- |
| `PAYOS_CLIENT_ID` | ✅ | Client ID của kênh thanh toán ZhaoXi |
| `PAYOS_API_KEY` | ✅ | Api Key của kênh |
| `PAYOS_CHECKSUM_KEY` | ✅ | Checksum Key: ký và kiểm tra chữ ký webhook |
| `PAYOS_ORDER_EXPIRES_MINUTES` | | Thời hạn trả tiền một đơn, mặc định `15` (từ 5 đến 1440) |
| `ZHAOXI_BACKEND_PUBLIC_URL` | | URL công khai của backend, mặc định `https://zhaoxi-app-puce.vercel.app` |
| `ZHAOXI_CUSTOMER_PUBLIC_URL` | | URL web khách, để trang "quay lại từ PayOS" có nút xem đơn trên web |
| `PAYOS_API_BASE_URL` | | Chỉ đặt khi cần thử với máy chủ khác; mặc định `https://api-merchant.payos.vn` |

Lưu ý:

- **Không commit khoá vào repo, không dán vào chat.** `.env.example` chỉ có tên biến.
- Thiếu một trong ba khoá bắt buộc thì ZhaoXi coi như chưa bật PayOS: app ẩn lựa chọn QR,
  `GET /api/payments/capabilities` trả `payosQr: false`.
- Đổi biến xong phải **Redeploy** thì mới có hiệu lực.

## 2. Tạo bảng trong database (một lần)

```bash
cd backend
npm run db:apply:payos -- --check   # chỉ xem trạng thái
npm run db:apply:payos              # tạo bảng payos_payment_links (idempotent)
```

Migration nằm ở `migrations/0017_payos_payment_links.sql`. Nó chỉ thêm bảng mới, không sửa bảng cũ.
Phải chạy **trước** khi đặt khoá PayOS trên production.

## 3. Khai báo webhook

URL webhook duy nhất của ZhaoXi:

```
https://zhaoxi-app-puce.vercel.app/api/payos/webhook
```

(thay domain nếu backend dùng domain khác)

Có hai cách khai báo:

- **Trên web:** my.payos.vn → kênh ZhaoXi → **Webhook** → dán URL → **Lưu**. PayOS sẽ gửi thử
  một lần và ZhaoXi trả 200.
- **Bằng lệnh**, khi máy có sẵn ba biến PayOS:
  ```bash
  npm run payos:confirm-webhook
  ```

Muốn kiểm tra URL đã deploy chưa, mở URL đó bằng trình duyệt. Kết quả đúng là `{"success":true,"endpoint":"payos-webhook"}`.

## 4. Thử bằng giao dịch nhỏ

1. Tạo một món hoặc dịch vụ giá nhỏ (ví dụ 2.000đ–10.000đ) ở gian hàng thử.
2. Trong app ZhaoXi, đặt món đó và chọn **Chuyển khoản QR**.
3. Màn đơn hàng hiện mã QR thật kèm ngân hàng, chủ tài khoản, số tài khoản, số tiền, nội dung
   chuyển khoản (đều sao chép được) và đồng hồ đếm ngược.
4. Quét QR bằng app ngân hàng trên máy khác, hoặc chụp màn hình / bấm **Lưu QR vào thư viện ảnh**,
   rồi trong app ngân hàng chọn Quét QR → chọn ảnh. App và web **không bao giờ mở trang web PayOS**:
   mọi thứ để thanh toán nằm ngay trên màn đơn hàng.
5. Trong vài giây, app tự chuyển sang **Đã thanh toán** và khách nhận push "✅ Đã thanh toán".
   Cửa hàng nhận push "💳 Đơn mới đã thanh toán QR" và lúc này mới thấy đơn trong danh sách.
6. Kiểm tra trên my.payos.vn → **Giao dịch**: thấy giao dịch với mã đơn bắt đầu bằng `ZX`.

Thử thêm:

- **Hết hạn:** đặt `PAYOS_ORDER_EXPIRES_MINUTES=5`, đặt đơn rồi không trả. Sau khoảng 5–6 phút,
  đơn và thanh toán chuyển sang huỷ và khách nhận push "⌛ Mã QR đã hết hạn".
- **Huỷ:** bấm **Huỷ đơn** ở màn QR. Link PayOS bị huỷ và đơn chuyển sang huỷ.

Nếu không thấy cập nhật, xem log Vercel với từ khoá `[payos]`, rồi kiểm tra theo thứ tự:

- Đã chạy migration chưa.
- Webhook URL có đúng không.
- Ba khoá có thuộc cùng một kênh không. Sai Checksum Key thì webhook bị trả 400.

---

## Cách hoạt động

### Luồng đơn hàng

```
Khách đặt đơn (paymentMethod = "payos_qr")
  → service_requests "assigned"; payment_transactions "awaiting_payment", expires_at = hạn trả
  → Cửa hàng CHƯA thấy đơn và chưa nhận được đơn (409 PAYOS_PAYMENT_REQUIRED)
App mở QR: POST /api/payments/{paymentId}/payos
  → tạo link PayOS (orderCode duy nhất), trả qrCode + qrDataUrl + checkoutUrl
Khách trả tiền
  → PayOS POST /api/payos/webhook (kiểm tra chữ ký bằng PAYOS_CHECKSUM_KEY)
  → payment "paid", đơn: details.paymentStatus = "paid", lịch sử PAYMENT_PAYOS_PAID
  → push cho khách, push "đơn mới đã thanh toán" cho cửa hàng
  → cửa hàng nhận đơn như bình thường
Hết hạn hoặc khách huỷ
  → huỷ link ở PayOS; payment "cancelled"; đơn "cancelled" (PAYMENT_PAYOS_EXPIRED / _CANCELLED); push khách
Tiền vẫn về sau khi đơn đã huỷ (hiếm)
  → đơn giữ trạng thái huỷ, ghi details.paymentException = PAYOS_PAID_AFTER_CANCEL (requiresRefund)
    để hoàn tiền thủ công
```

Luồng cũ giữ nguyên: COD, chuyển khoản bằng QR tĩnh của cửa hàng (khách báo đã chuyển, cửa hàng xác nhận)
và WeChat Pay không thay đổi.

### Chống xử lý trùng và an toàn

- **Chữ ký:** webhook sai chữ ký trả 400 và không ghi gì. So sánh chữ ký theo thời gian hằng.
- **Lặp lại:** mỗi giao dịch PayOS là một dòng `payment_provider_events (provider='payos', provider_event_id='{orderCode}:{reference}')`.
  PayOS gửi lại hoặc gửi đồng thời thì chỉ lần đầu được xử lý; các lần sau trả `duplicate` (200).
- **Một handler, một lần:** mỗi trạng thái cuối của link (`paid` / `cancelled` / `expired`) chạy handler
  đúng một lần (`handled_at`). Handler chạy trong cùng transaction với việc ghi sự kiện, nên lỗi giữa chừng
  sẽ rollback toàn bộ và PayOS (hoặc lượt đồng bộ) gửi lại.
- **Số tiền:** chuyển thiếu thì không đánh dấu đã trả. ZhaoXi hỏi lại PayOS, nếu nhiều lần chuyển cộng
  lại đủ thì PayOS báo PAID.
- **Không tin client:** app không tự đặt được `paymentStatus`; backend xoá các trường thanh toán do client gửi lên.
- **Mất webhook:** khi màn QR đang mở, `GET /api/payments/{id}/payos` hỏi PayOS (tối đa mỗi 8 giây một
  link). Trang quay lại từ PayOS và lượt quét nền (mỗi 15 giây, cùng nhịp với timer đơn) cũng tự đối chiếu.
- **Không bao giờ in khoá:** log chỉ ghi mã lỗi PayOS và `orderCode`.

### API

| Method | Đường dẫn | Ai | Việc |
| --- | --- | --- | --- |
| `POST` | `/api/payments/{paymentId}/payos` | khách | Lấy QR (tạo lần đầu, các lần sau dùng lại) |
| `GET` | `/api/payments/{paymentId}/payos` | khách / cửa hàng / admin | Trạng thái; hỏi PayOS khi QR đang mở |
| `DELETE` | `/api/payments/{paymentId}/payos` | khách | Huỷ QR và đơn chưa trả |
| `POST` | `/api/payos/webhook` | PayOS | Webhook duy nhất, cho mọi mục đích |
| `GET` | `/api/payos/return` | trình duyệt | Trang PayOS chuyển về sau khi trả hoặc huỷ; mở lại app |

Dữ liệu trả về (`data.checkout`):

- `status`
- `amount`
- `description`: nội dung chuyển khoản, tối đa 9 ký tự
- `expiresAt`
- `qrCode`: chuỗi VietQR
- `qrDataUrl`: ảnh PNG
- `checkoutUrl`: trang PayOS. App và web ZhaoXi không dùng (khách không bị đưa ra web ngoài);
  vẫn trả về cho các purpose khác nếu cần
- `accountNumber`
- `accountName`
- `bankBin`, `bankName`: tên ngắn của ngân hàng nhận theo BIN NAPAS (`lib/payments/payos/banks.ts`)

`qrCode`, `qrDataUrl` và `checkoutUrl` chỉ có khi link còn mở.

---

## Cho mục đích khác (ví dụ phí sàn gian hàng)

Mọi khoản thu qua PayOS dùng chung một webhook. Mỗi link có một `purpose` (mục đích). Một mục đích
mới chỉ cần đăng ký handler:

```ts
// lib/payments/payos/purposes/store-platform-fee.ts
import { PAYOS_PURPOSES, registerPayosPurpose } from "@/lib/payments/payos/registry";

registerPayosPurpose(PAYOS_PURPOSES.storePlatformFee, {
  async onPaid({ tx, link }) {
    // link.referenceId = id hoá đơn phí sàn; link.amountPaid; dùng `tx` cho mọi câu lệnh DB
    // ... đánh dấu hoá đơn đã trả, gia hạn gian hàng ...
    return () => { /* push / email sau khi commit */ };
  },
  async onClosed({ tx, link, reason }) { /* "expired" | "cancelled" */ },
});
```

Sau đó:

- Thêm `import "@/lib/payments/payos/purposes/store-platform-fee";` vào `lib/payments/payos/index.ts`.
  Webhook import file này, nên handler được đăng ký trước khi webhook tới.
- Tạo QR bằng `openPayosLink({ purpose: PAYOS_PURPOSES.storePlatformFee, referenceId, amount: 1_000_000,
  description: payosDescription("PHI", referenceId), expiresAt, returnUrl, cancelUrl })`.
  Hàm này trả link đang mở nếu đã có, nên gọi lại nhiều lần vẫn an toàn.
- Hiển thị QR bằng `payosCheckoutView(link)`; đồng bộ trạng thái bằng `syncPayosLink(link)`.

Handler phải idempotent. Nó chạy một lần cho mỗi trạng thái cuối, nhưng có thể chạy lại nếu trước đó
bị lỗi. Link đã trả tiền mà chưa có handler (deploy handler sau khi tiền về) sẽ được lượt quét nền xử lý
khi handler đã có (`handled_at` vẫn trống).

## Giới hạn hiện tại

- **Hoàn tiền làm thủ công** trên app ngân hàng. PayOS không có API hoàn tiền cho VietQR. Hai trường hợp
  cần hoàn: đơn có `paymentException.requiresRefund`, và đơn đã trả mà cửa hàng huỷ.
- Một đơn có một hạn trả tiền. Hết hạn thì đơn bị huỷ và khách đặt lại.
