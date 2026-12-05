# Chat hỗ trợ khách hàng "Hỗ trợ ZhaoXi"

Khách chat với nhân viên ZhaoXi ngay trong app (mini app `zhaoxi.support`). Nhân viên trả lời trên web admin.
Nếu khách chờ quá **15 phút** (cấu hình được) mà chưa ai trả lời, hệ thống tự gửi vào cuộc trò chuyện **số Zalo**
(mặc định **0961 499 943**) kèm nút mở `https://zalo.me/<số>`, và gửi push cho khách.

## 1. Thành phần

| Nơi | Đường dẫn | Việc |
| --- | --- | --- |
| Backend | `lib/services/support-chat-service.ts` | Hội thoại, tin nhắn, ảnh, trạng thái đã xem, nhận/đóng/mở lại, quy tắc Zalo |
| | `lib/services/support-chat-rules.ts` | Hàm thuần: số Zalo, thời gian chờ, lượt chờ, nội dung 5 ngôn ngữ |
| | `lib/services/support-admin-push-service.ts` | Web push cho nhân viên (trình duyệt) |
| | `lib/services/customer-mobile-push-service.ts` | Push Expo cho khách (kèm badge) |
| | `migrations/0020_support_chat.sql` | Cột/bảng mới + đăng ký mini app `zhaoxi.support` |
| Mini app | `frontend/apps/miniapp_zhaoxi_support` | Giao diện khách: chủ đề, gắn đơn, chữ + ảnh, lịch sử, trạng thái |
| App khách | `frontend/apps/customer-mobile` | "Liên hệ ZhaoXi hỗ trợ", tab Tin nhắn và push mở mini app; badge icon app |
| Web admin | `frontend/apps/admin/app/SupportChatDesk.tsx` | Hộp thư (trang Hỗ trợ và `/support-chat`), cấu hình Zalo, thông báo |
| | `frontend/apps/admin/app/SupportAgentsPanel.tsx` | Nâng / hạ quyền nhân viên hỗ trợ (mục 9) |
| Backend | `lib/services/support-agent-service.ts` | Vai trò `support_agent`: tìm tài khoản, nâng, hạ, đăng nhập bằng PIN |

Khi mini app **chưa phát hành** (bản release không có bundle), app khách tự dùng màn hỗ trợ native (vẫn gửi tin vào
cùng hội thoại), nên cập nhật backend trước và phát hành mini app sau là an toàn.

## 2. Quy tắc 15 phút (Zalo)

- **Lượt chờ** bắt đầu ở tin đầu tiên của khách chưa được trả lời: `customer_support_threads.awaiting_reply_since`.
  Khách nhắn thêm trong cùng lượt không làm mới đồng hồ.
- Nhân viên trả lời hoặc đóng hội thoại → xoá `awaiting_reply_since` và `zalo_fallback_sent_at` (lượt kết thúc).
  Khách nhắn lại sau đó, hoặc nhắn vào hội thoại đã đóng (tự mở lại) → **lượt mới**.
- Đến hạn (`awaiting_reply_since + zalo_fallback_minutes`) mà chưa ai trả lời → một tin hệ thống `kind = 'zalo_fallback'`
  (metadata `zaloPhone`, `zaloUrl`, `minutes`) + push "Liên hệ ZhaoXi qua Zalo" cho khách.
- **Mỗi lượt chờ chỉ gửi một lần**: `zalo_fallback_sent_at` được đặt bằng compare-and-set
  (`UPDATE … SET zalo_fallback_sent_at = now WHERE id = … AND zalo_fallback_sent_at IS NULL AND awaiting_reply_since <= hạn
  AND status <> 'resolved'`) trong cùng transaction chèn tin; không cập nhật được dòng nào thì bỏ qua. Nhiều instance/cron chạy chồng nhau vẫn không gửi trùng (có test).
- Tắt chat, tắt Zalo, hoặc hội thoại đã đóng → không gửi.

Ai chạy quét (`supportChatService.sweepZaloFallback()`):

1. Sau mỗi lần poll của app khách (`/api/support-chat*`, `/api/customer-unread-summary`) và hộp thư admin, chạy sau khi
   trả response (`after()`), tối đa 15 giây/lần/instance (`lib/background-sweeps.ts`).
