# Đồng bộ web khách (`frontend/apps/customer`) với app (`customer-mobile`)

Ảnh trước/sau chụp bằng Chromium (Playwright), tài khoản khách, tiếng Việt, `deviceScaleFactor: 2`:

- Khổ điện thoại 390×844: `mobile-390-{home,orders,profile,services}.jpg`
  Trang chủ và Trung tâm dịch vụ có thêm cột **App** (ảnh iOS ngày 15/11 trong `artifacts/customer-appstore-iphone-6.3/`).
  Đơn hàng và Tài khoản không có ảnh app mới (phiên này không có bản build simulator; bộ `customer-mobile-ui-compare/` ngày 31/10 là giao diện app cũ nên không dùng), đối chiếu theo code app.
- Khổ máy tính 1440×900: `desktop-1440-{home,orders,profile,services}.jpg`.

"Web trước" là nhánh `claude/web-perf-64e74d` (gốc của nhánh này), "Web sau" là nhánh này. Nút tròn "N" góc dưới trái là chỉ báo của `next dev`, không có ở bản build.

## Bảng chỗ lệch

| Hạng mục | App | Web trước | Web sau |
|---|---|---|---|
| Icon dịch vụ | Tranh 3D đất sét vẽ bằng SVG (`service-icons.tsx`) | 10 ảnh `.webp` kiểu khác (đĩa nĩa, nhà xanh, xe xanh lá…) | Cùng tranh SVG của app, sinh từ chính file app (`packages/ui`, `ServiceArt3D`/`ServiceTile3D`); bỏ 10 file webp (~90 KB) |
| Icon thanh dưới / thanh trên | Nét `icons.tsx` (stroke 1.85, currentColor) | Bộ nét riêng của web (`CustomerIcon.tsx`) | `CustomerIcon` dùng `ZxIcon` — path lấy thẳng từ `zxIconPaths` của app |
| Icon menu / trạng thái / emoji | `Art3D` (đơn, yêu thích, ưu đãi, chuông…) | Emoji (🔔🚚💳📍👋✏️…) và ô vuông nét | `Art3D`, `MenuArt3D`, `StatusArt3D` ở trang chủ, đơn hàng, chi tiết đơn, tài khoản, dữ liệu cá nhân |
| Màu | Đầu trang petrol `#00323A`, xanh thương hiệu `#0FAF7A`, chữ `#18211E`, cam san hô "Xem thêm" | Đầu trang kem sáng, nền xám nhạt | Token app trong `app/app-parity.css`; đầu trang petrol, "Xem thêm" cam san hô, bảng màu dịch vụ theo `SERVICE_PALETTES` |
| Bóng / viền | Thẻ không viền, bóng `0 10px 34px rgba(15,23,42,.075)` | Viền mảnh + bóng | Không viền, bóng mềm của app (thẻ, ô đơn, hàng dịch vụ, tài khoản) |
| Bo góc | Thẻ 20–24, dock 32, nút kính 17 | 14–18 | Theo app |
| Thanh trên | Petrol, nút kính mờ viền trắng | Kem, nút trắng | Petrol mờ `blur(22px)`, nút Liquid Glass |
| Thanh dưới (dock) | Liquid Glass 268×64, có nhãn, thấu kính xanh bạc hà | Kính trắng, không nhãn, chấm sáng | 268×64, nhãn "Trang chủ / Đơn hàng / Tin nhắn / Cá nhân" (5 ngôn ngữ), thấu kính `rgba(15,175,122,.13)` |
| Đầu trang con | Dải petrol mờ dần, tiêu đề trắng, nút quay lại kính | Nền trắng, tiêu đề đen | Dải petrol mờ dần, nút kính (đơn hàng, dịch vụ…) |
| Hero trang chủ | Avatar chữ cái + ô tìm viền gradient lấp lánh; thẻ ảnh có thẻ sau nghiêng, viên vị trí, chấm trang, tên địa danh vàng | Ô tìm trắng, hero phẳng, hai thẻ "vị trí" và "ZhaoXi giúp gì" | Như app: avatar, ô tìm gradient, thẻ sau 3D, viên vị trí (mở hộp chọn vị trí), tên địa danh vàng dẫn tới `/discover` |
| Lưới dịch vụ | Vòng cung cuộn ngang + "Xem thêm" | Lưới 4 cột icon webp | Lưới 4 cột (8 cột trên máy tính) tranh 3D app + "Xem thêm" — giữ lưới vì dễ dùng chuột/bàn phím trên web |
| Lối tắt | Vị trí · Hỗ trợ · Ưu đãi · Yêu thích · Thanh toán | Không có | Hỗ trợ · Ưu đãi · Yêu thích · Thanh toán · Khẩn cấp (vị trí đã có viên ở hero) |
| Chữ | Đậm 800 tiêu đề, nhãn 10–12 | Nhẹ hơn | Theo app; mọi chuỗi mới có đủ vi/en/zh/ko/ja |
| Thẻ đơn hàng | Ô "Yêu cầu thuê nhà / Booking du lịch", thẻ không viền, ô trạng thái tối | Không có ô yêu cầu, thẻ viền | Có hai ô yêu cầu (dẫn tới `/housing/requests`, `/travel/requests`), thẻ không viền, 2 cột trên máy tính |
| Trạng thái đơn | Tranh trạng thái (`statusArt`) theo bước/ghi chú/thanh toán | Emoji + chữ | `orderStatusArt` (cùng logic app) + `StatusArt3D` ở chi tiết đơn |
| Tài khoản | Thẻ petrol, menu tranh 3D có quầng màu | Thẻ xanh lá, emoji | Thẻ petrol gradient, `MenuArt3D`, không viền |
| Trạng thái tải | Skeleton nhấp nháy | Chữ "Đang tải…" / trống | `.app-skeleton` ở trang chủ (khám phá) và đơn hàng; tắt hiệu ứng khi `prefers-reduced-motion` |
| Máy tính | — | Trải hết 1440 px | Tối đa 1120 px, hero 300 px, lưới 8 cột, đơn 2 cột |

