// Zalo ZNS straight through the Zalo API: the OA token manager and the "zalo_direct" provider.
// No database and no network: Zalo is a mocked fetch, tokens live in memory.
//   npx tsx --test tests/zalo-zns.test.ts
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { OTP_CODE_TTL_SECONDS } from "@/lib/services/otp-identity-service";
import { createZaloDirectProvider, OtpProviderError, providersFor, realProvidersFor, smsCapabilities, zaloOtpConfigured, zaloProviderNames } from "@/lib/services/sms-otp-providers";
import {
  createZaloTokenManager,
  openToken,
  sealToken,
  seedHashOf,
  type StoredZaloTokens,
  type ZaloOaConfig,
  type ZaloTokenStore,
} from "@/lib/services/zalo-oa-token-service";

const env = process.env as Record<string, string | undefined>;
const KEYS = [
  "AUTH_ZALO_OTP_PROVIDER", "AUTH_SMS_OTP_PROVIDER", "AUTH_SMS_OTP_FALLBACK_PROVIDER", "AUTH_OTP_TEST_PHONES", "VERCEL_ENV", "NODE_ENV",
  "ESMS_API_KEY", "ESMS_SECRET_KEY", "ESMS_ZNS_OA_ID", "ESMS_ZNS_TEMPLATE_ID",
  "ZALO_APP_ID", "ZALO_APP_SECRET", "ZALO_OA_ID", "ZALO_OA_REFRESH_TOKEN", "ZALO_ZNS_OTP_TEMPLATE_ID", "ZALO_ZNS_OTP_PARAM", "ZALO_OA_TOKEN_ENCRYPTION_KEY",
];
const SECRET = "app-secret-value";
const OA_ID = "589682777627162551";

/** In-memory token store; withLock serialises callers the way the Postgres advisory lock does. */
function memoryStore(initial: StoredZaloTokens | null = null) {
  let row = initial;
  let tail: Promise<unknown> = Promise.resolve();
  const store: ZaloTokenStore & { row(): StoredZaloTokens | null; writes: number } = {
    writes: 0,
    row: () => row,
    read: async () => row,
    write: async (_oaId, tokens) => { row = tokens; store.writes += 1; },
    withLock: (_oaId, fn) => {
      const run = tail.then(fn, fn);
      tail = run.catch(() => undefined);
      return run;
    },
  };
  return store;
}

type Call = { url: string; headers: Record<string, string>; body: unknown; form: URLSearchParams | null };
/** Replaces fetch: answers by URL, records every request. */
function mockFetch(handlers: { refresh?: (call: Call) => unknown; zns?: (call: Call) => unknown }) {
  const calls: Call[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    const text = String(url);
    const headers = Object.fromEntries(Object.entries((init?.headers || {}) as Record<string, string>));
    const form = init?.body instanceof URLSearchParams ? init.body : null;
    const call: Call = { url: text, headers, body: form ? null : init?.body ? JSON.parse(String(init.body)) : null, form };
    calls.push(call);
    const handler = text.includes("oauth.zaloapp.com") ? handlers.refresh : handlers.zns;
    const answer = handler ? handler(call) : { error: -100 };
    return new Response(JSON.stringify(answer), { status: 200 });
  }) as typeof fetch;
  return { calls, impl };
}

const tokensIn = (hours: number, label: string, seed = "seed-refresh"): StoredZaloTokens => ({
  accessToken: `access-${label}`,
  accessExpiresAt: new Date(Date.now() + hours * 3600 * 1000),
  refreshToken: `refresh-${label}`,
  refreshExpiresAt: new Date(Date.now() + 80 * 24 * 3600 * 1000),
  seedHash: seedHashOf(seed),
});
const config: ZaloOaConfig = { appId: "1234567890", appSecret: SECRET, oaId: OA_ID, seedRefreshToken: "seed-refresh" };

