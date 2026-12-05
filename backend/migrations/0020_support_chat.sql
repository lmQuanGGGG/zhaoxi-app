-- ZhaoXi support chat (mini app "Hỗ trợ ZhaoXi" + admin inbox).
-- * customer_support_settings: chat on/off and the Zalo fallback (phone, wait in minutes, on/off).
-- * customer_support_threads: topic, linked order, and the "waiting for staff" turn that drives the
--   Zalo fallback: awaiting_reply_since is the first unanswered customer message of the current turn,
--   zalo_fallback_sent_at marks that the fallback for this turn went out (cleared when staff reply).
-- * customer_support_messages: message kind (text / zalo_fallback / system), metadata, client id
--   (idempotent sends from the app).
-- * customer_support_attachments: photos sent in a support chat (bytes in Postgres, max 2 MB each).
-- * admin_support_push_subscriptions: browser push for staff on the admin web.
-- * miniapps: registers zhaoxi.support so the first signed upload lands on a prepared entry.
-- Additive and idempotent. Apply BEFORE deploying the backend that reads these columns.

ALTER TABLE "customer_support_settings" ADD COLUMN IF NOT EXISTS "chat_enabled" boolean DEFAULT true NOT NULL;
ALTER TABLE "customer_support_settings" ADD COLUMN IF NOT EXISTS "zalo_fallback_enabled" boolean DEFAULT true NOT NULL;
ALTER TABLE "customer_support_settings" ADD COLUMN IF NOT EXISTS "zalo_fallback_phone" varchar(20) DEFAULT '0961499943' NOT NULL;
ALTER TABLE "customer_support_settings" ADD COLUMN IF NOT EXISTS "zalo_fallback_minutes" integer DEFAULT 15 NOT NULL;

ALTER TABLE "customer_support_threads" ADD COLUMN IF NOT EXISTS "topic" varchar(32) DEFAULT 'other' NOT NULL;
ALTER TABLE "customer_support_threads" ADD COLUMN IF NOT EXISTS "request_id" uuid REFERENCES "service_requests"("id") ON DELETE set null;
ALTER TABLE "customer_support_threads" ADD COLUMN IF NOT EXISTS "awaiting_reply_since" timestamp with time zone;
ALTER TABLE "customer_support_threads" ADD COLUMN IF NOT EXISTS "zalo_fallback_sent_at" timestamp with time zone;
CREATE INDEX IF NOT EXISTS "customer_support_threads_awaiting_idx"
  ON "customer_support_threads" ("awaiting_reply_since")
  WHERE "awaiting_reply_since" IS NOT NULL AND "zalo_fallback_sent_at" IS NULL;

ALTER TABLE "customer_support_messages" ADD COLUMN IF NOT EXISTS "kind" varchar(24) DEFAULT 'text' NOT NULL;
ALTER TABLE "customer_support_messages" ADD COLUMN IF NOT EXISTS "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE "customer_support_messages" ADD COLUMN IF NOT EXISTS "client_message_id" varchar(64);
CREATE UNIQUE INDEX IF NOT EXISTS "customer_support_messages_client_uidx"
  ON "customer_support_messages" ("thread_id", "client_message_id")
  WHERE "client_message_id" IS NOT NULL;

CREATE TABLE IF NOT EXISTS "customer_support_attachments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "thread_id" uuid REFERENCES "customer_support_threads"("id") ON DELETE cascade,
  "message_id" uuid REFERENCES "customer_support_messages"("id") ON DELETE cascade,
  "uploader_role" varchar(16) NOT NULL,
  "uploader_user_id" uuid REFERENCES "users"("id") ON DELETE set null,
  "mime_type" varchar(32) NOT NULL,
  "size_bytes" integer NOT NULL,
  "width" integer,
  "height" integer,
  "data" bytea NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "customer_support_attachments_message_idx" ON "customer_support_attachments" ("message_id");
CREATE INDEX IF NOT EXISTS "customer_support_attachments_pending_idx" ON "customer_support_attachments" ("uploader_user_id", "created_at");

CREATE TABLE IF NOT EXISTS "admin_support_push_subscriptions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "endpoint" text NOT NULL UNIQUE,
  "p256dh" text NOT NULL,
  "auth" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "admin_support_push_subscriptions_user_idx" ON "admin_support_push_subscriptions" ("user_id");

INSERT INTO "miniapps" ("id", "title", "subtitle", "icon", "tint", "chrome", "audience", "enabled", "sort_order")
VALUES (
  'zhaoxi.support',
  '{"vi-VN":"Hỗ trợ ZhaoXi","en-US":"ZhaoXi Support","zh-CN":"赵喜客服","zh-TW":"趙喜客服"}'::jsonb,
  '{"vi-VN":"Chat với nhân viên ZhaoXi","en-US":"Chat with the ZhaoXi team","zh-CN":"与赵喜客服聊天","zh-TW":"與趙喜客服聊天"}'::jsonb,
  'chatbubbles-outline', '#0FAF7A', 'light', NULL, true, 5
)
ON CONFLICT ("id") DO NOTHING;
