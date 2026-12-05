-- Platform fee for stores opened from a sign-up: a 2-month free trial from Admin approval, a reminder
-- 7 days before it ends, then the store stops taking orders until the 1,000,000 VND fee is paid.
-- Stores without trial dates (all stores that exist before this migration) are exempt.
-- Additive and idempotent: new nullable columns and one index; existing rows are untouched.
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "platform_trial_started_at" timestamp with time zone;
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "platform_trial_ends_at" timestamp with time zone;
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "platform_fee_reminder_sent_at" timestamp with time zone;
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "platform_fee_overdue_notified_at" timestamp with time zone;
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "platform_fee_paid_at" timestamp with time zone;
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "platform_fee_payment_ref" varchar(120);
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "platform_fee_amount" integer;
CREATE INDEX IF NOT EXISTS "organizations_platform_trial_ends_idx" ON "organizations" USING btree ("platform_trial_ends_at");
