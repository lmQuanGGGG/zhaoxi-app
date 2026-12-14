-- Zalo Official Account tokens for sending ZNS (OTP by Zalo) straight through the Zalo API.
-- A Zalo refresh token works once and is replaced by a new one every time it is used, so the
-- current pair has to live somewhere every server instance can read it: one row per OA.
-- Tokens are stored encrypted (AES-256-GCM) when ZALO_OA_TOKEN_ENCRYPTION_KEY is set.
-- "seed_hash" is the SHA-256 of the ZALO_OA_REFRESH_TOKEN the row was started from: a different
-- value in the environment (the OA was authorised again) replaces the stored pair.
-- Additive and idempotent; nothing existing is changed.
--   npm run db:apply:zalo-oa-tokens            (or --check to only report)
CREATE TABLE IF NOT EXISTS "zalo_oa_tokens" (
  "oa_id" varchar(32) PRIMARY KEY NOT NULL,
  "access_token" text NOT NULL,
  "access_expires_at" timestamp with time zone NOT NULL,
  "refresh_token" text NOT NULL,
  "refresh_expires_at" timestamp with time zone,
  "seed_hash" varchar(64) NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
