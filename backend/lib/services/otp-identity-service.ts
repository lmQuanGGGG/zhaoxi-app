import crypto from "node:crypto";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { authOtpChallenges } from "@/db/schema";
import { accountLinkingService, AccountLinkError } from "@/lib/services/account-linking-service";
import type { PublicAuthSession } from "@/lib/services/session-service";
import {
  OTP_ADAPTER_CONTRACT,
  OtpProviderError,
  providerByName,
  providersFor,
  realProvidersFor,
  smsCapabilities,
  testCode,
  type OtpChannel,
  type OtpProvider,
} from "@/lib/services/sms-otp-providers";

/**
 * Phone sign-in and sign-up with a one-time code sent by SMS or, for Vietnamese numbers,
 * by Zalo (ZNS).
 *
 *   start:  checks the send limits, stores the challenge in Postgres, sends the code.
 *   verify: counts the attempt atomically, checks the code, then hands the verified phone
 *           to the account linking service (new account, existing account, guest kept).
 *
 * Works with or without a session: no session signs in or creates the account, a guest
 * session keeps the guest's orders, a signed-in session adds the phone to that account.
 * The start answer is the same whether the number has an account or not, so it cannot be
 * used to find out who is registered.
 */

export { OTP_ADAPTER_CONTRACT };
export type { OtpChannel };

export class OtpIdentityError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export type OtpRequestContext = { clientIp?: string | null };

/**
 * How long a code works. The Zalo ZNS template text says "có hiệu lực 5 phút" and Unimatrix is
 * told ttl 300, so this must never go above 300 (a test keeps the three in step).
 */
export const OTP_CODE_TTL_SECONDS = 300;
const CODE_TTL_SECONDS = OTP_CODE_TTL_SECONDS;

/** When every Zalo provider fails, send the code by SMS at once (AUTH_OTP_ZALO_SMS_FALLBACK, default on). */
function zaloSmsFallbackEnabled() {
  return !["0", "false", "off", "no"].includes((process.env.AUTH_OTP_ZALO_SMS_FALLBACK || "").trim().toLowerCase());
}

function limit(name: string, fallback: number) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

function limits() {
  return {
    resendSeconds: limit("AUTH_OTP_RESEND_SECONDS", 60),
    // Zalo reports "this number has no Zalo" only after the send, so someone whose Zalo
    // message never arrives may ask for the code by SMS sooner than a plain resend.
    zaloToSmsSeconds: limit("AUTH_OTP_ZALO_TO_SMS_SECONDS", 20),
    perPhoneHour: limit("AUTH_OTP_MAX_PER_PHONE_HOUR", 5),
    perPhoneDay: limit("AUTH_OTP_MAX_PER_PHONE_DAY", 10),
    perIpHour: limit("AUTH_OTP_MAX_PER_IP_HOUR", 30),
    globalHour: limit("AUTH_OTP_MAX_GLOBAL_HOUR", 1000),
    attempts: limit("AUTH_OTP_MAX_ATTEMPTS", 5),
  };
}

/** Calling codes OTP may be sent to. Narrow on purpose: SMS pumping fraud targets far-away premium numbers. */
function allowedCallingCodes() {
  return (process.env.AUTH_OTP_ALLOWED_COUNTRY_CODES || "84,86,852,1")
    .split(",").map((value) => value.trim().replace(/^\+/, "")).filter((value) => /^\d{1,4}$/.test(value));
}

/** E.164; accepts Vietnamese local numbers (0901234567) and the common "+84 0901…" slip. */
export function normalizePhone(value: unknown) {
  let phone = String(value || "").replace(/[\s().-]/g, "");
  if (/^0\d{9}$/.test(phone)) phone = `+84${phone.slice(1)}`;
  if (/^84\d{9}$/.test(phone)) phone = `+${phone}`;
  if (/^\+840\d{9}$/.test(phone)) phone = `+84${phone.slice(4)}`;
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
    throw new OtpIdentityError("PHONE_INVALID", 422, "Phone must use international format, for example +84901234567.");
  }
  if (phone.startsWith("+84") && !/^\+84[35789]\d{8}$/.test(phone)) {
    throw new OtpIdentityError("PHONE_INVALID", 422, "This is not a Vietnamese mobile number.");
  }
  if (!allowedCallingCodes().some((code) => phone.startsWith(`+${code}`))) {
    throw new OtpIdentityError("PHONE_COUNTRY_NOT_SUPPORTED", 422, "SMS codes cannot be sent to this country yet.");
  }
  return phone;
}