describe("Zalo OA token manager", () => {
  it("starts from the seed refresh token and stores the new pair Zalo returns", async () => {
    const store = memoryStore();
    const zalo = mockFetch({ refresh: () => ({ access_token: "access-1", refresh_token: "refresh-1", expires_in: "90000" }) });
    const manager = createZaloTokenManager({ config, store, fetchImpl: zalo.impl });
    assert.equal(await manager.getAccessToken(), "access-1");

    const [call] = zalo.calls;
    assert.equal(call!.url, "https://oauth.zaloapp.com/v4/oa/access_token");
    assert.equal(call!.headers.secret_key, SECRET);
    assert.equal(call!.headers["content-type"], "application/x-www-form-urlencoded");
    assert.deepEqual(Object.fromEntries(call!.form!), { refresh_token: "seed-refresh", app_id: "1234567890", grant_type: "refresh_token" });
    assert.equal(store.row()!.refreshToken, "refresh-1");
    assert.equal(store.row()!.seedHash, seedHashOf("seed-refresh"));
    const lifetime = store.row()!.accessExpiresAt.getTime() - Date.now();
    assert.ok(lifetime > 24 * 3600 * 1000 && lifetime <= 25 * 3600 * 1000, "expires_in 90000 s is 25 hours");
  });

  it("reuses a valid stored token and never spends the seed again", async () => {
    const store = memoryStore(tokensIn(10, "stored"));
    const zalo = mockFetch({});
    const manager = createZaloTokenManager({ config, store, fetchImpl: zalo.impl });
    assert.equal(await manager.getAccessToken(), "access-stored");
    assert.equal(zalo.calls.length, 0);
  });

  it("refreshes with the STORED refresh token (single use, rotated), not the seed, once the access token is about to expire", async () => {
    const store = memoryStore(tokensIn(0.1, "old")); // 6 minutes left: inside the 10-minute margin
    const zalo = mockFetch({ refresh: () => ({ access_token: "access-new", refresh_token: "refresh-new", expires_in: "90000" }) });
    const manager = createZaloTokenManager({ config, store, fetchImpl: zalo.impl });
    assert.equal(await manager.getAccessToken(), "access-new");
    assert.equal(zalo.calls[0]!.form!.get("refresh_token"), "refresh-old");
    assert.equal(store.row()!.refreshToken, "refresh-new");
  });

  it("two instances asking at once refresh only once", async () => {
    const store = memoryStore(tokensIn(0.01, "old"));
    const zalo = mockFetch({ refresh: () => ({ access_token: "access-new", refresh_token: "refresh-new", expires_in: "90000" }) });
    const a = createZaloTokenManager({ config, store, fetchImpl: zalo.impl });
    const b = createZaloTokenManager({ config, store, fetchImpl: zalo.impl });
    const answers = await Promise.all([a.getAccessToken(), b.getAccessToken(), a.getAccessToken()]);
    assert.deepEqual(answers, ["access-new", "access-new", "access-new"]);
    assert.equal(zalo.calls.length, 1);
  });

  it("restarts from the environment when ZALO_OA_REFRESH_TOKEN changes (the OA was authorised again)", async () => {
    const store = memoryStore(tokensIn(20, "stale", "previous-seed")); // valid, but descends from another seed
    const zalo = mockFetch({ refresh: () => ({ access_token: "access-fresh", refresh_token: "refresh-fresh", expires_in: "90000" }) });
    const manager = createZaloTokenManager({ config, store, fetchImpl: zalo.impl });
    assert.equal(await manager.getAccessToken(), "access-fresh");
    assert.equal(zalo.calls[0]!.form!.get("refresh_token"), "seed-refresh");
    assert.equal(store.row()!.seedHash, seedHashOf("seed-refresh"));
  });

  it("gives a newer token without refreshing when the rejected one was already replaced by another instance", async () => {
    const store = memoryStore(tokensIn(20, "newer"));
    const zalo = mockFetch({});
    const manager = createZaloTokenManager({ config, store, fetchImpl: zalo.impl });
    assert.equal(await manager.getAccessToken({ rejected: "access-older" }), "access-newer");
    assert.equal(zalo.calls.length, 0);
  });

  it("refreshes when the token it was given was rejected", async () => {
    const store = memoryStore(tokensIn(20, "revoked"));
    const zalo = mockFetch({ refresh: () => ({ access_token: "access-2", refresh_token: "refresh-2", expires_in: "90000" }) });
    const manager = createZaloTokenManager({ config, store, fetchImpl: zalo.impl });
    assert.equal(await manager.getAccessToken({ rejected: "access-revoked" }), "access-2");
  });

  it("keeps using a still-valid access token when the refresh fails, and fails clearly when there is none", async () => {
    const down = mockFetch({ refresh: () => ({ error: -14014, error_name: "Refresh token is invalid" }) });
    const nearExpiry = memoryStore(tokensIn(0.1, "ok"));
    assert.equal(await createZaloTokenManager({ config, store: nearExpiry, fetchImpl: down.impl }).getAccessToken(), "access-ok");

    const expired = memoryStore(tokensIn(-1, "dead"));
    const original = console.error;
    console.error = () => undefined;
    try {
      await assert.rejects(
        createZaloTokenManager({ config, store: expired, fetchImpl: down.impl }).getAccessToken(),
        (error: Error & { code?: string }) => error.code === "ZALO_OA_TOKEN_REFRESH_FAILED" && !error.message.includes(SECRET) && !error.message.includes("refresh-dead"),
      );
    } finally {
      console.error = original;
    }
  });

  it("encrypts tokens at rest when a key is given, and refuses a wrong key", () => {
    const sealed = sealToken("access-secret-123", "key-1");
    assert.match(sealed, /^enc:v1:/);
    assert.ok(!sealed.includes("access-secret-123"));
    assert.equal(openToken(sealed, "key-1"), "access-secret-123");
    assert.throws(() => openToken(sealed, "key-2"), /could not be decrypted/);
    assert.throws(() => openToken(sealed, undefined), /encrypted/);
    assert.equal(sealToken("plain", undefined), "plain");
    assert.equal(openToken("plain", "key-1"), "plain", "values stored before a key was set still read");
  });
});

