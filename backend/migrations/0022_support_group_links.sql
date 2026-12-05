-- "Tham gia nhóm hỗ trợ": Zalo / Telegram / other group links shown on the support home (mini app zhaoxi.support
-- and the app's native support screen) and attached to the Zalo fallback message.
-- customer_support_settings.group_links: [{ id, kind: 'zalo'|'telegram'|'other', label, url, enabled, order }],
-- validated by the backend (lib/services/support-group-links.ts) on save and on read.
-- Additive and idempotent; nothing existing is changed. Apply before deploying the backend that reads the column:
--   npm run db:apply:support-group-links            (or --check to only report)
ALTER TABLE "customer_support_settings" ADD COLUMN IF NOT EXISTS "group_links" jsonb DEFAULT '[]'::jsonb NOT NULL;