function normalizeChannel(value: unknown): OtpChannel {
  if (value === undefined || value === null || value === "" || value === "sms") return "sms";
  if (value === "zalo" || value === "whatsapp") return value;
  throw new OtpIdentityError("OTP_CHANNEL_INVALID", 422, "Unsupported OTP channel.");
}

/** Zalo only exists for Vietnamese numbers; anything else has to use SMS. */
function assertChannelFitsPhone(channel: OtpChannel, phone: string) {
  if (channel === "zalo" && !phone.startsWith("+84")) {
    throw new OtpIdentityError("OTP_CHANNEL_NOT_SUPPORTED", 422, "Zalo codes are only sent to Vietnamese numbers.", { suggestChannel: "sms" });
  }
}

function codeHash(challengeId: string, code: string) {
  const secret = process.env.AUTH_OTP_CHALLENGE_SECRET?.trim() || "zhaoxi-otp-v2";
  return crypto.createHmac("sha256", secret).update(`${challengeId}:${code}`).digest("hex");
}

export function hashClientIp(ip: string | null | undefined) {
  const value = String(ip || "").trim();
  return value ? crypto.createHash("sha256").update(`zhaoxi-otp-ip:${value}`).digest("hex") : null;
}

function maskPhone(phone: string) {
  return `${phone.slice(0, Math.max(3, phone.length - 4)).replace(/\d/g, "•")}${phone.slice(-4)}`;
}

function sessionUserId(session: PublicAuthSession | null) {
  return session && (session.role === "customer" || session.role === "partner") ? session.userId : null;
}

const invalid = () => new OtpIdentityError("OTP_INVALID_OR_EXPIRED", 401, "OTP is invalid or expired.");

export class OtpIdentityService {
  capabilities() {
    const caps = smsCapabilities();
    return {
      sms: caps.sms,
      zalo: caps.zalo,
      zaloTestMode: caps.zaloTestMode,
      whatsapp: caps.whatsapp,
      testMode: caps.testMode,
      contract: OTP_ADAPTER_CONTRACT,
    };
  }

