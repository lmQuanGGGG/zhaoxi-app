/* eslint-disable @typescript-eslint/no-explicit-any -- route answers are read as loose JSON */
// Phone (SMS and Zalo OTP) and Google sign-in against a throwaway local Postgres:
//   TEST_DATABASE_URL=postgres://postgres@localhost:55432/zhaoxi_test npm run test:auth
// The database needs the current schema (drizzle-kit push, or migration 0019 on top).
// No SMS is sent and Google is never called: OTP runs in test mode or against mocked
// providers, and Google ID tokens are signed with a key made by this test.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after as afterAll, before, beforeEach, describe, it } from "node:test";

const testUrl = process.env.TEST_DATABASE_URL || "";
const isLocal = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(testUrl);
if (isLocal) {
  process.env.DATABASE_URL = testUrl;
  delete process.env.POSTGRES_URL;
}

type Json = Record<string, unknown>;
type Envelope = { ok: boolean; data?: any; error?: { code?: string; message?: string; details?: any } };
type Route = { POST: (request: Request) => Promise<Response> };

const WEB_CLIENT = "web-client.apps.googleusercontent.com";
const IOS_CLIENT = "ios-client.apps.googleusercontent.com";
const ENV_KEYS = [
  "AUTH_SMS_OTP_PROVIDER", "AUTH_SMS_OTP_FALLBACK_PROVIDER", "AUTH_OTP_TEST_CODE", "AUTH_OTP_TEST_PHONES",
  "AUTH_OTP_MAX_PER_IP_HOUR", "AUTH_OTP_RESEND_SECONDS", "VERCEL_ENV", "ESMS_API_KEY", "ESMS_SECRET_KEY",
  "ESMS_BRANDNAME", "UNIMTX_ACCESS_KEY_ID", "UNIMTX_ACCESS_KEY_SECRET", "GOOGLE_OAUTH_CLIENT_IDS",
  "GOOGLE_OAUTH_WEB_CLIENT_ID", "AUTH_OTP_ALLOWED_COUNTRY_CODES", "ESMS_ZNS_OA_ID", "ESMS_ZNS_TEMPLATE_ID",
  "ESMS_ZNS_OTP_PARAM", "ESMS_ZNS_SMS_FALLBACK", "AUTH_OTP_ZALO_TO_SMS_SECONDS",
  "AUTH_ZALO_OTP_PROVIDER", "AUTH_OTP_ZALO_SMS_FALLBACK", "ZALO_APP_ID", "ZALO_APP_SECRET", "ZALO_OA_ID",
  "ZALO_OA_REFRESH_TOKEN", "ZALO_ZNS_OTP_TEMPLATE_ID", "ZALO_ZNS_OTP_PARAM", "ZALO_OA_TOKEN_ENCRYPTION_KEY",
];
const ZALO_TEST_OA_ID = "589000000000000001";

