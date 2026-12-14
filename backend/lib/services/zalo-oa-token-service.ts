import crypto from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { zaloOaTokens } from "@/db/schema";

/**
 * Access token management for the Zalo Official Account that sends ZNS (OTP by Zalo).
 *
 * How Zalo's tokens behave (https://developers.zalo.me, "Xác thực và ủy quyền cho Ứng dụng"):
 *   - the access token lives 25 hours;
 *   - every access token comes with a refresh token, valid 3 months and usable ONCE: using it
 *     returns a new access token AND a new refresh token, and the old access token stops working.
 *
 * So the current pair is kept in Postgres (table zalo_oa_tokens), where every serverless
 * instance reads it, and a refresh is serialised with an advisory lock so two instances can
 * never spend the same refresh token. ZALO_OA_REFRESH_TOKEN only seeds the table: the stored
 * pair wins until the environment value changes (the OA was authorised again).
 *
 * Tokens and the app secret are never logged or returned in errors.
 */

const REFRESH_URL = "https://oauth.zaloapp.com/v4/oa/access_token";
/** Refresh this long before the access token expires, so a send never races the expiry. */
const REFRESH_MARGIN_MS = 10 * 60 * 1000;
/** Zalo's refresh token lives 3 months; the exact end is not returned, so assume 90 days. */
const REFRESH_TOKEN_LIFETIME_MS = 90 * 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10000;

export type ZaloOaConfig = {
  appId: string;
  appSecret: string;
  oaId: string;
  /** Refresh token from the OA authorisation; only used to start (or restart) the stored pair. */
  seedRefreshToken: string;
  /** Optional: encrypts the tokens stored in the database. */
  encryptionKey?: string;
};

export type StoredZaloTokens = {
  accessToken: string;
  accessExpiresAt: Date;
  refreshToken: string;
  refreshExpiresAt: Date | null;
  /** SHA-256 of the seed refresh token this pair descends from. */
  seedHash: string;
};

export interface ZaloTokenStore {
  read(oaId: string): Promise<StoredZaloTokens | null>;
  write(oaId: string, tokens: StoredZaloTokens): Promise<void>;
  /** Runs fn while holding a lock shared by all server instances for this OA. */
  withLock<T>(oaId: string, fn: () => Promise<T>): Promise<T>;
}

export class ZaloOaTokenError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
  }
}

export const seedHashOf = (seedRefreshToken: string) => crypto.createHash("sha256").update(seedRefreshToken).digest("hex");

// ---------------------------------------------------------------------------
// Encryption at rest (optional, AES-256-GCM)
// ---------------------------------------------------------------------------
const ENCRYPTED_PREFIX = "enc:v1:";

function keyFrom(secret: string) {
  return crypto.createHash("sha256").update(secret).digest();
}

export function sealToken(value: string, secret?: string) {
  if (!secret) return value;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", keyFrom(secret), iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `${ENCRYPTED_PREFIX}${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${data.toString("base64")}`;
}

export function openToken(value: string, secret?: string) {
  if (!value.startsWith(ENCRYPTED_PREFIX)) return value;
  if (!secret) throw new ZaloOaTokenError("ZALO_OA_TOKEN_KEY_MISSING", "Stored Zalo tokens are encrypted but ZALO_OA_TOKEN_ENCRYPTION_KEY is not set.");
  const [iv, tag, data] = value.slice(ENCRYPTED_PREFIX.length).split(":");
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", keyFrom(secret), Buffer.from(iv ?? "", "base64"));
    decipher.setAuthTag(Buffer.from(tag ?? "", "base64"));
    return Buffer.concat([decipher.update(Buffer.from(data ?? "", "base64")), decipher.final()]).toString("utf8");
  } catch {
    throw new ZaloOaTokenError("ZALO_OA_TOKEN_KEY_MISMATCH", "Stored Zalo tokens could not be decrypted with ZALO_OA_TOKEN_ENCRYPTION_KEY.");
  }
}

