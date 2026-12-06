import crypto from "node:crypto";
import path from "node:path";
import { readFileSync } from "node:fs";
import dotenv from "dotenv";

/**
 * OTP providers (SMS, Zalo ZNS, WhatsApp) behind one small interface.
 *
 * Two kinds:
 *   - "message" providers only deliver a text: ZhaoXi makes the code and checks it
 *     (eSMS.vn SMS, eSMS.vn Zalo ZNS, test mode);
 *   - "verify" providers make and check the code themselves (Unimatrix, Supabase,
 *     the generic zhaoxi-otp-adapter-v1 endpoint).
 *
 * Routing, cheapest first:
 *   - Vietnamese numbers (+84): SMS goes through eSMS brandname first; Zalo goes through
 *     eSMS ZNS (only +84, only when ESMS_ZNS_OA_ID and ESMS_ZNS_TEMPLATE_ID are set).
 *   - Every other calling code: Unimatrix first. eSMS is never tried, it cannot send abroad.
 * AUTH_SMS_OTP_PROVIDER / AUTH_SMS_OTP_FALLBACK_PROVIDER add the providers tried after
 * those, in that order. "test" sends nothing and accepts AUTH_OTP_TEST_CODE.
 */

export type OtpChannel = "sms" | "zalo" | "whatsapp";
export type ProviderName = "test" | "esms" | "esms_zns" | "unimatrix" | "supabase" | "generic";
export const OTP_ADAPTER_CONTRACT = "zhaoxi-otp-adapter-v1";

export class OtpProviderError extends Error {
  constructor(public readonly code: string, public readonly status: number, message: string) {
    super(message);
  }
}

export type SendInput = { phone: string; channel: OtpChannel; code: string; locale: string; challengeId: string };
export type OtpProvider = {
  name: ProviderName;
  /** true: the provider makes and checks the code; ZhaoXi never sees it. */
  ownsCode: boolean;
  configured(phone?: string, channel?: OtpChannel): boolean;
  send(input: SendInput): Promise<{ providerRef?: string }>;
  verify?(input: { phone: string; channel: OtpChannel; code: string; providerRef: string | null }): Promise<boolean>;
};

const env = (name: string) => process.env[name]?.trim() || "";

// China credentials never replace Global ones: +86 goes through Unimatrix China,
// every other calling code through Unimatrix Global.
const chinaEnv = (() => {
  try {
    return dotenv.parse(readFileSync(path.resolve(process.cwd(), ".env.unimatrix-china.local")));
  } catch {
    return {} as Record<string, string>;
  }
})();

/** A Vercel production deployment, or `next start` outside Vercel. */
export function isProductionDeployment() {
  const vercel = env("VERCEL_ENV");
  return vercel ? vercel === "production" : process.env.NODE_ENV === "production";
}

export function testCode() {
  const code = env("AUTH_OTP_TEST_CODE");
  return /^\d{6}$/.test(code) ? code : "123456";
}

function testPhones() {
  return new Set(env("AUTH_OTP_TEST_PHONES").split(",").map((value) => value.replace(/[\s()-]/g, "")).filter(Boolean));
}

/**
 * Test mode sends no SMS. Outside production it is on when AUTH_SMS_OTP_PROVIDER=test, or when
 * no real provider is set up. In production it only ever applies to AUTH_OTP_TEST_PHONES (for
 * example a number for the App Store / Google Play reviewers).
 */
export function testModeApplies(phone: string, realProviderAvailable: boolean) {
  if (testPhones().has(phone)) return true;
  if (isProductionDeployment()) return false;
  return env("AUTH_SMS_OTP_PROVIDER").toLowerCase() === "test" || !realProviderAvailable;
}

export function otpMessage(code: string) {
  const template = env("AUTH_OTP_SMS_TEMPLATE");
  if (template.includes("{code}")) return template.replaceAll("{code}", code);
  // Carriers only deliver brandname texts that match a registered template, so the
  // default keeps the wording already registered for each brandname.
  return env("ESMS_BRANDNAME").toLowerCase() === "baotrixemay"
    ? `${code} la ma xac minh dang ky Baotrixemay cua ban`
    : `${code} la ma xac minh ZhaoXi cua ban`;
}