2. Danh sách quét thông báo chung (`scheduleNotificationSweeps`).
3. **Cron**: `GET /api/support-chat/cron` với header `Authorization: Bearer $CRON_SECRET`, trả `{ checked, sent }`.

> Khi không ai mở app/admin, chỉ cron mới gửi đúng giờ. **Nên đặt một scheduler gọi cron mỗi 1–5 phút**
> (Vercel Cron trên gói Pro, hoặc cron-job.org / GitHub Actions trên gói Hobby, vì Hobby chỉ cho cron mỗi ngày):
>
> ```bash
> curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<backend>/api/support-chat/cron
> ```
>
> Gọi dày bao nhiêu cũng an toàn. Repo **không** thêm `crons` vào `vercel.json` để tránh lỗi deploy theo gói.

## 3. Cấu hình trên web admin

Web admin → **Hỗ trợ** (hoặc mở thẳng `/support-chat`) → **⚙️ Cấu hình hỗ trợ**:

| Mục | Cột `customer_support_settings` | Mặc định |
| --- | --- | --- |
| Bật chat hỗ trợ trong app | `chat_enabled` | bật |
| Tự gửi số Zalo khi chưa ai trả lời | `zalo_fallback_enabled` | bật |
| Số Zalo | `zalo_fallback_phone` | `0961499943` |
| Chờ bao nhiêu phút | `zalo_fallback_minutes` | `15` (1–1440) |

Số Zalo nhận `0961 499 943`, `+84 961 499 943`, `84961499943`… và lưu dạng `0961499943`; số không hợp lệ bị từ chối
(422 `ZALO_PHONE_INVALID`). Đổi số chỉ ảnh hưởng tin Zalo gửi **sau** đó (tin cũ giữ số trong metadata).

## 4. Thông báo

**Khách (app ZhaoXi):** nhân viên trả lời hoặc tin Zalo → push Expo theo ngôn ngữ máy (vi/en/zh-CN/zh-TW/ko),
`badge` = tổng chưa đọc. `data`: `{ url: "/messages/support:<id>", threadId: "support:<id>", miniappId: "zhaoxi.support", thread: "<id>" }`.
Bấm push → mở mini app thẳng vào hội thoại (`launch.thread`); nếu mini app chưa phát hành → màn tin nhắn native.
Badge icon app đồng bộ với tổng chưa đọc mỗi lần app poll.

**Nhân viên (web admin):**
- Tab đang mở: âm báo khi có tin mới của khách, số chưa đọc trên tiêu đề tab `(3) …`, badge trên tiêu đề hộp thư.
- Bấm **🔔 Bật thông báo trình duyệt** → đăng ký service worker `public/support-chat-sw.js` + web push
  (`/api/admin-support-chat/push`). Tin mới của khách gửi cho người phụ trách, chưa ai nhận thì gửi mọi admin và mọi nhân viên hỗ trợ.
  Bấm thông báo → `/support-chat?thread=<id>`.
- Cần biến môi trường backend `ZHAOXI_WEB_PUSH_PUBLIC_KEY` / `ZHAOXI_WEB_PUSH_PRIVATE_KEY` (dùng chung với partner
  web push; tạo bằng `npx web-push generate-vapid-keys`). Thiếu VAPID thì chỉ có thông báo khi tab đang mở.

## 5. API

Khách (Bearer phiên app; mini app gọi qua `bridge.request`):

| Method | Path | |
| --- | --- | --- |
| GET | `/api/support-chat` | Trang chủ: hội thoại, đơn gần đây, cấu hình (Zalo) |
| POST | `/api/support-chat` | Tạo hội thoại `{ topic, requestId?, subject?, message, attachmentIds?, clientMessageId? }` |
| GET / POST / PATCH | `/api/support-chat/:threadId` | Xem / gửi tin / đánh dấu đã đọc |
| POST | `/api/support-chat/attachments` | Ảnh (multipart `file` hoặc JSON `{ base64 }`), JPEG/PNG/WebP ≤ 2 MB |
| GET | `/api/support-chat/attachments/:id` | Tải ảnh (chủ hội thoại hoặc admin) |
| GET | `/api/support-chat/cron` | Quét Zalo (CRON_SECRET) |