## Còn lệch (để làm sau)

- Web vẫn giữ thanh trên toàn cục (ngôn ngữ, giỏ, đăng xuất) ở trang chủ; app thay bằng avatar + chuông.
- Lưới dịch vụ thay cho vòng cung cuộn ngang của app.
- Emoji còn ở các màn khác: form yêu cầu dịch vụ, chi tiết nhà, tìm kiếm, trợ giúp, giỏ hàng.
- App vẫn tự giữ bản `statusArt` riêng; nên cho app dùng `orderStatusArt` chung.

## Màn lớn: sidebar thay dock (từ 1024px)

`desktop-1440-sidebar-{home,services}.jpg`. Từ 1024px trở lên, dock nổi dưới đáy (trước đó đè lên các thẻ nội dung) được ẩn. Thay vào đó là sidebar dọc cố định bên trái, rộng 232px: kính trắng, không viền, bóng mềm, có logo ZhaoXi và đủ 5 mục của dock (Trang chủ, Đơn hàng, Dịch vụ, Tin nhắn, Cá nhân). Mục đang mở được tô bằng một màu bạc hà duy nhất, giống thấu kính của dock. Nội dung chừa lề trái đúng 232px; thanh trên bỏ logo vì sidebar đã có. Dưới 1024px vẫn dùng dock như app.
Markup nằm ở `packages/platform/src/role-navigation.tsx`, nên mọi trang đều có. CSS nằm ở `apps/customer/app/app-parity.css`.
Đã kiểm tra bằng đo phần tử: ở 1023px chỉ có dock; ở 1024px và 1440px sidebar nằm ở x=0–232 và nội dung bắt đầu từ 232; ở 1920px sidebar nằm sát mép trái khung 1440px. Không trang nào bị cuộn ngang.

Cập nhật sau đó:
- Trên màn lớn, thanh trên bỏ dòng chữ "Khách hàng · …" và hiện avatar + ô tìm kiếm, giống y bản ở trang chủ. Hàng avatar + tìm kiếm của trang chủ được ẩn ở khổ này để không bị lặp. Logo nằm ở đầu sidebar.
- Sidebar có nút đóng/mở. Khi thu gọn, sidebar còn một cột icon rộng 76px, nhãn hiện khi rê chuột. Trình duyệt nhớ lựa chọn này. Xem `desktop-1440-sidebar-collapsed.jpg`.