async function postJson(url: string, init: { headers?: Record<string, string>; body: unknown }, providerLabel: string) {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...(init.headers || {}) },
      body: JSON.stringify(init.body),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new OtpProviderError("OTP_PROVIDER_UNAVAILABLE", 503, `${providerLabel} is unavailable.`);
  }
  // Provider answers are untyped JSON; each caller checks the fields it reads.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const payload = (await response.json().catch(() => null)) as any;
  return { response, payload };
}

// ---------------------------------------------------------------------------
// Test mode
// ---------------------------------------------------------------------------
const testProvider: OtpProvider = {
  name: "test",
  ownsCode: false,
  configured: () => true,
  async send({ phone }) {
    console.info("[otp.test] no SMS sent", { phone: `${phone.slice(0, 4)}…${phone.slice(-3)}` });
    return {};
  },
};

// ---------------------------------------------------------------------------
// eSMS.vn (Vietnamese brandname SMS)
// ---------------------------------------------------------------------------
function esmsConfig() {
  const apiKey = env("ESMS_API_KEY");
  const secretKey = env("ESMS_SECRET_KEY");
  if (!apiKey || !secretKey) return null;
  return {
    apiKey,
    secretKey,
    brandname: env("ESMS_BRANDNAME"),
    smsType: env("ESMS_SMS_TYPE") || "2",
    sandbox: ["1", "true"].includes(env("ESMS_SANDBOX").toLowerCase()) ? "1" : "0",
  };
}

export function esmsPhone(phone: string) {
  return phone.startsWith("+84") ? `0${phone.slice(3)}` : phone.replace(/^\+/, "");
}

/** eSMS only delivers inside Vietnam; a phone of undefined means "any Vietnamese number". */
const isVietnamese = (phone?: string) => phone === undefined || phone.startsWith("+84");

const esmsProvider: OtpProvider = {
  name: "esms",
  ownsCode: false,
  configured: (phone, channel = "sms") => channel === "sms" && isVietnamese(phone) && Boolean(esmsConfig()),
  async send({ phone, code, challengeId }) {
    const config = esmsConfig();
    if (!config) throw new OtpProviderError("OTP_PROVIDER_NOT_CONFIGURED", 503, "eSMS is not configured.");
    const { response, payload } = await postJson(
      "https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_post_json/",
      {
        body: {
          ApiKey: config.apiKey,
          SecretKey: config.secretKey,
          Phone: esmsPhone(phone),
          Content: otpMessage(code),
          ...(config.brandname ? { Brandname: config.brandname } : {}),
          SmsType: config.smsType,
          IsUnicode: "0",
          Sandbox: config.sandbox,
          RequestId: challengeId,
        },
      },
      "eSMS",
    );
    if (!response.ok || String(payload?.CodeResult || "") !== "100") {
      throw new OtpProviderError(`ESMS_${String(payload?.CodeResult || "REJECTED")}`, 502, "eSMS rejected the OTP request.");
    }
    return { providerRef: typeof payload?.SMSID === "string" ? payload.SMSID : undefined };
  },
};

// ---------------------------------------------------------------------------
// eSMS.vn Zalo ZNS (Vietnamese numbers that use Zalo; about 400đ a message)
// ---------------------------------------------------------------------------
function esmsZnsConfig() {
  const base = esmsConfig();
  const oaId = env("ESMS_ZNS_OA_ID");
  const templateId = env("ESMS_ZNS_TEMPLATE_ID");
  if (!base || !oaId || !templateId) return null;
  return {
    ...base,
    oaId,
    templateId,
    // The name of the code parameter in the approved ZNS template.
    codeParam: env("ESMS_ZNS_OTP_PARAM") || "otp",
    // eSMS itself sends the same code by SMS when the Zalo message cannot be delivered
    // (no Zalo account, message refused). Needs a brandname for the SMS part.
    smsFallback: ["1", "true"].includes(env("ESMS_ZNS_SMS_FALLBACK").toLowerCase()) && Boolean(base.brandname),
  };
}

