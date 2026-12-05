-- Partner store alerts in the language of each device.
-- The app sends the language it is showing when it registers its push token; new-order and
-- payment-reported alerts are then written in it. Devices that never sent one (older app versions,
-- the ZhaoXi host registering for a store member) keep Vietnamese, as before.
-- Additive, idempotent; existing rows get 'vi'. Apply before deploying the backend that reads the column.
ALTER TABLE "partner_mobile_push_devices" ADD COLUMN IF NOT EXISTS "language" varchar(8) DEFAULT 'vi' NOT NULL;
