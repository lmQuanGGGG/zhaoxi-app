// Which provider each number and channel goes to, and what the capabilities say.
// No database and no network: only the routing rules in sms-otp-providers.
//   npx tsx --test tests/otp-routing.test.ts
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { providersFor, realProvidersFor, smsCapabilities, zaloOtpConfigured } from "@/lib/services/sms-otp-providers";

const KEYS = [
  "AUTH_SMS_OTP_PROVIDER", "AUTH_SMS_OTP_FALLBACK_PROVIDER", "AUTH_OTP_TEST_PHONES", "VERCEL_ENV", "NODE_ENV",
  "ESMS_API_KEY", "ESMS_SECRET_KEY", "ESMS_BRANDNAME", "ESMS_ZNS_OA_ID", "ESMS_ZNS_TEMPLATE_ID",
  "UNIMTX_ACCESS_KEY_ID", "UNIMTX_ACCESS_KEY_SECRET", "AUTH_SMS_OTP_PROVIDER_URL", "AUTH_SMS_OTP_PROVIDER_TOKEN",
  "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_ANON_KEY",
];
const names = (list: Array<{ name: string }>) => list.map((provider) => provider.name);
const env = process.env as Record<string, string | undefined>;

describe("OTP routing", () => {
  const saved = Object.fromEntries(KEYS.map((key) => [key, env[key]]));
  beforeEach(() => {
    for (const key of KEYS) delete env[key];
    // Production keys as they are on Vercel today: Unimatrix main, eSMS fallback.
    env.AUTH_SMS_OTP_PROVIDER = "unimatrix";
    env.AUTH_SMS_OTP_FALLBACK_PROVIDER = "esms";
    env.ESMS_API_KEY = "k";
    env.ESMS_SECRET_KEY = "s";
    env.UNIMTX_ACCESS_KEY_ID = "id";
    env.UNIMTX_ACCESS_KEY_SECRET = "secret";
  });
  afterEach(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete env[key];
      else env[key] = value;
    }
  });

  it("sends Vietnamese SMS through eSMS first, Unimatrix only as a fallback", () => {
    assert.deepEqual(names(realProvidersFor("+84901234567", "sms")), ["esms", "unimatrix"]);
  });

  it("sends every other country straight to Unimatrix, never eSMS", () => {
    for (const phone of ["+85291234567", "+14155550123"]) {
      assert.deepEqual(names(realProvidersFor(phone, "sms")), ["unimatrix"], phone);
    }
    // +86 uses the separate Unimatrix China keys (absent here), and never eSMS.
    assert.ok(!names(realProvidersFor("+8613800138000", "sms")).includes("esms"));
  });

  it("offers Zalo only for +84 and only once ZNS is configured", () => {
    assert.equal(zaloOtpConfigured(), false);
    assert.deepEqual(names(realProvidersFor("+84901234567", "zalo")), []);
    env.ESMS_ZNS_OA_ID = "oa";
    env.ESMS_ZNS_TEMPLATE_ID = "tpl";
    assert.equal(zaloOtpConfigured(), true);
    assert.deepEqual(names(realProvidersFor("+84901234567", "zalo")), ["esms_zns"]);
    assert.deepEqual(names(realProvidersFor("+14155550123", "zalo")), []);
  });

  it("reports Zalo in the capabilities: real in production once configured, test mode in development", () => {
    env.VERCEL_ENV = "production";
    assert.equal(smsCapabilities().zalo, false);
    env.ESMS_ZNS_OA_ID = "oa";
    env.ESMS_ZNS_TEMPLATE_ID = "tpl";
    assert.deepEqual({ zalo: smsCapabilities().zalo, test: smsCapabilities().zaloTestMode }, { zalo: true, test: false });

    delete env.ESMS_ZNS_OA_ID;
    env.VERCEL_ENV = "development";
    assert.deepEqual({ zalo: smsCapabilities().zalo, test: smsCapabilities().zaloTestMode }, { zalo: true, test: true });
    assert.deepEqual(names(providersFor("+84901234567", "zalo")), ["test"]);
  });
});