/** True when Zalo codes can really be sent (keys, OA and template are all set). */
export function zaloOtpConfigured() {
  return Boolean(esmsZnsConfig());
}

const esmsZnsProvider: OtpProvider = {
  name: "esms_zns",
  ownsCode: false,
  configured: (phone, channel = "zalo") => channel === "zalo" && isVietnamese(phone) && Boolean(esmsZnsConfig()),
  async send({ phone, code, challengeId }) {
    const config = esmsZnsConfig();
    if (!config) throw new OtpProviderError("OTP_PROVIDER_NOT_CONFIGURED", 503, "Zalo ZNS is not configured.");
    const credentials = { ApiKey: config.apiKey, SecretKey: config.secretKey, Phone: esmsPhone(phone) };
    const { response, payload } = config.smsFallback
      ? await postJson("https://rest.esms.vn/MainService.svc/json/MultiChannelMessage/", {
        body: {
          ...credentials,
          Channels: ["zalo", "sms"],
          Data: [
            { TempID: config.templateId, Params: [code], OAID: config.oaId, RequestId: challengeId, Sandbox: config.sandbox, SendingMode: "1" },
            {
              Content: otpMessage(code),
              IsUnicode: "0",
              SmsType: config.smsType,
              Brandname: config.brandname,
              RequestId: `${challengeId}-sms`,
              Sandbox: config.sandbox,
            },
          ],
        },
      }, "eSMS ZNS")
      : await postJson("https://rest.esms.vn/MainService.svc/json/SendZaloMessage_V5_post/", {
        body: {
          ...credentials,
          OAID: config.oaId,
          TempID: config.templateId,
          TempData: [{ key: config.codeParam, value: code }],
          RequestId: challengeId,
          Sandbox: config.sandbox,
          SendingMode: "1",
        },
      }, "eSMS ZNS");
    if (!response.ok || String(payload?.CodeResult || "") !== "100") {
      console.error("[otp.esms_zns] rejected", { status: response.status, code: payload?.CodeResult });
      throw new OtpProviderError(`ESMS_ZNS_${String(payload?.CodeResult || "REJECTED")}`, 502, "eSMS rejected the Zalo OTP request.");
    }
    return { providerRef: typeof payload?.SMSID === "string" ? payload.SMSID : undefined };
  },
};

// ---------------------------------------------------------------------------
// Unimatrix (international; the code is made and checked by Unimatrix)
// ---------------------------------------------------------------------------
function unimatrixConfig(phone?: string) {
  const isChina = phone?.startsWith("+86") === true;
  const pick = (name: string) => (isChina ? chinaEnv[name] : process.env[name])?.trim() || "";
  const accessKeyId = pick("UNIMTX_ACCESS_KEY_ID");
  const accessKeySecret = pick("UNIMTX_ACCESS_KEY_SECRET");
  const baseUrl = (pick("UNIMTX_API_BASE_URL") || (isChina ? "https://api-cn.unimtx.com" : "https://api.unimtx.com")).replace(/\/$/, "");
  const smsSignature = isChina ? (chinaEnv.UNIMTX_CHINA_SMS_SIGNATURE || chinaEnv.UNIMTX_SMS_SIGNATURE || "").trim() : env("UNIMTX_SMS_SIGNATURE");
  return accessKeyId && accessKeySecret ? { accessKeyId, accessKeySecret, baseUrl, smsSignature } : null;
}

function unimatrixUrl(action: "otp.send" | "otp.verify", phone: string) {
  const config = unimatrixConfig(phone);
  if (!config) throw new OtpProviderError("OTP_PROVIDER_NOT_CONFIGURED", 503, "Unimatrix is not configured.");
  const params = new URLSearchParams({
    action,
    accessKeyId: config.accessKeyId,
    algorithm: "hmac-sha256",
    timestamp: String(Date.now()),
    nonce: crypto.randomBytes(18).toString("hex"),
  });
  const signingText = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("&");
  params.set("signature", crypto.createHmac("sha256", config.accessKeySecret).update(signingText).digest("base64"));
  return `${config.baseUrl}/?${params.toString()}`;
}

