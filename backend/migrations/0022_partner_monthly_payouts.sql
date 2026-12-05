-- Monthly payouts between the platform and each store (any module).
-- Customer money paid by PayOS QR lands on the platform's bank account; cash and the store's own QR
-- are collected by the store. Each month the admin pays the store its share, or the store pays the
-- commission, and records it here: one row per store and month (Asia/Ho_Chi_Minh calendar month).
-- The amounts are always recomputed from orders and payments; this row keeps who marked it paid,
-- when the transfer happened, a note, and the totals seen at that moment.
-- It also seeds the platform fee: a global commission policy of 25% of store revenue, enabled, for
-- every module, only if no global policy exists yet (an existing one, even disabled, is kept).
-- Additive and idempotent; nothing existing is changed.
--   npm run db:apply:partner-payouts            (or --check to only report)
CREATE TABLE IF NOT EXISTS "partner_monthly_payouts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid NOT NULL,
  "period_month" varchar(7) NOT NULL,
  "status" varchar(16) DEFAULT 'unpaid' NOT NULL,
  "net_to_partner" bigint DEFAULT 0 NOT NULL,
  "order_count" integer DEFAULT 0 NOT NULL,
  "paid_on" date,
  "note" varchar(1000),
  "snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "marked_by_user_id" uuid,
  "marked_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "partner_monthly_payouts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "partner_monthly_payouts_marked_by_user_id_users_id_fk" FOREIGN KEY ("marked_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action,
  CONSTRAINT "partner_monthly_payouts_status_check" CHECK ("status" IN ('unpaid', 'paid')),
  CONSTRAINT "partner_monthly_payouts_month_check" CHECK ("period_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);
CREATE UNIQUE INDEX IF NOT EXISTS "partner_monthly_payouts_org_month_unique" ON "partner_monthly_payouts" USING btree ("organization_id","period_month");
CREATE INDEX IF NOT EXISTS "partner_monthly_payouts_month_idx" ON "partner_monthly_payouts" USING btree ("period_month");

-- Platform fee 25% (global, every module) unless a global policy was already saved.
INSERT INTO "restaurant_commission_policies" ("scope", "organization_id", "mode", "percentage_bps", "fixed_per_order", "enabled", "note")
SELECT 'global', NULL, 'percentage', 2500, 0, true, 'Phí nền tảng 25% (migration 0022)'
WHERE NOT EXISTS (SELECT 1 FROM "restaurant_commission_policies" WHERE "scope" = 'global' AND "organization_id" IS NULL);
