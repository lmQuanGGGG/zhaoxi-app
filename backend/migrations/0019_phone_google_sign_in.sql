-- Sign in with a phone number (SMS OTP) and with Google.
--
--   * users.phone_verified_at: set only when the phone was proven with an OTP. users.phone can
--     still hold a delivery number typed into the profile without any check, so only a verified
--     phone may sign someone in to an account.
--   * users.email_verified_at: set only when Google vouched for the email.
--   * users.merged_into_user_id: a guest that signed in to an existing account; its orders and
--     other rows moved to that account.
--   * auth_identities: Google (and later other providers) subject id -> user.
--   * auth_otp_challenges: every OTP sent. Codes and send limits live in Postgres so they hold
--     across serverless instances (the in-memory store only worked on one instance).
--
-- Backfill: phones verified through the Unimatrix registration OTP (phone_otp_registrations)
-- are marked verified. No other row is changed.
-- Additive and idempotent. Apply with scripts/migrate-0019-phone-google-sign-in.mjs
-- (--check reports only) before deploying the backend that reads these columns.
-- (0015 was never used: there is no file with that number.)

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "phone_verified_at" timestamp with time zone;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "email_verified_at" timestamp with time zone;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "merged_into_user_id" uuid;
DO $$ BEGIN
  ALTER TABLE "users" ADD CONSTRAINT "users_merged_into_user_id_users_id_fk"
    FOREIGN KEY ("merged_into_user_id") REFERENCES "users"("id") ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

UPDATE "users" u
SET "phone_verified_at" = r."verified_at"
FROM "phone_otp_registrations" r
WHERE r."user_id" = u."id"
  AND r."phone" = u."phone"
  AND r."verified_at" IS NOT NULL
  AND u."phone_verified_at" IS NULL
  AND u."is_guest" = false;

CREATE UNIQUE INDEX IF NOT EXISTS "users_verified_phone_unique" ON "users" ("phone")
  WHERE "phone_verified_at" IS NOT NULL AND "is_guest" = false AND "merged_into_user_id" IS NULL;

CREATE TABLE IF NOT EXISTS "auth_identities" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL CONSTRAINT "auth_identities_user_id_users_id_fk" REFERENCES "users"("id") ON DELETE CASCADE,
  "provider" varchar(32) NOT NULL,
  "subject" varchar(255) NOT NULL,
  "email" varchar(255),
  "email_verified" boolean DEFAULT false NOT NULL,
  "display_name" varchar(160),
  "avatar_url" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "last_login_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "auth_identities_provider_subject_unique" ON "auth_identities" ("provider", "subject");
CREATE INDEX IF NOT EXISTS "auth_identities_user_idx" ON "auth_identities" ("user_id");

CREATE TABLE IF NOT EXISTS "auth_otp_challenges" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "phone" varchar(30) NOT NULL,
  "channel" varchar(16) DEFAULT 'sms' NOT NULL,
  "provider" varchar(32) NOT NULL,
  "code_hash" varchar(64),
  "provider_ref" text,
  "requested_by_user_id" uuid CONSTRAINT "auth_otp_challenges_requested_by_user_id_users_id_fk" REFERENCES "users"("id") ON DELETE SET NULL,
  "ip_hash" varchar(64),
  "attempts" integer DEFAULT 0 NOT NULL,
  "max_attempts" integer DEFAULT 5 NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "consumed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "auth_otp_challenges_phone_created_idx" ON "auth_otp_challenges" ("phone", "created_at");
CREATE INDEX IF NOT EXISTS "auth_otp_challenges_ip_created_idx" ON "auth_otp_challenges" ("ip_hash", "created_at");
CREATE INDEX IF NOT EXISTS "auth_otp_challenges_created_idx" ON "auth_otp_challenges" ("created_at");
