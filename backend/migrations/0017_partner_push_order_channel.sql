-- Android channel of partner store alerts, per device.
-- Android fixes a channel's sound when the app creates it, so the ZhaoXi host that now ships the loud
-- order_alert.wav rings on a new channel, `new-orders-loud`. The host tells the backend when it registers its
-- push token; every other device (standalone Partner app, hosts built before the sound) keeps `new-orders`.
-- Additive, idempotent; existing rows get 'new-orders'. Apply before deploying the backend that reads the column.
ALTER TABLE "partner_mobile_push_devices" ADD COLUMN IF NOT EXISTS "order_channel" varchar(32) DEFAULT 'new-orders' NOT NULL;