async function callUnimatrix(action: "otp.send" | "otp.verify", body: Record<string, unknown>, phone: string) {
  const { response, payload } = await postJson(unimatrixUrl(action, phone), { body }, "Unimatrix");
  if (!response.ok || String(payload?.code) !== "0") {
    console.error("[otp.unimatrix] rejected", { status: response.status, code: payload?.code, action });
    throw new OtpProviderError(`UNIMATRIX_${String(payload?.code || "REJECTED")}`, response.status >= 400 && response.status < 500 ? response.status : 502, "Unimatrix rejected the OTP request.");
  }
  return payload?.data ?? {};
}

const unimatrixProvider: OtpProvider = {
  name: "unimatrix",
  ownsCode: true,
  configured: (phone, channel = "sms") => channel === "sms" && Boolean(unimatrixConfig(phone)),
  async send({ phone }) {
    const config = unimatrixConfig(phone);
    if (phone.startsWith("+86") && !config?.smsSignature) {
      throw new OtpProviderError("UNIMATRIX_CHINA_SIGNATURE_REQUIRED", 422, "A pre-approved China SMS signature is required for +86 OTP delivery.");
    }
    const data = await callUnimatrix("otp.send", {
      to: phone,
      digits: 6,
      intent: "zhaoxi_registration",
      channel: "sms",
      ttl: 300,
      ...(phone.startsWith("+86") ? { signature: config?.smsSignature } : {}),
    }, phone);
    return { providerRef: typeof data?.id === "string" ? data.id : undefined };
  },
  async verify({ phone, code }) {
    const data = await callUnimatrix("otp.verify", { to: phone, code, intent: "zhaoxi_registration", ttl: 300 }, phone);
    return data?.valid === true;
  },
};

// ---------------------------------------------------------------------------
// Supabase Auth phone OTP (Supabase sends and checks the code)
// ---------------------------------------------------------------------------
function supabaseConfig() {
  const url = env("SUPABASE_URL").replace(/\/$/, "");
  const apiKey = env("SUPABASE_PUBLISHABLE_KEY") || env("SUPABASE_ANON_KEY");
  return url && apiKey ? { url, apiKey } : null;
}

const supabaseProvider: OtpProvider = {
  name: "supabase",
  ownsCode: true,
  configured: (_phone, channel = "sms") => channel === "sms" && Boolean(supabaseConfig()),
  async send({ phone }) {
    const config = supabaseConfig();
    if (!config) throw new OtpProviderError("OTP_PROVIDER_NOT_CONFIGURED", 503, "Supabase is not configured.");
    const { response } = await postJson(`${config.url}/auth/v1/otp`, {
      headers: { apikey: config.apiKey, authorization: `Bearer ${config.apiKey}` },
      body: { phone, create_user: true },
    }, "Supabase");
    if (!response.ok) throw new OtpProviderError("SUPABASE_OTP_START_FAILED", 502, "Supabase could not send the SMS OTP.");
    return {};
  },
  async verify({ phone, code }) {
    const config = supabaseConfig();
    if (!config) return false;
    const { response, payload } = await postJson(`${config.url}/auth/v1/verify`, {
      headers: { apikey: config.apiKey, authorization: `Bearer ${config.apiKey}` },
      body: { type: "sms", phone, token: code },
    }, "Supabase");
    return response.ok && Boolean(payload?.access_token);
  },
};

// ---------------------------------------------------------------------------
// Generic adapter endpoint (contract zhaoxi-otp-adapter-v1), SMS or WhatsApp
// ---------------------------------------------------------------------------
function genericConfig(channel: OtpChannel) {
  const prefix = channel === "sms" ? "AUTH_SMS_OTP_PROVIDER" : "AUTH_WHATSAPP_OTP_PROVIDER";
  const url = env(`${prefix}_URL`);
  const token = env(`${prefix}_TOKEN`);
  return url && token ? { url, token } : null;
}