describe("ZhaoXi phone and Google sign-in", { skip: isLocal ? false : "set TEST_DATABASE_URL to a local Postgres" }, () => {
  const realFetch = globalThis.fetch;
  const savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  const sent: Array<{ url: string; body: any }> = [];
  let esmsFails = false;
  let znsFails = false;
  /** Zalo ZNS API answer for the next sends: 0 = delivered, otherwise the Zalo error code. */
  let zaloApiError = 0;
  let unimatrixValidCode = "";
  let sql: import("postgres").Sql;
  let routes: { start: Route; verify: Route; google: Route };
  let ipCounter = 0;
  const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...(publicKey.export({ format: "jwk" }) as Json), kid: "zx-test-key", alg: "RS256", use: "sig" };

  const phone = () => `+849${String(crypto.randomInt(0, 1e8)).padStart(8, "0")}`;
  const runIp = crypto.randomInt(0, 255);
  const ip = () => `10.${runIp}.${Math.floor(++ipCounter / 250)}.${(ipCounter % 250) + 1}`;
  const post = async (route: Route, body: Json, token?: string, clientIp = ip()) => {
    const response = await route.POST(new Request("http://localhost/api/auth/identity", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": clientIp, ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    }));
    return { status: response.status, headers: response.headers, body: (await response.json()) as Envelope };
  };
  const otpLogin = async (number: string, token?: string, extra: Json = {}) => {
    const started = await post(routes.start, { phone: number, ...extra }, token);
    assert.equal(started.status, 200, JSON.stringify(started.body));
    const verified = await post(routes.verify, { phone: number, challengeId: started.body.data.challengeId, code: "123456", ...extra }, token);
    return { started, verified };
  };
  const googleToken = (claims: Json, options: { aud?: string; exp?: number; key?: crypto.KeyObject } = {}) => {
    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: "RS256", kid: "zx-test-key", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(JSON.stringify({
      iss: "https://accounts.google.com", aud: options.aud ?? WEB_CLIENT, azp: options.aud ?? WEB_CLIENT,
      iat: now, exp: options.exp ?? now + 3600, email_verified: true, ...claims,
    })).toString("base64url");
    const signature = crypto.sign("RSA-SHA256", Buffer.from(`${header}.${payload}`), options.key ?? privateKey).toString("base64url");
    return `${header}.${payload}.${signature}`;
  };
  const guest = async () => {
    const [user] = await sql`insert into users (nickname, is_guest, guest_expires_at, preferred_locale) values ('ZhaoXi Guest', true, now() + interval '1 day', 'vi-VN') returning id`;
    await sql`insert into user_roles (user_id, role) values (${user!.id}, 'customer')`;
    const { sessionService } = await import("@/lib/services/session-service");
    return { id: String(user!.id), token: (await sessionService.issue({ userId: user!.id, role: "customer" })).accessToken };
  };
  const addRequest = async (userId: string, title: string) => {
    const [module] = await sql`select id from modules where code = 'food'`;
    await sql`insert into service_requests (request_code, module_id, customer_name, customer_phone, title, customer_id)
      values (${`ZX-T-${crypto.randomUUID().slice(0, 12)}`}, ${module!.id}, 'Khách', '0900000000', ${title}, ${userId})`;
  };

  before(async () => {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "https://www.googleapis.com/oauth2/v3/certs") {
        return new Response(JSON.stringify({ keys: [jwk] }), { status: 200, headers: { "cache-control": "public, max-age=3600" } });
      }
      if (url.startsWith("https://rest.esms.vn/")) {
        const body = JSON.parse(String(init?.body));
        sent.push({ url, body });
        const zalo = /SendZaloMessage|MultiChannelMessage/.test(url);
        const fails = zalo ? znsFails : esmsFails;
        return new Response(JSON.stringify(fails ? { CodeResult: zalo ? "789" : "99" } : { CodeResult: "100", SMSID: "esms-1" }), { status: 200 });
      }
      if (url === "https://oauth.zaloapp.com/v4/oa/access_token") {
        sent.push({ url, body: Object.fromEntries(init?.body as URLSearchParams) });
        return new Response(JSON.stringify({ access_token: `zalo-access-${sent.length}`, refresh_token: `zalo-refresh-${sent.length}`, expires_in: "90000" }), { status: 200 });
      }
      if (url === "https://business.openapi.zalo.me/message/template") {
        const headers = init?.headers as Record<string, string>;
        sent.push({ url, body: { ...JSON.parse(String(init?.body)), _access_token: headers.access_token } });
        return new Response(JSON.stringify(zaloApiError ? { error: zaloApiError, message: "rejected" } : { error: 0, message: "Success", data: { msg_id: "zalo-msg-1" } }), { status: 200 });
      }
      if (url.startsWith("https://api.unimtx.com/")) {
        const body = JSON.parse(String(init?.body));
        sent.push({ url, body });
        const action = new URL(url).searchParams.get("action");
        if (action === "otp.send") return new Response(JSON.stringify({ code: "0", data: { id: "uni-1" } }), { status: 200 });
        return new Response(JSON.stringify({ code: "0", data: { valid: body.code === unimatrixValidCode } }), { status: 200 });
      }
      return realFetch(input, init);
    }) as typeof fetch;

    const postgres = (await import("postgres")).default;
    sql = postgres(testUrl, { max: 1, onnotice: () => undefined });
    await sql`insert into languages (code, name, native_name) values ('zh-CN','Chinese','中文'), ('vi-VN','Vietnamese','Tiếng Việt') on conflict do nothing`;
    await sql`insert into modules (code, route) values ('food', '/food') on conflict (code) do nothing`;
    routes = {
      start: await import("@/app/api/auth/identity/otp/start/route"),
      verify: await import("@/app/api/auth/identity/otp/verify/route"),
      google: await import("@/app/api/auth/identity/google/route"),
    };
  });

  beforeEach(() => {
    for (const key of ENV_KEYS) delete process.env[key];
    process.env.AUTH_SMS_OTP_PROVIDER = "test";
    process.env.GOOGLE_OAUTH_CLIENT_IDS = `${WEB_CLIENT},${IOS_CLIENT}`;
    sent.length = 0;
    esmsFails = false;
    znsFails = false;
    zaloApiError = 0;
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await sql?.end();
  });

  // ---------------------------------------------------------------------------
  // OTP
  // ---------------------------------------------------------------------------
  it("signs up a new phone in test mode, end to end, and signs the same user in later", async () => {
    const number = phone();
    const first = await otpLogin(number);
    assert.equal(first.started.body.data.testMode, true);
    assert.equal(first.started.body.data.codeLength, 6);
    assert.equal(first.verified.status, 200, JSON.stringify(first.verified.body));
    assert.equal(first.verified.body.data.isNewUser, true);
    assert.equal(first.verified.body.data.session.authMethod, "otp");
    assert.ok(first.verified.body.data.accessToken && first.verified.body.data.refreshToken && first.verified.body.data.trustedDeviceToken);
    const userId = first.verified.body.data.session.userId;
    const [row] = await sql`select phone, phone_verified_at, is_guest from users where id = ${userId}`;
    assert.equal(row!.phone, number);
    assert.ok(row!.phone_verified_at);
    assert.equal(row!.is_guest, false);
    assert.equal(sent.length, 0, "test mode sends no SMS");

    await sql`update auth_otp_challenges set created_at = created_at - interval '2 minutes' where phone = ${number}`;
    const again = await otpLogin(number);
    assert.equal(again.verified.body.data.session.userId, userId);
    assert.equal(again.verified.body.data.isNewUser, false);
  });

  it("accepts Vietnamese local numbers and rejects other countries", async () => {
    const local = `09${String(crypto.randomInt(0, 1e8)).padStart(8, "0")}`;
    const started = await post(routes.start, { phone: local });
    assert.equal(started.status, 200);
    assert.equal(started.body.data.phone, `+84${local.slice(1)}`);
    const slip = await post(routes.start, { phone: `+840${local.slice(1)}` });
    assert.equal(slip.status, 429, "the +84 0… slip is the same number, so it is inside the resend wait");
    assert.equal((await post(routes.start, { phone: "+447700900123" })).body.error?.code, "PHONE_COUNTRY_NOT_SUPPORTED");
    assert.equal((await post(routes.start, { phone: "+8412345" })).body.error?.code, "PHONE_INVALID");
  });

  it("answers the same way whether or not the number has an account", async () => {
    const known = phone();
    await otpLogin(known);
    await sql`update auth_otp_challenges set created_at = created_at - interval '2 minutes' where phone = ${known}`;
    const forKnown = await post(routes.start, { phone: known });
    const forUnknown = await post(routes.start, { phone: phone() });
    assert.equal(forKnown.status, forUnknown.status);
    assert.deepEqual(Object.keys(forKnown.body.data).sort(), Object.keys(forUnknown.body.data).sort());
  });

  it("enforces the resend wait and the hourly limit per phone", async () => {
    const number = phone();
    assert.equal((await post(routes.start, { phone: number })).status, 200);
    const tooSoon = await post(routes.start, { phone: number });
    assert.equal(tooSoon.status, 429);
    assert.equal(tooSoon.body.error?.code, "OTP_RESEND_TOO_SOON");
    assert.ok(Number(tooSoon.headers.get("retry-after")) > 0);
    for (let i = 0; i < 4; i++) {
      await sql`update auth_otp_challenges set created_at = created_at - interval '61 seconds' where phone = ${number}`;
      assert.equal((await post(routes.start, { phone: number })).status, 200);
    }
    await sql`update auth_otp_challenges set created_at = created_at - interval '61 seconds' where phone = ${number}`;
    const limited = await post(routes.start, { phone: number });
    assert.equal(limited.status, 429);
    assert.equal(limited.body.error?.code, "OTP_RATE_LIMITED");
  });

  it("limits sends per client IP", async () => {
    process.env.AUTH_OTP_MAX_PER_IP_HOUR = "2";
    const sameIp = `198.51.${crypto.randomInt(0, 255)}.${crypto.randomInt(1, 255)}`;
    assert.equal((await post(routes.start, { phone: phone() }, undefined, sameIp)).status, 200);
    assert.equal((await post(routes.start, { phone: phone() }, undefined, sameIp)).status, 200);
    assert.equal((await post(routes.start, { phone: phone() }, undefined, sameIp)).body.error?.code, "OTP_RATE_LIMITED");
  });

  it("stops guessing after five wrong codes and never reuses a code", async () => {
    const number = phone();
    const started = await post(routes.start, { phone: number });
    const challengeId = started.body.data.challengeId;
    for (let i = 4; i >= 0; i--) {
      const wrong = await post(routes.verify, { phone: number, challengeId, code: "000000" });
      assert.equal(wrong.status, 401);
      assert.equal(wrong.body.error?.details?.remainingAttempts, i);
    }
    const locked = await post(routes.verify, { phone: number, challengeId, code: "123456" });
    assert.equal(locked.status, 429);
    assert.equal(locked.body.error?.code, "OTP_ATTEMPTS_EXCEEDED");

    const other = phone();
    const fresh = await post(routes.start, { phone: other });
    const ok = await post(routes.verify, { phone: other, challengeId: fresh.body.data.challengeId, code: "123456" });
    assert.equal(ok.status, 200);
    const replay = await post(routes.verify, { phone: other, challengeId: fresh.body.data.challengeId, code: "123456" });
    assert.equal(replay.status, 401);
  });

  it("rejects an expired code, a code for another phone, and an older code once a new one is sent", async () => {
    const number = phone();
    const started = await post(routes.start, { phone: number });
    assert.equal((await post(routes.verify, { phone: phone(), challengeId: started.body.data.challengeId, code: "123456" })).status, 401);
    await sql`update auth_otp_challenges set expires_at = now() - interval '1 second' where id = ${started.body.data.challengeId}`;
    assert.equal((await post(routes.verify, { phone: number, challengeId: started.body.data.challengeId, code: "123456" })).status, 401);

    const second = phone();
    const old = await post(routes.start, { phone: second });
    await sql`update auth_otp_challenges set created_at = created_at - interval '2 minutes' where phone = ${second}`;
    const fresh = await post(routes.start, { phone: second });
    assert.equal((await post(routes.verify, { phone: second, challengeId: old.body.data.challengeId, code: "123456" })).status, 401);
    assert.equal((await post(routes.verify, { phone: second, challengeId: fresh.body.data.challengeId, code: "123456" })).status, 200);
  });

  it("keeps a guest's orders: a new phone turns the guest into the account", async () => {
    const visitor = await guest();
    await addRequest(visitor.id, "Bún bò giao tận nơi");
    const { verified } = await otpLogin(phone(), visitor.token);
    assert.equal(verified.status, 200, JSON.stringify(verified.body));
    assert.equal(verified.body.data.session.userId, visitor.id);
    assert.equal(verified.body.data.isNewUser, true);
    const [user] = await sql`select is_guest from users where id = ${visitor.id}`;
    assert.equal(user!.is_guest, false);
    const [old] = await sql`select count(*)::int as n from auth_sessions where user_id = ${visitor.id} and status = 'active'`;
    assert.equal(old!.n, 1, "the guest session is replaced by the new one");
  });

  it("keeps a guest's orders: a known phone moves them into the existing account", async () => {
    const number = phone();
    const owner = (await otpLogin(number)).verified.body.data.session.userId;
    await addRequest(owner, "Đơn cũ của chủ tài khoản");
    await sql`update auth_otp_challenges set created_at = created_at - interval '2 minutes' where phone = ${number}`;

    const visitor = await guest();
    await addRequest(visitor.id, "Đơn đặt khi chưa đăng nhập");
    const { verified } = await otpLogin(number, visitor.token);
    assert.equal(verified.status, 200, JSON.stringify(verified.body));
    assert.equal(verified.body.data.session.userId, owner);
    assert.equal(verified.body.data.mergedGuest, true);
    const titles = (await sql`select title from service_requests where customer_id = ${owner} order by title`).map((row) => row.title);
    assert.deepEqual(titles, ["Đơn cũ của chủ tài khoản", "Đơn đặt khi chưa đăng nhập"]);
    const [merged] = await sql`select merged_into_user_id, status from users where id = ${visitor.id}`;
    assert.equal(merged!.merged_into_user_id, owner);
    assert.equal(merged!.status, "disabled");
    const [sessions] = await sql`select count(*)::int as n from auth_sessions where user_id = ${visitor.id} and status = 'active'`;
    assert.equal(sessions!.n, 0);
  });

  it("never signs in to an account whose phone was only typed into the profile", async () => {
    const number = phone();
    const [typed] = await sql`insert into users (nickname, phone, is_guest, preferred_locale) values ('Gõ nhầm số', ${number}, false, 'vi-VN') returning id`;
    const { verified } = await otpLogin(number);
    assert.equal(verified.status, 200);
    assert.notEqual(verified.body.data.session.userId, typed!.id);
    assert.equal(verified.body.data.isNewUser, true);
  });

  it("signs in to the account that used this phone with a PIN before phone OTP existed", async () => {
    const number = phone();
    const local = `0${number.slice(3)}`;
    const [legacy] = await sql`insert into users (nickname, phone, pin_hash, is_guest, preferred_locale) values ('Khách cũ', ${local}, 'x', false, 'vi-VN') returning id`;
    await addRequest(legacy!.id, "Đơn từ trước khi có OTP");
    const visitor = await guest();
    const { verified } = await otpLogin(number, visitor.token);
    assert.equal(verified.status, 200, JSON.stringify(verified.body));
    assert.equal(verified.body.data.session.userId, legacy!.id);
    assert.equal(verified.body.data.isNewUser, false);
    const [user] = await sql`select phone, phone_verified_at from users where id = ${legacy!.id}`;
    assert.equal(user!.phone, number, "the number is stored in E.164 from now on");
    assert.ok(user!.phone_verified_at);
  });

  it("folds an empty account made by an earlier OTP sign-in back into the partner's old account", async () => {
    const number = phone();
    const [legacy] = await sql`insert into users (nickname, phone, is_guest, preferred_locale, created_at) values ('Chủ gian hàng', ${number}, false, 'vi-VN', now() - interval '30 days') returning id`;
    await sql`insert into user_roles (user_id, role) values (${legacy!.id}, 'partner')`;
    // What production did before this fix: the phone was unknown, so the guest became a new account.
    const [split] = await sql`insert into users (nickname, phone, phone_verified_at, is_guest, preferred_locale) values ('Người dùng ZhaoXi', ${number}, now(), false, 'vi-VN') returning id`;
    await sql`insert into user_roles (user_id, role) values (${split!.id}, 'customer')`;
    await addRequest(split!.id, "Đơn đặt bằng tài khoản tách nhầm");
    const { sessionService } = await import("@/lib/services/session-service");
    const splitToken = (await sessionService.issue({ userId: split!.id, role: "customer" })).accessToken;

    const { verified } = await otpLogin(number, splitToken, { role: "partner" });
    assert.equal(verified.status, 200, JSON.stringify(verified.body));
    assert.equal(verified.body.data.session.userId, legacy!.id);
    const [folded] = await sql`select merged_into_user_id, status from users where id = ${split!.id}`;
    assert.equal(folded!.merged_into_user_id, legacy!.id);
    assert.equal(folded!.status, "disabled");
    const titles = (await sql`select title from service_requests where customer_id = ${legacy!.id}`).map((row) => row.title);
    assert.deepEqual(titles, ["Đơn đặt bằng tài khoản tách nhầm"]);
  });

  it("claims nothing when two old accounts share the number", async () => {
    const number = phone();
    const [a] = await sql`insert into users (nickname, phone, pin_hash, is_guest, preferred_locale) values ('A', ${number}, 'x', false, 'vi-VN') returning id`;
    const [b] = await sql`insert into users (nickname, phone, pin_hash, is_guest, preferred_locale) values ('B', ${number}, 'x', false, 'vi-VN') returning id`;
    const { verified } = await otpLogin(number);
    assert.equal(verified.status, 200);
    assert.ok(![a!.id, b!.id].includes(verified.body.data.session.userId));
  });

  it("adds a phone to a signed-in account, but not one that belongs to someone else", async () => {
    const takenNumber = phone();
    await otpLogin(takenNumber);
    const google = await post(routes.google, { idToken: googleToken({ sub: `g-${crypto.randomUUID()}`, email: `link-${crypto.randomUUID()}@gmail.com`, name: "Lan Anh" }) });
    const token = google.body.data.accessToken;
    const userId = google.body.data.session.userId;

    await sql`update auth_otp_challenges set created_at = created_at - interval '2 minutes' where phone = ${takenNumber}`;
    const conflict = await otpLogin(takenNumber, token);
    assert.equal(conflict.verified.status, 409);
    assert.equal(conflict.verified.body.error?.code, "IDENTITY_IN_USE");

    const own = phone();
    const linked = await otpLogin(own, token);
    assert.equal(linked.verified.status, 200, JSON.stringify(linked.verified.body));
    assert.equal(linked.verified.body.data.session.userId, userId);
    assert.equal(linked.verified.body.data.linked, true);
    await sql`update auth_otp_challenges set created_at = created_at - interval '2 minutes' where phone = ${own}`;
    const byPhone = await otpLogin(own);
    assert.equal(byPhone.verified.body.data.session.userId, userId, "phone and Google are one account");
  });

  it("answers 401 for an expired session so the app refreshes instead of dropping the guest", async () => {
    const started = await post(routes.start, { phone: phone() }, "not-a-real-token");
    assert.equal(started.status, 401);
    assert.equal(started.body.error?.code, "AUTH_EXPIRED");
  });

  it("only lets the device that asked for the code use it", async () => {
    const visitor = await guest();
    const number = phone();
    const started = await post(routes.start, { phone: number }, visitor.token);
    const elsewhere = await post(routes.verify, { phone: number, challengeId: started.body.data.challengeId, code: "123456" });
    assert.equal(elsewhere.status, 401);
  });

  it("sends a real SMS through eSMS, storing only a hash of the code", async () => {
    process.env.AUTH_SMS_OTP_PROVIDER = "esms";
    process.env.ESMS_API_KEY = "test-key";
    process.env.ESMS_SECRET_KEY = "test-secret";
    process.env.ESMS_BRANDNAME = "ZhaoXi";
    const number = phone();
    const started = await post(routes.start, { phone: number });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    assert.equal(started.body.data.testMode, false);
    assert.equal(sent.length, 1);
    assert.equal(sent[0]!.body.Phone, `0${number.slice(3)}`);
    const code = /(\d{6})/.exec(sent[0]!.body.Content)![1]!;
    const [row] = await sql`select provider, code_hash from auth_otp_challenges where id = ${started.body.data.challengeId}`;
    assert.equal(row!.provider, "esms");
    assert.notEqual(row!.code_hash, code);
    assert.equal(row!.code_hash.length, 64);
    assert.equal((await post(routes.verify, { phone: number, challengeId: started.body.data.challengeId, code: code === "111111" ? "222222" : "111111" })).status, 401);
    assert.equal((await post(routes.verify, { phone: number, challengeId: started.body.data.challengeId, code })).status, 200);
  });

  it("falls back to the second provider when the first one fails", async () => {
    process.env.AUTH_SMS_OTP_PROVIDER = "esms";
    process.env.AUTH_SMS_OTP_FALLBACK_PROVIDER = "unimatrix";
    process.env.ESMS_API_KEY = "test-key";
    process.env.ESMS_SECRET_KEY = "test-secret";
    process.env.UNIMTX_ACCESS_KEY_ID = "test-id";
    process.env.UNIMTX_ACCESS_KEY_SECRET = "test-secret";
    esmsFails = true;
    unimatrixValidCode = "654321";
    const number = phone();
    const started = await post(routes.start, { phone: number });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    assert.deepEqual(sent.map((call) => new URL(call.url).hostname), ["rest.esms.vn", "api.unimtx.com"]);
    const [row] = await sql`select provider, code_hash from auth_otp_challenges where id = ${started.body.data.challengeId}`;
    assert.equal(row!.provider, "unimatrix");
    assert.equal(row!.code_hash, null);
    assert.equal((await post(routes.verify, { phone: number, challengeId: started.body.data.challengeId, code: "111111" })).status, 401);
    assert.equal((await post(routes.verify, { phone: number, challengeId: started.body.data.challengeId, code: "654321" })).status, 200);
  });

  // ---------------------------------------------------------------------------
  // Routing by country, and Zalo (ZNS) codes
  // ---------------------------------------------------------------------------
  const foreignPhone = () => `+1415555${String(crypto.randomInt(0, 1e4)).padStart(4, "0")}`;
  const realProviders = () => {
    process.env.AUTH_SMS_OTP_PROVIDER = "unimatrix";
    process.env.AUTH_SMS_OTP_FALLBACK_PROVIDER = "esms";
    process.env.ESMS_API_KEY = "test-key";
    process.env.ESMS_SECRET_KEY = "test-secret";
    process.env.ESMS_BRANDNAME = "ZhaoXi";
    process.env.UNIMTX_ACCESS_KEY_ID = "test-id";
    process.env.UNIMTX_ACCESS_KEY_SECRET = "test-secret";
  };
  const zaloConfigured = () => {
    realProviders();
    process.env.ESMS_ZNS_OA_ID = "oa-test";
    process.env.ESMS_ZNS_TEMPLATE_ID = "tpl-test";
  };

  it("sends Vietnamese SMS through eSMS first even when Unimatrix is the configured main provider", async () => {
    realProviders();
    const number = phone();
    const started = await post(routes.start, { phone: number });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    assert.deepEqual(sent.map((call) => new URL(call.url).hostname), ["rest.esms.vn"]);
    const [row] = await sql`select provider from auth_otp_challenges where id = ${started.body.data.challengeId}`;
    assert.equal(row!.provider, "esms");
  });

  it("sends foreign numbers straight to Unimatrix and never to eSMS", async () => {
    realProviders();
    process.env.AUTH_SMS_OTP_PROVIDER = "esms";
    process.env.AUTH_SMS_OTP_FALLBACK_PROVIDER = "unimatrix";
    const started = await post(routes.start, { phone: foreignPhone() });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    assert.deepEqual(sent.map((call) => new URL(call.url).hostname), ["api.unimtx.com"]);
    const [row] = await sql`select provider from auth_otp_challenges where id = ${started.body.data.challengeId}`;
    assert.equal(row!.provider, "unimatrix");
  });

  it("signs in with a Zalo code in test mode, and the code only counts for the Zalo channel", async () => {
    const number = phone();
    const started = await post(routes.start, { phone: number, channel: "zalo" });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    assert.equal(started.body.data.channel, "zalo");
    assert.equal(started.body.data.testMode, true);
    assert.equal(started.body.data.smsSwitchAfterSeconds, 20);
    assert.equal(sent.length, 0);
    const challengeId = started.body.data.challengeId;
    assert.equal((await post(routes.verify, { phone: number, challengeId, code: "123456", channel: "sms" })).status, 401);
    const verified = await post(routes.verify, { phone: number, challengeId, code: "123456", channel: "zalo" });
    assert.equal(verified.status, 200, JSON.stringify(verified.body));
    assert.equal(verified.body.data.channel, "zalo");
  });

  it("refuses Zalo for foreign numbers and points to SMS", async () => {
    const refused = await post(routes.start, { phone: foreignPhone(), channel: "zalo" });
    assert.equal(refused.status, 422);
    assert.equal(refused.body.error?.code, "OTP_CHANNEL_NOT_SUPPORTED");
    assert.equal(refused.body.error?.details?.suggestChannel, "sms");
  });

  it("sends a Zalo code through eSMS ZNS with the code in the template data", async () => {
    zaloConfigured();
    process.env.ESMS_ZNS_OTP_PARAM = "ma_otp";
    const number = phone();
    const started = await post(routes.start, { phone: number, channel: "zalo" });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    assert.equal(started.body.data.testMode, false);
    assert.equal(sent.length, 1);
    assert.match(sent[0]!.url, /SendZaloMessage_V5_post\/$/);
    assert.equal(sent[0]!.body.Phone, `0${number.slice(3)}`);
    assert.equal(sent[0]!.body.OAID, "oa-test");
    assert.equal(sent[0]!.body.TempID, "tpl-test");
    assert.equal(sent[0]!.body.TempData[0].key, "ma_otp");
    const code = String(sent[0]!.body.TempData[0].value);
    assert.match(code, /^\d{6}$/);
    const [row] = await sql`select provider, channel, code_hash from auth_otp_challenges where id = ${started.body.data.challengeId}`;
    assert.equal(row!.provider, "esms_zns");
    assert.equal(row!.channel, "zalo");
    assert.equal(row!.code_hash.length, 64);
    const verified = await post(routes.verify, { phone: number, challengeId: started.body.data.challengeId, code, channel: "zalo" });
    assert.equal(verified.status, 200, JSON.stringify(verified.body));
  });

  it("lets eSMS fall back from Zalo to SMS with the same code when ESMS_ZNS_SMS_FALLBACK is on", async () => {
    zaloConfigured();
    process.env.ESMS_ZNS_SMS_FALLBACK = "1";
    const number = phone();
    const started = await post(routes.start, { phone: number, channel: "zalo" });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    assert.equal(sent.length, 1);
    assert.match(sent[0]!.url, /MultiChannelMessage\/$/);
    assert.deepEqual(sent[0]!.body.Channels, ["zalo", "sms"]);
    const [zalo, sms] = sent[0]!.body.Data;
    const code = String(zalo.Params[0]);
    assert.ok(sms.Content.includes(code), "the SMS carries the same code");
    assert.equal(sms.Brandname, "ZhaoXi");
    assert.equal((await post(routes.verify, { phone: number, challengeId: started.body.data.challengeId, code, channel: "zalo" })).status, 200);
  });

  it("explains a Zalo failure, suggests SMS, and lets SMS be sent right away (when the automatic fallback is off)", async () => {
    zaloConfigured();
    process.env.AUTH_OTP_ZALO_SMS_FALLBACK = "0";
    znsFails = true;
    const number = phone();
    const failed = await post(routes.start, { phone: number, channel: "zalo" });
    assert.equal(failed.status, 502);
    assert.equal(failed.body.error?.code, "ZALO_OTP_FAILED");
    assert.equal(failed.body.error?.details?.suggestChannel, "sms");
    assert.equal(failed.body.error?.details?.providerCode, "ESMS_ZNS_789");
    const [left] = await sql`select count(*)::int as n from auth_otp_challenges where phone = ${number}`;
    assert.equal(left!.n, 0, "a failed send does not count against the number");
    const bySms = await post(routes.start, { phone: number });
    assert.equal(bySms.status, 200, JSON.stringify(bySms.body));
    assert.match(sent.at(-1)!.url, /SendMultipleMessage_V4_post_json/);
  });

  // Zalo ZNS straight through the Zalo API (AUTH_ZALO_OTP_PROVIDER=zalo_direct)
  const zaloDirectConfigured = () => {
    realProviders();
    process.env.AUTH_ZALO_OTP_PROVIDER = "zalo_direct";
    process.env.ZALO_APP_ID = "1234567890";
    process.env.ZALO_APP_SECRET = "zalo-app-secret";
    process.env.ZALO_OA_ID = ZALO_TEST_OA_ID;
    process.env.ZALO_OA_REFRESH_TOKEN = `seed-${crypto.randomUUID()}`;
    process.env.ZALO_ZNS_OTP_TEMPLATE_ID = "tpl-otp";
  };

  it("sends a Zalo code straight through the Zalo API, keeps the token pair in Postgres, and verifies the code", async () => {
    await sql`delete from zalo_oa_tokens where oa_id = ${ZALO_TEST_OA_ID}`;
    zaloDirectConfigured();
    process.env.ZALO_OA_TOKEN_ENCRYPTION_KEY = "test-encryption-key";
    const number = phone();
    const started = await post(routes.start, { phone: number, channel: "zalo" });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    assert.equal(started.body.data.channel, "zalo");
    assert.equal(started.body.data.fellBackFrom, undefined);
    assert.equal(started.body.data.expiresInSeconds, 300);
    assert.deepEqual(sent.map((call) => new URL(call.url).hostname), ["oauth.zaloapp.com", "business.openapi.zalo.me"], "no eSMS call");

    const zns = sent[1]!.body;
    assert.equal(zns.phone, number.replace("+", ""));
    assert.equal(zns.template_id, "tpl-otp");
    assert.equal(zns._access_token, "zalo-access-1");
    const code = String(zns.template_data.otp);
    assert.match(code, /^\d{6}$/);

    const [row] = await sql`select provider, channel, provider_ref, code_hash from auth_otp_challenges where id = ${started.body.data.challengeId}`;
    assert.deepEqual({ provider: row!.provider, channel: row!.channel, ref: row!.provider_ref }, { provider: "zalo_direct", channel: "zalo", ref: "zalo-msg-1" });
    assert.ok(row!.code_hash);

    const [stored] = await sql`select access_token, refresh_token from zalo_oa_tokens where oa_id = ${ZALO_TEST_OA_ID}`;
    assert.match(stored!.access_token, /^enc:v1:/, "tokens are encrypted at rest");
    assert.ok(!String(stored!.refresh_token).includes("zalo-refresh"));

    const verified = await post(routes.verify, { phone: number, challengeId: started.body.data.challengeId, code, channel: "zalo" });
    assert.equal(verified.status, 200, JSON.stringify(verified.body));

    // A second code reuses the stored token: no new refresh.
    sent.length = 0;
    const second = phone();
    assert.equal((await post(routes.start, { phone: second, channel: "zalo" })).status, 200);
    assert.deepEqual(sent.map((call) => new URL(call.url).hostname), ["business.openapi.zalo.me"]);
    assert.equal(sent[0]!.body._access_token, "zalo-access-1");
  });

  it("falls back to SMS with the same challenge when the number has no Zalo (error -118)", async () => {
    await sql`delete from zalo_oa_tokens where oa_id = ${ZALO_TEST_OA_ID}`;
    zaloDirectConfigured();
    zaloApiError = -118;
    const number = phone();
    const started = await post(routes.start, { phone: number, channel: "zalo" });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    assert.equal(started.body.data.channel, "sms", "the client must verify with the channel the code really went by");
    assert.equal(started.body.data.fellBackFrom, "zalo");
    assert.equal(started.body.data.smsSwitchAfterSeconds, undefined);

    const smsCall = sent.at(-1)!;
    assert.match(smsCall.url, /SendMultipleMessage_V4_post_json/);
    const code = String(smsCall.body.Content).match(/^(\d{6})/)![1]!;
    const [row] = await sql`select provider, channel from auth_otp_challenges where id = ${started.body.data.challengeId}`;
    assert.deepEqual({ provider: row!.provider, channel: row!.channel }, { provider: "esms", channel: "sms" });

    const asZalo = await post(routes.verify, { phone: number, channel: "zalo", challengeId: started.body.data.challengeId, code });
    assert.equal(asZalo.status, 401, "the code only counts for the channel it was sent by");
    const verified = await post(routes.verify, { phone: number, channel: "sms", challengeId: started.body.data.challengeId, code });
    assert.equal(verified.status, 200, JSON.stringify(verified.body));
  });

  it("falls back to SMS when Zalo is out of balance or its token is bad, and says so only in the logs", async () => {
    for (const zaloError of [-115, -124, -137]) {
      await sql`delete from zalo_oa_tokens where oa_id = ${ZALO_TEST_OA_ID}`;
      zaloDirectConfigured();
      zaloApiError = zaloError;
      const started = await post(routes.start, { phone: phone(), channel: "zalo" });
      assert.equal(started.status, 200, `${zaloError}: ${JSON.stringify(started.body)}`);
      assert.equal(started.body.data.channel, "sms");
      sent.length = 0;
    }
  });

  it("reports ZALO_OTP_FAILED when Zalo and every SMS provider fail", async () => {
    await sql`delete from zalo_oa_tokens where oa_id = ${ZALO_TEST_OA_ID}`;
    zaloDirectConfigured();
    zaloApiError = -118;
    esmsFails = true;
    process.env.UNIMTX_ACCESS_KEY_ID = "";
    const number = phone();
    const failed = await post(routes.start, { phone: number, channel: "zalo" });
    assert.equal(failed.status, 502);
    assert.equal(failed.body.error?.code, "ZALO_OTP_FAILED");
    assert.equal(failed.body.error?.details?.providerCode, "ZALO_ZNS_118");
    const [left] = await sql`select count(*)::int as n from auth_otp_challenges where phone = ${number}`;
    assert.equal(left!.n, 0);
  });

  it("rolls back to eSMS ZNS with AUTH_ZALO_OTP_PROVIDER=esms_zns", async () => {
    zaloDirectConfigured();
    process.env.ESMS_ZNS_OA_ID = "oa-test";
    process.env.ESMS_ZNS_TEMPLATE_ID = "tpl-test";
    process.env.AUTH_ZALO_OTP_PROVIDER = "esms_zns";
    const started = await post(routes.start, { phone: phone(), channel: "zalo" });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    assert.deepEqual(sent.map((call) => new URL(call.url).hostname), ["rest.esms.vn"]);
    assert.match(sent[0]!.url, /SendZaloMessage_V5_post\/$/);
  });

  it("allows switching from Zalo to SMS after a short wait, but keeps the full wait for a plain resend", async () => {
    const viaZalo = phone();
    assert.equal((await post(routes.start, { phone: viaZalo, channel: "zalo" })).status, 200);
    assert.equal((await post(routes.start, { phone: viaZalo })).body.error?.code, "OTP_RESEND_TOO_SOON");
    await sql`update auth_otp_challenges set created_at = created_at - interval '21 seconds' where phone = ${viaZalo}`;
    assert.equal((await post(routes.start, { phone: viaZalo, channel: "zalo" })).body.error?.code, "OTP_RESEND_TOO_SOON", "another Zalo send keeps the full wait");
    const switched = await post(routes.start, { phone: viaZalo });
    assert.equal(switched.status, 200, JSON.stringify(switched.body));

    const viaSms = phone();
    assert.equal((await post(routes.start, { phone: viaSms })).status, 200);
    await sql`update auth_otp_challenges set created_at = created_at - interval '21 seconds' where phone = ${viaSms}`;
    assert.equal((await post(routes.start, { phone: viaSms })).body.error?.code, "OTP_RESEND_TOO_SOON");
  });

  it("does not offer Zalo in production until ZNS is configured", async () => {
    process.env.VERCEL_ENV = "production";
    realProviders();
    const refused = await post(routes.start, { phone: phone(), channel: "zalo" });
    assert.equal(refused.status, 503);
    assert.equal(refused.body.error?.code, "ZALO_OTP_NOT_CONFIGURED");
    assert.equal(refused.body.error?.details?.suggestChannel, "sms");
    assert.equal(sent.length, 0);
  });

  it("refuses test mode in production except for the reviewers' numbers", async () => {
    process.env.VERCEL_ENV = "production";
    const blocked = await post(routes.start, { phone: phone() });
    assert.equal(blocked.status, 503);
    assert.equal(blocked.body.error?.code, "OTP_PROVIDER_NOT_CONFIGURED");
    const reviewer = phone();
    process.env.AUTH_OTP_TEST_PHONES = reviewer;
    const { verified } = await otpLogin(reviewer);
    assert.equal(verified.status, 200);
  });

  // ---------------------------------------------------------------------------
  // Google
  // ---------------------------------------------------------------------------
  it("signs up with Google, then signs the same Google account in from iOS", async () => {
    const sub = `g-${crypto.randomUUID()}`;
    const email = `minh-${crypto.randomUUID().slice(0, 8)}@gmail.com`;
    const web = await post(routes.google, { idToken: googleToken({ sub, email, name: "Minh Trần", picture: "https://lh3.googleusercontent.com/a/x" }) });
    assert.equal(web.status, 200, JSON.stringify(web.body));
    assert.equal(web.body.data.isNewUser, true);
    assert.equal(web.body.data.session.displayName, "Minh Trần");
    assert.equal(web.body.data.needsProfileCompletion, false);
    const [user] = await sql`select email, email_verified_at, avatar_url from users where id = ${web.body.data.session.userId}`;
    assert.equal(user!.email, email);
    assert.ok(user!.email_verified_at);

    const ios = await post(routes.google, { idToken: googleToken({ sub, email }, { aud: IOS_CLIENT }) });
    assert.equal(ios.body.data.session.userId, web.body.data.session.userId);
    assert.equal(ios.body.data.isNewUser, false);
  });

  it("joins a second Google sign-in with the same verified email to the same user", async () => {
    const email = `same-${crypto.randomUUID().slice(0, 8)}@gmail.com`;
    const first = await post(routes.google, { idToken: googleToken({ sub: `g-${crypto.randomUUID()}`, email }) });
    const second = await post(routes.google, { idToken: googleToken({ sub: `g-${crypto.randomUUID()}`, email: email.toUpperCase() }) });
    assert.equal(second.body.data.session.userId, first.body.data.session.userId);
  });

  it("does not join on an email Google did not verify, nor on an email typed into an account", async () => {
    const email = `typed-${crypto.randomUUID().slice(0, 8)}@gmail.com`;
    const [typed] = await sql`insert into users (nickname, email, username, password_hash, is_guest, preferred_locale) values ('Có mật khẩu', ${email}, ${`u${crypto.randomUUID().slice(0, 8)}`}, 'scrypt$x$y', false, 'vi-VN') returning id`;
    const google = await post(routes.google, { idToken: googleToken({ sub: `g-${crypto.randomUUID()}`, email }) });
    assert.notEqual(google.body.data.session.userId, typed!.id);
    const unverified = await post(routes.google, { idToken: googleToken({ sub: `g-${crypto.randomUUID()}`, email, email_verified: false }) });
    assert.notEqual(unverified.body.data.session.userId, google.body.data.session.userId);
  });

  it("rejects tokens for another app, expired, or not signed by Google", async () => {
    const claims = { sub: `g-${crypto.randomUUID()}`, email: "x@gmail.com" };
    assert.equal((await post(routes.google, { idToken: googleToken(claims, { aud: "someone-else.apps.googleusercontent.com" }) })).body.error?.code, "GOOGLE_TOKEN_AUDIENCE");
    assert.equal((await post(routes.google, { idToken: googleToken(claims, { exp: Math.floor(Date.now() / 1000) - 600 }) })).body.error?.code, "GOOGLE_TOKEN_EXPIRED");
    const forged = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
    const bad = await post(routes.google, { idToken: googleToken(claims, { key: forged }) });
    assert.equal(bad.status, 401);
    assert.equal(bad.body.error?.code, "GOOGLE_TOKEN_INVALID");
    assert.equal((await post(routes.google, { idToken: "not.a.jwt" })).status, 401);
  });

  it("keeps a guest's orders when the guest signs in with an existing Google account", async () => {
    const sub = `g-${crypto.randomUUID()}`;
    const owner = (await post(routes.google, { idToken: googleToken({ sub, email: `${sub}@gmail.com` }) })).body.data.session.userId;
    const visitor = await guest();
    await addRequest(visitor.id, "Đặt phòng khi là khách");
    const signedIn = await post(routes.google, { idToken: googleToken({ sub, email: `${sub}@gmail.com` }) }, visitor.token);
    assert.equal(signedIn.status, 200);
    assert.equal(signedIn.body.data.session.userId, owner);
    const [moved] = await sql`select count(*)::int as n from service_requests where customer_id = ${owner}`;
    assert.equal(moved!.n, 1);
  });

  it("signs a partner in with the partner role", async () => {
    const partner = await post(routes.google, { role: "partner", idToken: googleToken({ sub: `g-${crypto.randomUUID()}`, email: `shop-${crypto.randomUUID().slice(0, 6)}@gmail.com` }) });
    assert.equal(partner.body.data.session.role, "partner");
  });
});
