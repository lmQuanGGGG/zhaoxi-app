# Web Partner: sidebar như web khách + tab "Đơn mới" ở mép phải

Ảnh chụp từ bản build (`next build` + `next start`) bằng Chromium (Playwright), `deviceScaleFactor: 2`, tiếng Việt,
tài khoản đối tác giả lập có 2 gian hàng (dữ liệu API được giả lập trong trình duyệt, không có đơn thật).

| Ảnh | Nội dung |
|---|---|
| `desktop-1440-orders.jpg`, `desktop-1440-store.jpg` | 1440×900: sidebar trái 232px (logo, "Đối tác · Bếp Hàn Sơn Trà", ô "Gian đang quản lý", các mục điều hướng, nhóm Công cụ / Hỗ trợ / Tài khoản ở đáy). Mục đang mở tô một màu bạc hà duy nhất. Nội dung bắt đầu từ x=232. |
| `desktop-1440-store-switcher-open.jpg` | Ô chọn gian hàng mở trong sidebar. |
| `mobile-390-orders.jpg`, `mobile-390-store.jpg` | 390×844: giữ nguyên dạng điện thoại như trước (đầu trang petrol có ô chọn gian, dock 5 nút dưới đáy). |
| `*-order-tab.jpg` | Tab "Đơn mới" cận cảnh: 32×130px, sát mép phải, bo góc phía trong, nền petrol kính mờ, bóng mềm, không viền. Từ trên xuống: icon ba gạch, nhãn xoay 90°, chuông 3D của app. |
| `desktop-1440-order-tab-{en-US,zh-CN,zh-TW}.jpg` | Nhãn ở các ngôn ngữ khác ("New orders", "新订单", "新訂單"; "새 주문" đã có sẵn cho khi web Partner mở tiếng Hàn). |
| `*-new-order-popup.jpg` | Có 3 đơn chờ: popup nhận đơn mở như trước (chuông vẫn reo), nằm trên cả sidebar. |
| `*-order-tab-count.jpg` | Cùng lúc đó, tab mang số đếm "3" trên chuông (ảnh cận cảnh làm mờ popup để thấy tab). |

Đo phần tử trên bản build: 1023px chỉ có thanh tab ngang (máy tính bảng), không có sidebar; 1024px, 1440px và 1920px có sidebar ở x=0–232
và thanh trên bắt đầu từ x=232; không khổ nào bị cuộn ngang. Web khách vẫn như cũ (1023px chỉ dock; 1024/1440px sidebar 0–232; 1920px sidebar sát mép khung 1440).