async function callGeneric(channel: OtpChannel, body: Record<string, unknown>) {
  const config = genericConfig(channel);
  if (!config) throw new OtpProviderError("OTP_PROVIDER_NOT_CONFIGURED", 503, "OTP provider is not configured.");
  const { response, payload } = await postJson(config.url, {
    headers: { authorization: `Bearer ${config.token}`, "x-zhaoxi-otp-contract": OTP_ADAPTER_CONTRACT },
    body: { ...body, channel, requestId: crypto.randomUUID() },
  }, "OTP provider");
  if (!response.ok || payload?.ok === false) {
    throw new OtpProviderError(String(payload?.error?.code || payload?.code || "OTP_PROVIDER_REJECTED"), 502, "OTP provider rejected the request.");
  }
  return payload?.data ?? payload ?? {};
}

const genericProvider: OtpProvider = {
  name: "generic",
  ownsCode: true,
  configured: (_phone, channel = "sms") => Boolean(genericConfig(channel)),
  async send({ phone, channel, locale }) {
    const data = await callGeneric(channel, { action: "start", phone, locale, purpose: "sign_in" });
    const providerRef = String(data?.challengeId || "").trim();
    if (!providerRef) throw new OtpProviderError("OTP_PROVIDER_CONTRACT_INVALID", 502, "OTP provider did not return a challenge ID.");
    return { providerRef };
  },
  async verify({ phone, channel, code, providerRef }) {
    const data = await callGeneric(channel, { action: "verify", phone, challengeId: providerRef, code, purpose: "sign_in" });
    return data?.verified === true;
  },
};

const providers: Record<ProviderName, OtpProvider> = {
  test: testProvider,
  esms: esmsProvider,
  esms_zns: esmsZnsProvider,
  unimatrix: unimatrixProvider,
  supabase: supabaseProvider,
  generic: genericProvider,
};

export function providerByName(name: string): OtpProvider | null {
  return (providers as Record<string, OtpProvider>)[name] ?? null;
}

function configuredName(variable: string): ProviderName | null {
  const value = env(variable).toLowerCase();
  return value in providers && value !== "test" ? (value as ProviderName) : null;
}

/** Real providers to try for this phone, main one first. */
export function realProvidersFor(phone: string, channel: OtpChannel): OtpProvider[] {
  if (channel === "whatsapp") return genericProvider.configured(phone, "whatsapp") ? [genericProvider] : [];
  if (channel === "zalo") return esmsZnsProvider.configured(phone, "zalo") ? [esmsZnsProvider] : [];
  // Cheapest route first: eSMS brandname inside Vietnam (about 500đ), Unimatrix abroad
  // (about 2,700đ, and the only route with the approved China signature +86 needs).
  // eSMS drops out for foreign numbers on its own (configured() is false for them).
  const order: ProviderName[] = [phone.startsWith("+84") ? "esms" : "unimatrix"];
  for (const name of [configuredName("AUTH_SMS_OTP_PROVIDER"), configuredName("AUTH_SMS_OTP_FALLBACK_PROVIDER")]) {
    if (name) order.push(name);
  }
  order.push("generic");
  return [...new Set(order)].map((name) => providers[name]).filter((provider) => provider.configured(phone, channel));
}

/** The providers to use, in order; test mode replaces them all. */
export function providersFor(phone: string, channel: OtpChannel): OtpProvider[] {
  const real = realProvidersFor(phone, channel);
  return testModeApplies(phone, real.length > 0) ? [testProvider] : real;
}

export function smsCapabilities() {
  const sample = "+84900000000";
  const real = realProvidersFor(sample, "sms");
  const realZalo = realProvidersFor(sample, "zalo");
  const forceTest = env("AUTH_SMS_OTP_PROVIDER").toLowerCase() === "test";
  return {
    sms: real.length > 0 || testModeApplies(sample, false) || testPhones().size > 0 || realProvidersFor("+8613800000000", "sms").length > 0,
    whatsapp: genericProvider.configured(undefined, "whatsapp"),
    testMode: !isProductionDeployment() && (forceTest || real.length === 0),
    providers: real.map((provider) => provider.name),
    // Zalo is offered for +84 numbers only; outside production test mode stands in for it.
    zalo: realZalo.length > 0 || testModeApplies(sample, realZalo.length > 0),
    zaloTestMode: !isProductionDeployment() && (forceTest || realZalo.length === 0),
  };
}