// ---------------------------------------------------------------------------
// Postgres store
// ---------------------------------------------------------------------------
export function createPostgresTokenStore(encryptionKey?: string): ZaloTokenStore {
  return {
    async read(oaId) {
      const [row] = await getDb().select().from(zaloOaTokens).where(eq(zaloOaTokens.oaId, oaId)).limit(1);
      if (!row) return null;
      return {
        accessToken: openToken(row.accessToken, encryptionKey),
        accessExpiresAt: row.accessExpiresAt,
        refreshToken: openToken(row.refreshToken, encryptionKey),
        refreshExpiresAt: row.refreshExpiresAt,
        seedHash: row.seedHash,
      };
    },
    async write(oaId, tokens) {
      const values = {
        accessToken: sealToken(tokens.accessToken, encryptionKey),
        accessExpiresAt: tokens.accessExpiresAt,
        refreshToken: sealToken(tokens.refreshToken, encryptionKey),
        refreshExpiresAt: tokens.refreshExpiresAt,
        seedHash: tokens.seedHash,
        updatedAt: new Date(),
      };
      await getDb().insert(zaloOaTokens).values({ oaId, ...values }).onConflictDoUpdate({ target: zaloOaTokens.oaId, set: values });
    },
    async withLock(oaId, fn) {
      // The lock is held by an open transaction; reads and writes inside fn use the normal
      // pool, which the advisory lock does not block.
      return getDb().transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`zalo-oa-token:${oaId}`}))`);
        return fn();
      });
    },
  };
}

// ---------------------------------------------------------------------------
// Manager
// ---------------------------------------------------------------------------
type Deps = {
  config: ZaloOaConfig;
  store: ZaloTokenStore;
  fetchImpl?: typeof fetch;
  now?: () => number;
};

export type ZaloTokenManager = {
  /**
   * A valid access token. Pass the token a Zalo call just rejected (error -124) as `rejected`
   * to get a fresh one; if another instance already replaced it, that newer token is returned
   * without spending another refresh token.
   */
  getAccessToken(options?: { rejected?: string }): Promise<string>;
};

export function createZaloTokenManager({ config, store, fetchImpl, now = Date.now }: Deps): ZaloTokenManager {
  const seedHash = seedHashOf(config.seedRefreshToken);
  const usable = (tokens: StoredZaloTokens | null): tokens is StoredZaloTokens =>
    Boolean(tokens && tokens.seedHash === seedHash && tokens.accessExpiresAt.getTime() - now() > REFRESH_MARGIN_MS);

  async function refresh(refreshToken: string): Promise<StoredZaloTokens> {
    let response: Response;
    try {
      response = await (fetchImpl ?? fetch)(REFRESH_URL, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", secret_key: config.appSecret },
        body: new URLSearchParams({ refresh_token: refreshToken, app_id: config.appId, grant_type: "refresh_token" }),
        cache: "no-store",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new ZaloOaTokenError("ZALO_OA_TOKEN_UNAVAILABLE", "Zalo token service is unreachable.");
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Zalo answers are untyped JSON; fields are checked below
    const payload = (await response.json().catch(() => null)) as any;
    const accessToken = typeof payload?.access_token === "string" ? payload.access_token : "";
    const nextRefresh = typeof payload?.refresh_token === "string" ? payload.refresh_token : "";
    if (!response.ok || !accessToken || !nextRefresh) {
      // error / error_name / error_reason only: never the request, which holds the secrets.
      const reason = String(payload?.error_name || payload?.error || response.status).slice(0, 60);
      console.error("[zalo.oa-token] refresh rejected", { status: response.status, reason });
      throw new ZaloOaTokenError("ZALO_OA_TOKEN_REFRESH_FAILED", `Zalo refused to refresh the OA access token (${reason}).`);
    }
    const expiresInSeconds = Number(payload?.expires_in);
    const lifetimeMs = (Number.isFinite(expiresInSeconds) && expiresInSeconds > 0 ? expiresInSeconds : 25 * 3600) * 1000;
    return {
      accessToken,
      accessExpiresAt: new Date(now() + lifetimeMs),
      refreshToken: nextRefresh,
      refreshExpiresAt: new Date(now() + REFRESH_TOKEN_LIFETIME_MS),
      seedHash,
    };
  }

  return {
    async getAccessToken({ rejected } = {}) {
      const current = await store.read(config.oaId);
      if (usable(current) && current.accessToken !== rejected) return current.accessToken;

      return store.withLock(config.oaId, async () => {
        // Another instance may have refreshed while this one waited for the lock.
        const latest = await store.read(config.oaId);
        if (usable(latest) && latest.accessToken !== rejected) return latest.accessToken;

        const fromStore = latest && latest.seedHash === seedHash;
        const refreshToken = fromStore ? latest.refreshToken : config.seedRefreshToken;
        try {
          const next = await refresh(refreshToken);
          await store.write(config.oaId, next);
          return next.accessToken;
        } catch (error) {
          // A refresh that fails (Zalo down, network) must not stop sends while the current
          // access token still works, unless Zalo has just rejected exactly that token.
          if (fromStore && latest.accessExpiresAt.getTime() > now() && latest.accessToken !== rejected) return latest.accessToken;
          throw error;
        }
      });
    },
  };
}