Nhân viên (phiên `admin` hoặc `support_agent` còn quyền; web admin proxy `/api/support-chat/*` → `/api/admin-support-chat/*`).
Riêng `PATCH /settings` chỉ admin. Hộp thư trả thêm `viewerRole` (`admin` | `support_agent`).

| Method | Path | |
| --- | --- | --- |
| GET | `/api/admin-support-chat?filter=active\|waiting\|mine\|unassigned\|resolved\|all&q=` | Hộp thư |
| GET | `/api/admin-support-chat/:threadId[?peek=1]` | Hội thoại (đánh dấu khách "Đã xem" trừ khi `peek`) |
| POST | `/api/admin-support-chat/:threadId` | Trả lời `{ message, attachmentIds?, clientMessageId? }` |
| PATCH | `/api/admin-support-chat/:threadId` | `{ action: "assign", agentUserId }` / `{ action: "close" }` / `{ action: "reopen" }` |
| GET / PATCH | `/api/admin-support-chat/settings` | Cấu hình mục 3 |
| GET / POST / DELETE | `/api/admin-support-chat/push` | Public key VAPID / đăng ký / huỷ |
| POST, GET | `/api/admin-support-chat/attachments[/:id]` | Ảnh của nhân viên |

`clientMessageId` chống gửi trùng khi mạng chập chờn (unique theo hội thoại).

## 6. Triển khai (theo thứ tự)

1. **Migration trước khi deploy backend** (chỉ thêm cột/bảng, không phá dữ liệu cũ; chạy lại an toàn):
   ```bash
   cd backend
   DATABASE_URL=<postgres> npm run db:apply:support-chat
   DATABASE_URL=<postgres> node scripts/migrate-0020-support-chat.mjs --check   # kiểm tra
   ```
2. Đặt env backend: `CRON_SECRET`, `ZHAOXI_WEB_PUSH_PUBLIC_KEY`, `ZHAOXI_WEB_PUSH_PRIVATE_KEY` (nếu chưa có).
3. Deploy backend, rồi web admin.
4. Đặt scheduler gọi `/api/support-chat/cron` (mục 2).
5. Phát hành mini app (mục 7). App khách dùng màn native cho tới khi bản mini app được publish.

## 7. Phát hành mini app `zhaoxi.support`

Khoá ký production **không** nằm trong repo; chỉ người giữ khoá mới phát hành được. Host chỉ chạy bundle ký bằng khoá
prod có trong `frontend/apps/customer-mobile/src/miniapps/keys.ts` (`keyId 5d81cc2da9ad8163`) và
`backend/lib/miniapps/trusted-keys.ts`.

```bash
cd frontend/apps/miniapp_zhaoxi_support
# 1. Tăng "version" trong miniapp.json (vd 1.0.0 → 1.0.1) cho mỗi lần phát hành
npm run typecheck
# 2. Build + ký bằng khoá prod (đường dẫn file PEM trên máy bạn)
ZHAOXI_MINIAPP_SIGNING_KEY=/đường/dẫn/miniapp-prod.pem npm run build
# 3. Kiểm chữ ký từng nền tảng
npx zhaoxi-miniapp verify dist/ios/manifest.json --public-key 3FVJYQfo6kYDwWgqj1/c+qtkVUbApIkkWGUiyvnRpUA=
npx zhaoxi-miniapp verify dist/android/manifest.json --public-key 3FVJYQfo6kYDwWgqj1/c+qtkVUbApIkkWGUiyvnRpUA=
```

4. Web admin → **NỀN TẢNG → Mini app** → upload thư mục `dist/` (hoặc zip) → server kiểm lại chữ ký, hash, quyền.
5. **Publish** cho iOS và Android; muốn thận trọng thì rollout 10–20 % trước, sau đó 100 %. Rollback / kill switch
   ở cùng trang.
6. Kiểm tra trên máy thật: Cá nhân → "Liên hệ ZhaoXi hỗ trợ" mở mini app; deep link `zhaoxi://miniapp/zhaoxi.support`.

