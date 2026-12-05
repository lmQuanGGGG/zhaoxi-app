# miniapp_zhaoxi_support: "Hỗ trợ ZhaoXi"

Mini app chat hỗ trợ khách hàng, chạy trong app ZhaoXi (`customer-mobile`). Khách chọn chủ đề, gắn đơn hàng
(nếu có), gửi chữ và ảnh, xem lịch sử và trạng thái tin (Đang gửi / Đã gửi / Đã xem / Đang chờ trả lời).
Nhân viên trả lời trên web admin (tab Hỗ trợ). Nếu khách chờ quá thời gian cấu hình (mặc định 15 phút) mà chưa
ai trả lời, hệ thống tự gửi vào cuộc trò chuyện số Zalo kèm nút mở `https://zalo.me/<số>` và push cho khách.

Toàn bộ luồng (backend, quy tắc 15 phút, thông báo, phát hành): [backend/docs/SUPPORT_CHAT.md](../../../backend/docs/SUPPORT_CHAT.md).
Cách viết / chạy / build mini app nói chung: [miniapp_zhaoxi_example/README.md](../miniapp_zhaoxi_example/README.md).

```
src/App.tsx            điều hướng (state), header kính chừa nút "••• ×", nghe push khi đang mở
src/HomeScreen.tsx     lịch sử hỗ trợ, nút tạo cuộc trò chuyện, thẻ Zalo, Trung tâm trợ giúp / Khẩn cấp
src/NewChatScreen.tsx  chọn chủ đề (icon 3D), gắn đơn, mô tả, ảnh
src/ChatScreen.tsx     tin nhắn, ảnh, trạng thái, thẻ Zalo, ô soạn tin kính; poll 4 s
src/api.ts             gọi /api/support-chat qua bridge.request
src/copy.ts            vi-VN, en-US, zh-CN, zh-TW, ko-KR
src/photos.ts          chọn + nén ảnh (JPEG base64, cạnh dài ≤ 1600 px)
src/ui.tsx             thẻ không viền + bóng mềm, Liquid Glass, icon 3D vẽ bằng SVG
```

- `id`: `zhaoxi.support` · cổng dev `8096` · quyền: `user.profile`, `api.zhaoxi`, `auth.token` (tải ảnh bằng
  phiên host), `navigation.host` (mở Trung tâm trợ giúp / Khẩn cấp).
- Tham số mở (`context.launch`): `thread=<uuid>` mở thẳng cuộc trò chuyện (push dùng cái này); `topic`,
  `order` (id đơn), `subject` điền sẵn khi tạo mới.

```bash
npm run typecheck
npm run start                       # dev server cổng 8096
EXPO_PUBLIC_MINIAPP_DEV=zhaoxi.support npx expo start --dev-client --port 8095   # trong customer-mobile
ZHAOXI_MINIAPP_SIGNING_KEY=/đường/dẫn/miniapp-prod.pem npm run build              # bản phát hành, xem SUPPORT_CHAT.md
```