describe("zalo_direct provider", () => {
  const realFetch = globalThis.fetch;
  const saved = Object.fromEntries(KEYS.map((key) => [key, env[key]]));
  const logged: string[] = [];
  const realError = console.error;
  const realWarn = console.warn;

  beforeEach(() => {
    for (const key of KEYS) delete env[key];
    env.ZALO_APP_ID = "1234567890";
    env.ZALO_APP_SECRET = SECRET;
    env.ZALO_OA_ID = OA_ID;
    env.ZALO_OA_REFRESH_TOKEN = "seed-refresh";
    env.ZALO_ZNS_OTP_TEMPLATE_ID = "tpl-otp-1";
    logged.length = 0;
    console.error = (...args: unknown[]) => { logged.push(JSON.stringify(args)); };
    console.warn = (...args: unknown[]) => { logged.push(JSON.stringify(args)); };
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    console.error = realError;
    console.warn = realWarn;
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete env[key];
      else env[key] = value;
    }
  });

  const send = (provider: ReturnType<typeof createZaloDirectProvider>) =>
    provider.send({ phone: "+84901234567", channel: "zalo", code: "482913", locale: "vi-VN", challengeId: "0b7e5b2c-1111-4222-8333-444455556666" });

  it("posts the OTP template to the ZNS API with the number as 84xxxxxxxxx", async () => {
    const store = memoryStore(tokensIn(20, "live"));
    const zalo = mockFetch({ zns: () => ({ error: 0, message: "Success", data: { msg_id: "msg-77", sent_time: "1", quota: { dailyQuota: "500", remainingQuota: "499" } } }) });
    globalThis.fetch = zalo.impl;
    env.ZALO_ZNS_OTP_PARAM = "ma_otp";
    const result = await send(createZaloDirectProvider({ store }));

    assert.deepEqual(result, { providerRef: "msg-77" });
    const [call] = zalo.calls;
    assert.equal(call!.url, "https://business.openapi.zalo.me/message/template");
    assert.equal(call!.headers.access_token, "access-live");
    assert.deepEqual(call!.body, {
      phone: "84901234567",
      template_id: "tpl-otp-1",
      template_data: { ma_otp: "482913" },
      tracking_id: "0b7e5b2c111142228333444455556666",
    });
    assert.ok(String((call!.body as { tracking_id: string }).tracking_id).length <= 48);
  });

  it("uses `otp` as the template parameter by default", async () => {
    const zalo = mockFetch({ zns: () => ({ error: 0, data: { msg_id: "m" } }) });
    globalThis.fetch = zalo.impl;
    await send(createZaloDirectProvider({ store: memoryStore(tokensIn(20, "live")) }));
    assert.deepEqual((zalo.calls[0]!.body as { template_data: unknown }).template_data, { otp: "482913" });
  });

  it("on error -124 (token rejected) refreshes once and retries with the new token", async () => {
    const store = memoryStore(tokensIn(20, "revoked"));
    const zalo = mockFetch({
      refresh: () => ({ access_token: "access-renewed", refresh_token: "refresh-renewed", expires_in: "90000" }),
      zns: (call) => (call.headers.access_token === "access-renewed" ? { error: 0, data: { msg_id: "m2" } } : { error: -124, message: "Access token invalid" }),
    });
    globalThis.fetch = zalo.impl;
    assert.deepEqual(await send(createZaloDirectProvider({ store })), { providerRef: "m2" });
    assert.deepEqual(zalo.calls.map((call) => call.url.includes("oauth") ? "refresh" : call.headers.access_token), ["access-revoked", "refresh", "access-renewed"]);
  });

  it("does not loop when Zalo keeps rejecting the token", async () => {
    const zalo = mockFetch({
      refresh: () => ({ access_token: "access-renewed", refresh_token: "refresh-renewed", expires_in: "90000" }),
      zns: () => ({ error: -124, message: "Access token invalid" }),
    });
    globalThis.fetch = zalo.impl;
    await assert.rejects(send(createZaloDirectProvider({ store: memoryStore(tokensIn(20, "revoked")) })), (error: OtpProviderError) => error.code === "ZALO_ZNS_124");
    assert.equal(zalo.calls.filter((call) => call.url.includes("business.openapi")).length, 2);
  });

  it("turns Zalo errors into stable codes: -118 no Zalo account, -115 no balance", async () => {
    for (const [zaloError, code] of [[-118, "ZALO_ZNS_118"], [-115, "ZALO_ZNS_115"], [-131, "ZALO_ZNS_131"]] as const) {
      globalThis.fetch = mockFetch({ zns: () => ({ error: zaloError, message: "x" }) }).impl;
      await assert.rejects(send(createZaloDirectProvider({ store: memoryStore(tokensIn(20, "live")) })), (error: OtpProviderError) => error.code === code && error.status === 502);
    }
  });

  it("reports an unreachable Zalo as a provider outage, not a crash", async () => {
    globalThis.fetch = (async () => { throw new TypeError("network down"); }) as typeof fetch;
    await assert.rejects(send(createZaloDirectProvider({ store: memoryStore(tokensIn(20, "live")) })), (error: OtpProviderError) => error.code === "OTP_PROVIDER_UNAVAILABLE");
  });

  it("surfaces a token refresh failure as an OtpProviderError", async () => {
    globalThis.fetch = mockFetch({ refresh: () => ({ error: -14014 }) }).impl;
    await assert.rejects(send(createZaloDirectProvider({ store: memoryStore(null) })), (error: OtpProviderError) => error instanceof OtpProviderError && error.code === "ZALO_OA_TOKEN_REFRESH_FAILED");
  });

  it("never writes the code, the phone, the app secret or any token to the logs", async () => {
    globalThis.fetch = mockFetch({
      refresh: () => ({ access_token: "access-renewed", refresh_token: "refresh-renewed", expires_in: "90000" }),
      zns: () => ({ error: -118, message: "Zalo account not existed" }),
    }).impl;
    await assert.rejects(send(createZaloDirectProvider({ store: memoryStore(tokensIn(-1, "gone")) })));
    const everything = logged.join("\n");
    assert.ok(everything.includes("[otp.zalo_direct] rejected"), "the failure is logged");
    for (const secret of ["482913", "84901234567", "0901234567", SECRET, "seed-refresh", "refresh-gone", "access-gone", "access-renewed", "refresh-renewed"]) {
      assert.ok(!everything.includes(secret), `log leaked ${secret}`);
    }
  });
});

