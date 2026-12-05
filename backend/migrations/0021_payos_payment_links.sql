-- PayOS (VietQR) payment links: order payments now, store platform fees next.
-- One row per link created at PayOS; `purpose` + `reference_id` name what it pays for
-- (purpose 'order' → payment_transactions.id). Webhook deduplication reuses payment_provider_events
-- (provider 'payos'). Additive and idempotent; nothing existing is changed.
-- Apply before deploying the backend that offers the "payos_qr" payment method:
--   npm run db:apply:payos            (or --check to only report)
CREATE TABLE IF NOT EXISTS "payos_payment_links" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "order_code" bigint NOT NULL,
  "purpose" varchar(40) NOT NULL,
  "reference_id" varchar(80) NOT NULL,
  "amount" bigint NOT NULL,
  "description" varchar(25) NOT NULL,
  "status" varchar(20) DEFAULT 'creating' NOT NULL,
  "payment_link_id" varchar(64),
  "checkout_url" text,
  "qr_code" text,
  "checkout" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "amount_paid" bigint,
  "paid_at" timestamp with time zone,
  "closed_at" timestamp with time zone,
  "handled_at" timestamp with time zone,
  "last_synced_at" timestamp with time zone,
  "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "payos_payment_links_status_check" CHECK ("status" IN ('creating', 'pending', 'paid', 'cancelled', 'expired', 'failed')),
  CONSTRAINT "payos_payment_links_amount_check" CHECK ("amount" > 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS "payos_payment_links_order_code_unique" ON "payos_payment_links" USING btree ("order_code");
CREATE UNIQUE INDEX IF NOT EXISTS "payos_payment_links_open_unique" ON "payos_payment_links" USING btree ("purpose","reference_id") WHERE "status" IN ('creating', 'pending');
CREATE INDEX IF NOT EXISTS "payos_payment_links_reference_idx" ON "payos_payment_links" USING btree ("purpose","reference_id");
CREATE INDEX IF NOT EXISTS "payos_payment_links_status_expires_idx" ON "payos_payment_links" USING btree ("status","expires_at");