Không có khoá prod (build thử): `npm run build` vẫn chạy, bundle chưa ký chỉ chạy được trên bản dev của app.

## 8. Kiểm thử

```bash
cd backend
npx tsc --noEmit
TEST_DATABASE_URL=postgres://… npm run test:support
```

`test:support` gồm: quy tắc số Zalo / thời gian chờ / lượt chờ (`support-chat-rules.test.ts`) và luồng thật trên
Postgres (`support-chat.integration.test.ts`, `support-thread.integration.test.ts`): chưa tới 15 phút không gửi, đúng
15 phút gửi đúng một tin, quét chồng nhau không gửi trùng, nhân viên trả lời thì kết thúc lượt, lượt mới gửi lại,
tắt cấu hình thì không gửi, ảnh, quyền xem ảnh, trạng thái đã xem, nhận / đóng / mở lại, cron cần `CRON_SECRET`.

## 9. Nhân viên hỗ trợ (`support_agent`)

Admin nâng một tài khoản ZhaoXi có sẵn lên **nhân viên hỗ trợ** để người đó trả lời chat bằng **tên của mình**
(khách thấy tên, không còn "ZhaoXi Admin"), thấy **đúng hộp thư admin thấy**, nhận/đóng/mở lại chat và nhận web push.

- **Nâng / hạ quyền:** web admin → Hỗ trợ → nút **Nhân viên hỗ trợ** → tìm theo SĐT (gõ `0907 770 001` vẫn ra
  `+84907770001`), email, tên đăng nhập hoặc tên → **Nâng cấp**. Danh sách nhân viên hiện bên dưới, **Hạ quyền** để thu hồi.
  Không nâng được tài khoản khách tạm (guest) hay tài khoản bị khoá. Mỗi lần nâng / hạ ghi vào nhật ký vận hành
  (`operations_audit_logs`, area `support-agents`, action `support-agent.grant` / `support-agent.revoke`).
- **Đăng nhập:** mở web admin → **"Nhân viên hỗ trợ? Đăng nhập bằng tài khoản ZhaoXi"** → SĐT (hoặc tên đăng nhập) + **mã PIN 6 số**
  người đó đặt trong app ZhaoXi (Cá nhân → Bảo mật & mã PIN). Sai 5 lần khoá 15 phút. PIN được kiểm trước, nên nhập sai
  không lộ ai là nhân viên. Phiên có vai trò `support_agent`, hạn làm mới 7 ngày.
- **Phạm vi:** phiên `support_agent` chỉ được `/api/admin-support-chat/*` (không sửa cấu hình). Mọi API admin khác trả 401/403
  (test quét toàn bộ route admin). Trên web admin, nhân viên mở trang nào cũng về `/support-chat`; không thấy nút cấu hình
  và quản lý nhân viên.
- **Hạ quyền có hiệu lực ngay:** `user_roles.is_active = false`, mọi phiên `support_agent` của người đó bị thu hồi, xoá đăng ký
  web push (trừ khi họ cũng là admin); API hộp thư còn kiểm vai trò ở **mỗi** request nên token cũ cũng bị từ chối.
  Nâng lại thì dùng lại được ngay.

API (chỉ admin; web admin proxy `/api/support-agents` → `/api/admin-support-agents`):

| Method | Path | |
| --- | --- | --- |
| GET | `/api/admin-support-agents[?q=]` | `{ agents }`, có `q` thì thêm `results` (kết quả tìm, kèm `isAgent`, `isAdmin`) |
| POST | `/api/admin-support-agents` | `{ userId }` → nâng (201; đã là nhân viên → 200, không ghi log) |
| DELETE | `/api/admin-support-agents` | `{ userId }` → hạ, trả `sessionsEnded` |
| POST | `/api/auth/support-agent/login` | `{ login, pin, deviceId?, deviceName? }` → phiên `support_agent` |

**Không cần migration:** vai trò lưu trong `user_roles.role` / `auth_sessions.role` (varchar, không có CHECK). Test:
`TEST_DATABASE_URL=… npm run test:support` (gồm `tests/support-agent.integration.test.ts`).