describe("choosing the Zalo provider", () => {
  const saved = Object.fromEntries(KEYS.map((key) => [key, env[key]]));
  const names = (list: Array<{ name: string }>) => list.map((provider) => provider.name);
  beforeEach(() => {
    for (const key of KEYS) delete env[key];
    env.ESMS_API_KEY = "k";
    env.ESMS_SECRET_KEY = "s";
    env.ESMS_ZNS_OA_ID = "oa";
    env.ESMS_ZNS_TEMPLATE_ID = "tpl";
  });
  afterEach(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete env[key];
      else env[key] = value;
    }
  });
  const direct = () => {
    env.ZALO_APP_ID = "1";
    env.ZALO_APP_SECRET = "s";
    env.ZALO_OA_ID = OA_ID;
    env.ZALO_OA_REFRESH_TOKEN = "r";
    env.ZALO_ZNS_OTP_TEMPLATE_ID = "t";
  };

  it("keeps eSMS ZNS while AUTH_ZALO_OTP_PROVIDER is unset, even when the Zalo keys are present", () => {
    direct();
    assert.deepEqual(zaloProviderNames(), ["esms_zns"]);
    assert.deepEqual(names(realProvidersFor("+84901234567", "zalo")), ["esms_zns"]);
  });

  it("switches to the Zalo API with AUTH_ZALO_OTP_PROVIDER=zalo_direct, and back with esms_zns (rollback)", () => {
    direct();
    env.AUTH_ZALO_OTP_PROVIDER = "zalo_direct";
    assert.deepEqual(names(realProvidersFor("+84901234567", "zalo")), ["zalo_direct"]);
    env.AUTH_ZALO_OTP_PROVIDER = "esms_zns";
    assert.deepEqual(names(realProvidersFor("+84901234567", "zalo")), ["esms_zns"]);
  });

  it("accepts a list: the Zalo API first, eSMS ZNS behind it", () => {
    direct();
    env.AUTH_ZALO_OTP_PROVIDER = "zalo_direct, esms_zns";
    assert.deepEqual(names(realProvidersFor("+84901234567", "zalo")), ["zalo_direct", "esms_zns"]);
  });

  it("offers the Zalo API only when every Zalo variable is set, and only for +84", () => {
    env.AUTH_ZALO_OTP_PROVIDER = "zalo_direct";
    assert.equal(zaloOtpConfigured(), false);
    for (const key of ["ZALO_APP_ID", "ZALO_APP_SECRET", "ZALO_OA_ID", "ZALO_OA_REFRESH_TOKEN", "ZALO_ZNS_OTP_TEMPLATE_ID"]) {
      direct();
      delete env[key];
      assert.deepEqual(names(realProvidersFor("+84901234567", "zalo")), [], `missing ${key}`);
    }
    direct();
    assert.equal(zaloOtpConfigured(), true);
    assert.deepEqual(names(realProvidersFor("+14155550123", "zalo")), []);
    assert.deepEqual(names(realProvidersFor("+8613800138000", "zalo")), []);
  });

  it("turns Zalo codes off with AUTH_ZALO_OTP_PROVIDER=off while SMS keeps working", () => {
    direct();
    env.AUTH_ZALO_OTP_PROVIDER = "off";
    env.VERCEL_ENV = "production";
    assert.deepEqual(names(realProvidersFor("+84901234567", "zalo")), []);
    assert.equal(smsCapabilities().zalo, false);
    assert.deepEqual(names(providersFor("+84901234567", "sms")), ["esms"]);
  });

  it("an unrecognised value falls back to eSMS ZNS instead of switching Zalo off", () => {
    env.AUTH_ZALO_OTP_PROVIDER = "zalo-diret";
    assert.deepEqual(zaloProviderNames(), ["esms_zns"]);
  });

  it("does not touch the SMS route", () => {
    direct();
    env.AUTH_ZALO_OTP_PROVIDER = "zalo_direct";
    env.AUTH_SMS_OTP_PROVIDER = "unimatrix";
    env.UNIMTX_ACCESS_KEY_ID = "id";
    env.UNIMTX_ACCESS_KEY_SECRET = "secret";
    assert.deepEqual(names(realProvidersFor("+84901234567", "sms")), ["esms", "unimatrix"]);
    assert.deepEqual(names(realProvidersFor("+14155550123", "sms")), ["unimatrix"]);
  });
});

describe("OTP lifetime", () => {
  it("is 5 minutes, matching the Zalo template text and Unimatrix ttl 300", () => {
    assert.equal(OTP_CODE_TTL_SECONDS, 300);
  });
});