  async start(session: PublicAuthSession | null, input: Record<string, unknown> | null | undefined, context: OtpRequestContext = {}) {
    const channel = normalizeChannel(input?.channel);
    const phone = normalizePhone(input?.phone);
    assertChannelFitsPhone(channel, phone);
    const locale = String(input?.locale || "vi-VN").slice(0, 10);
    const candidates = providersFor(phone, channel);
    if (!candidates.length) {
      if (channel === "zalo") {
        throw new OtpIdentityError("ZALO_OTP_NOT_CONFIGURED", 503, "Zalo codes are not available. Use SMS instead.", { suggestChannel: "sms" });
      }
      throw new OtpIdentityError("OTP_PROVIDER_NOT_CONFIGURED", 503, "SMS sign-in is not configured.");
    }
    const testMode = candidates[0]!.name === "test";
    const rules = limits();
    const ipHash = hashClientIp(context.clientIp);
    const userId = sessionUserId(session);
    const db = getDb();

    // Check the limits and reserve the challenge in one transaction, serialised per
    // phone, so parallel requests cannot slip past the limits together.
    const challenge = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`otp:${phone}`}))`);
      const [stats] = (await tx.execute(sql`
        select
          (select max(created_at) from auth_otp_challenges where phone = ${phone}) as last_sent,
          (select channel from auth_otp_challenges where phone = ${phone} order by created_at desc limit 1) as last_channel,
          (select count(*)::int from auth_otp_challenges where phone = ${phone} and created_at > now() - interval '1 hour') as phone_hour,
          (select count(*)::int from auth_otp_challenges where phone = ${phone} and created_at > now() - interval '1 day') as phone_day,
          (select count(*)::int from auth_otp_challenges where ${ipHash}::text is not null and ip_hash = ${ipHash} and created_at > now() - interval '1 hour') as ip_hour,
          (select count(*)::int from auth_otp_challenges where created_at > now() - interval '1 hour') as global_hour
      `)) as unknown as Array<{ last_sent: string | Date | null; last_channel: string | null; phone_hour: number; phone_day: number; ip_hour: number; global_hour: number }>;
      const lastSent = stats?.last_sent ? new Date(stats.last_sent).getTime() : 0;
      const switchingToSms = stats?.last_channel === "zalo" && channel === "sms";
      const resendSeconds = switchingToSms ? Math.min(rules.zaloToSmsSeconds, rules.resendSeconds) : rules.resendSeconds;
      const waitSeconds = Math.ceil((lastSent + resendSeconds * 1000 - Date.now()) / 1000);
      if (waitSeconds > 0) {
        throw new OtpIdentityError("OTP_RESEND_TOO_SOON", 429, "Please wait before requesting another code.", { retryAfterSeconds: waitSeconds });
      }
      if ((stats?.phone_hour ?? 0) >= rules.perPhoneHour || (stats?.phone_day ?? 0) >= rules.perPhoneDay) {
        throw new OtpIdentityError("OTP_RATE_LIMITED", 429, "Too many codes were sent to this number. Try again later.");
      }
      if ((stats?.ip_hour ?? 0) >= rules.perIpHour || (stats?.global_hour ?? 0) >= rules.globalHour) {
        throw new OtpIdentityError("OTP_RATE_LIMITED", 429, "Too many codes were requested. Try again later.");
      }
      // A new code replaces any earlier one for this number.
      await tx.update(authOtpChallenges).set({ consumedAt: new Date() })
        .where(and(eq(authOtpChallenges.phone, phone), isNull(authOtpChallenges.consumedAt)));
      const [row] = await tx.insert(authOtpChallenges).values({
        phone,
        channel,
        provider: candidates[0]!.name,
        requestedByUserId: userId,
        ipHash,
        maxAttempts: rules.attempts,
        expiresAt: new Date(Date.now() + CODE_TTL_SECONDS * 1000),
      }).returning({ id: authOtpChallenges.id });
      return row!;
    });

    let lastError: unknown = null;
    let usedChannel: OtpChannel = channel;
    const attempt = async (providerList: OtpProvider[], via: OtpChannel) => {
      for (const provider of providerList) {
        const code = provider.name === "test" ? testCode() : String(crypto.randomInt(100000, 1000000));
        try {
          const sent = await provider.send({ phone, channel: via, code, locale, challengeId: challenge.id });
          await db.update(authOtpChallenges).set({
            channel: via,
            provider: provider.name,
            codeHash: provider.ownsCode ? null : codeHash(challenge.id, code),
            providerRef: sent.providerRef ?? null,
          }).where(eq(authOtpChallenges.id, challenge.id));
          lastError = null;
          usedChannel = via;
          return true;
        } catch (error) {
          lastError = error;
          console.warn("[otp.start] provider failed", { provider: provider.name, code: error instanceof OtpProviderError ? error.code : "UNKNOWN" });
        }
      }
      return false;
    };
    let delivered = await attempt(candidates, channel);
    // Zalo could not deliver (no Zalo account, no balance, token problem, Zalo down): the same
    // challenge is sent by SMS instead, so the person still gets a code without another tap.
    // Test mode never does this, and a Zalo error is kept if no SMS provider can take over.
    if (!delivered && channel === "zalo" && !testMode && zaloSmsFallbackEnabled()) {
      const zaloError = lastError;
      const smsProviders = realProvidersFor(phone, "sms");
      if (smsProviders.length) {
        delivered = await attempt(smsProviders, "sms");
        if (delivered) {
          console.warn("[otp.start] Zalo failed, code sent by SMS", { zaloError: zaloError instanceof OtpProviderError ? zaloError.code : "UNKNOWN" });
        } else {
          lastError = zaloError;
        }
      }
    }
    if (lastError) {
      // Nothing was delivered: drop the reservation so it does not count against the user
      // (and so the SMS the Zalo error points to can be asked for at once).
      await db.delete(authOtpChallenges).where(eq(authOtpChallenges.id, challenge.id));
      if (channel === "zalo") {
        throw new OtpIdentityError("ZALO_OTP_FAILED", 502, "The code could not be sent by Zalo. Use SMS instead.", {
          suggestChannel: "sms",
          providerCode: lastError instanceof OtpProviderError ? lastError.code : "UNKNOWN",
        });
      }
      if (lastError instanceof OtpProviderError) throw new OtpIdentityError(lastError.code, lastError.status, lastError.message);
      throw lastError;
    }

    return {
      // "sms" when a Zalo request fell back to SMS: the client must verify with this channel.
      channel: usedChannel,
      ...(usedChannel !== channel ? { fellBackFrom: channel } : {}),
      phone,
      maskedPhone: maskPhone(phone),
      challengeId: challenge.id,
      codeLength: 6,
      expiresInSeconds: CODE_TTL_SECONDS,
      expiresAt: new Date(Date.now() + CODE_TTL_SECONDS * 1000).toISOString(),
      resendAfterSeconds: rules.resendSeconds,
      resendAllowed: true,
      // Zalo: after this many seconds the same number may ask for the code by SMS instead.
      ...(usedChannel === "zalo" ? { smsSwitchAfterSeconds: Math.min(rules.zaloToSmsSeconds, rules.resendSeconds) } : {}),
      testMode,
    };
  }

  async verify(session: PublicAuthSession | null, input: Record<string, unknown> | null | undefined) {
    const channel = normalizeChannel(input?.channel);
    const phone = normalizePhone(input?.phone);
    assertChannelFitsPhone(channel, phone);
    const challengeId = String(input?.challengeId || "").trim();
    const code = String(input?.code || "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(challengeId)) {
      throw new OtpIdentityError("OTP_CHALLENGE_INVALID", 422, "OTP challenge is invalid.");
    }
    if (!/^\d{4,8}$/.test(code)) {
      throw new OtpIdentityError("OTP_CODE_INVALID", 422, "OTP code must contain 4 to 8 digits.");
    }
    const db = getDb();

    // Count the attempt before checking the code, in one statement, so parallel guesses
    // cannot exceed the attempt limit.
    const [row] = await db.update(authOtpChallenges)
      .set({ attempts: sql`${authOtpChallenges.attempts} + 1` })
      .where(and(
        eq(authOtpChallenges.id, challengeId),
        eq(authOtpChallenges.phone, phone),
        eq(authOtpChallenges.channel, channel),
        isNull(authOtpChallenges.consumedAt),
        gt(authOtpChallenges.expiresAt, new Date()),
        sql`${authOtpChallenges.attempts} < ${authOtpChallenges.maxAttempts}`,
      ))
      .returning();
    if (!row) {
      const [spent] = await db.select({ attempts: authOtpChallenges.attempts, maxAttempts: authOtpChallenges.maxAttempts })
        .from(authOtpChallenges).where(and(eq(authOtpChallenges.id, challengeId), eq(authOtpChallenges.phone, phone))).limit(1);
      if (spent && spent.attempts >= spent.maxAttempts) {
        throw new OtpIdentityError("OTP_ATTEMPTS_EXCEEDED", 429, "Too many wrong codes. Request a new code.");
      }
      throw invalid();
    }
    // The code was requested by this device's session (or with none): it can only be used there.
    if ((row.requestedByUserId ?? null) !== sessionUserId(session)) throw invalid();

    let matches = false;
    if (row.codeHash) {
      const expected = Buffer.from(row.codeHash);
      const actual = Buffer.from(codeHash(row.id, code));
      matches = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
    } else {
      const provider = providerByName(row.provider);
      try {
        matches = Boolean(provider?.verify && await provider.verify({ phone, channel, code, providerRef: row.providerRef }));
      } catch (error) {
        if (error instanceof OtpProviderError && error.code === "OTP_PROVIDER_UNAVAILABLE") {
          throw new OtpIdentityError(error.code, error.status, error.message);
        }
        matches = false;
      }
    }

    if (!matches) {
      const remaining = Math.max(0, row.maxAttempts - row.attempts);
      if (!remaining) await db.update(authOtpChallenges).set({ consumedAt: new Date() }).where(eq(authOtpChallenges.id, row.id));
      throw new OtpIdentityError("OTP_INVALID_OR_EXPIRED", 401, "OTP is invalid or expired.", { remainingAttempts: remaining });
    }

    const [consumed] = await db.update(authOtpChallenges).set({ consumedAt: new Date() })
      .where(and(eq(authOtpChallenges.id, row.id), isNull(authOtpChallenges.consumedAt)))
      .returning({ id: authOtpChallenges.id });
    if (!consumed) throw invalid();

    try {
      const issued = await accountLinkingService.signIn({
        session,
        identity: { kind: "phone", phone },
        role: input?.role,
        locale: input?.locale,
        deviceId: input?.deviceId,
        deviceName: input?.deviceName,
      });
      return { ...issued, channel };
    } catch (error) {
      if (error instanceof AccountLinkError) throw new OtpIdentityError(error.code, error.status, error.message);
      throw error;
    }
  }
}

export const otpIdentityService = new OtpIdentityService();
