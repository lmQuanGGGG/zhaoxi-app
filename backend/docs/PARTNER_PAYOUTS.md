# Doanh thu Partner theo tháng và trả tiền cho Partner

Admin xem doanh thu từng gian hàng (mọi loại: nhà hàng, visa, thuê xe…) theo tháng dương lịch giờ Việt Nam.
Màn này cho biết tiền đang ở đâu, hoa hồng bao nhiêu, và số ròng admin phải trả Partner hoặc Partner phải nộp admin.
Admin ghi nhận "đã trả" kèm ngày chuyển và ghi chú. Partner chỉ xem được, không sửa được.

- Admin: tab **Đối soát & phí** → khối **Doanh thu Partner theo tháng**. Bấm một gian hàng để xem từng đơn.
- Partner: **Đối soát** → **Doanh thu theo tháng**.

Mã nguồn:

- Công thức (hàm thuần, có test): `lib/services/partner-monthly-statement.ts`
- Đọc dữ liệu, ghi trạng thái trả: `lib/services/partner-monthly-statement-service.ts`

## Số liệu lấy từ đâu

Chỉ lấy từ `service_requests` (đơn `completed`), lịch sử trạng thái (thời điểm hoàn thành), `payment_transactions`
và `payos_payment_links`. Không dùng số do app gửi lên.

| Trường hợp | Có tính không | Tiền đang ở |
| --- | --- | --- |
| PayOS QR, payment `paid` (hoặc link PayOS `paid`) | Có | Admin (tài khoản PayOS) |
| PayOS QR chưa nhận tiền | Không (liệt kê ở "Đơn không tính") | — |
| Tiền mặt (`cash_on_delivery`) | Có | Partner |
| QR riêng của cửa hàng (`bank_transfer`) | Có | Partner |
| Đơn hoàn tiền (payment `refunded`) | Không | — |
| Đơn huỷ / từ chối | Không (không phải đơn hoàn thành) | — |

Đơn thuộc tháng theo **thời điểm hoàn thành**, không theo lúc đặt.

## Công thức mỗi đơn

- `storeRevenue`: tiền món/dịch vụ sau giảm giá, chưa gồm ship. Hoa hồng tính trên số này.
- `deliveryToStore`: phí ship khách trả. Cửa hàng tự gọi Xanh SM/Grab (`external_manual`), nên khoản này thuộc cửa hàng.
  Nếu đơn có `driverDispatchRequired: true` (nền tảng điều tài xế) thì ngược lại: trừ phần trợ giá ship của cửa hàng.
- `commission`: phí nền tảng **đang hiệu lực lúc đơn hoàn thành** (xem mục "Phí nền tảng").
- `partnerShare = storeRevenue + deliveryToStore − commission`: phần của Partner.
- Đơn PayOS: admin nợ Partner `partnerShare`.
- Đơn tiền mặt / QR riêng: Partner đã giữ `customerPaid`, nên nợ admin `customerPaid − partnerShare`. Với đơn cửa hàng tự giao, khoản này chính là hoa hồng.

Ròng của tháng = tổng phần admin nợ − tổng phần Partner nợ. Số dương thì admin chuyển cho Partner, số âm thì Partner nộp cho admin.

## Phí nền tảng (hoa hồng)

- Một **mức chung** cho mọi gian hàng, mọi loại (đồ ăn, thuê xe, nhà ở…), và tuỳ chọn **mức riêng** cho từng gian hàng.
- Hiện tại: **25%** doanh thu gian hàng. Nếu chưa từng lưu mức chung nào, hệ thống cũng tính 25% (`DEFAULT_PLATFORM_COMMISSION_BPS`).
- Thứ tự chọn: mức riêng đang bật → mức chung (tắt mức chung = không thu) → mặc định 25%.
- Chỗ chỉnh: admin, tab **Đối soát & phí** → khối **Doanh thu Partner theo tháng** → ô **Phí nền tảng** (mức chung).
  Mức riêng: bấm một gian hàng → **Phí nền tảng của gian hàng** → "Lưu mức riêng" hoặc "Dùng mức chung".
- **Không sửa lịch sử.** Mỗi lần đổi, phiên bản đang hiệu lực được đóng (`effective_to` = lúc đổi) và một phiên bản mới bắt đầu từ lúc đó.
  Không lùi ngày được. Nhờ vậy các tháng đã tính hoặc đã trả giữ nguyên số. Đơn dùng mức phí của thời điểm hoàn thành.
- Partner thấy mức phí của tháng đang xem (và mức hiện tại nếu đã đổi), chỉ xem. API `PUT /api/admin-commission-policies` chỉ cho admin.
- `GET /api/admin-commission-policies` chỉ trả các phiên bản đang/ sắp hiệu lực; các phiên bản đã đóng vẫn nằm trong bảng để tính tháng cũ.

## Ghi nhận đã trả

- Chỉ đánh dấu được khi tháng đã kết thúc, và tháng đó có đơn.
- Bảng `partner_monthly_payouts` lưu một dòng cho mỗi gian hàng và tháng. Mỗi lần đánh dấu hoặc bỏ đánh dấu đều ghi `operations_audit_logs` (area `partner_monthly_payout`).
- Khi đánh dấu, hệ thống lưu số ròng lúc đó. Nếu sau này có thay đổi (đơn hoàn thành muộn, hoàn tiền), màn hiện "Số liệu đổi sau khi trả" để admin đối soát lại.

## API

| Method | Đường dẫn | Ai |
| --- | --- | --- |
| `GET` | `/api/admin-partner-statements?month=YYYY-MM[&format=csv]` | admin |
| `GET` | `/api/admin-partner-statements/{organizationId}?month=YYYY-MM[&format=csv]` | admin |
| `PUT` | `/api/admin-partner-statements/{organizationId}/payout` `{ month, paidOn, note }` | admin |
| `DELETE` | `/api/admin-partner-statements/{organizationId}/payout` `{ month, note? }` | admin |
| `GET` | `/api/partner-revenue-statements?organizationId=&month=YYYY-MM[&format=csv]` | Partner, chỉ gian hàng mình là thành viên |

API của Partner chỉ có `GET`. Mọi API ghi đều kiểm tra vai trò `admin` ở backend.

## Migration (chạy một lần, cần chủ dự án đồng ý)

```bash
cd backend
npm run db:apply:partner-payouts -- --check   # chỉ xem trạng thái
npm run db:apply:partner-payouts              # tạo bảng partner_monthly_payouts + mức phí chung 25% nếu chưa có (idempotent)
```

File: `migrations/0022_partner_monthly_payouts.sql`. Migration chỉ thêm: bảng mới, và một dòng mức phí chung 25% đang bật
**chỉ khi** chưa có chính sách chung nào (đã có thì không đụng). Không sửa bảng cũ. Phải chạy **trước** khi deploy backend có màn này.
Nếu chưa chạy migration thì màn doanh thu báo lỗi tải.

## Test

```bash
npm run test:partner-statements   # cần TEST_DATABASE_URL trỏ Postgres local đã có schema
```
