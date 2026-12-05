import crypto from "node:crypto";

/**
 * Verifies a Google ID token (a JWT signed by Google) on the server. The web
 * button (Google Identity Services) and the native iOS/Android SDKs all return
 * one; only its signature, issuer, audience and expiry are trusted, never
 * claims the client sends beside it.
 */

export const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const GOOGLE_ISSUERS = new Set(["accounts.google.com", "https://accounts.google.com"]);
const CLOCK_SKEW_SECONDS = 60;

export type GoogleIdentityClaims = {
  sub: string;
  email?: string;
  emailVerified: boolean;
  name?: string;
  picture?: string;
  locale?: string;
  aud: string;
  azp?: string;
};

export class GoogleIdTokenError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
  }
}

type Jwk = { kid: string; kty: string; n: string; e: string; alg?: string; use?: string };
let jwksCache: { keys: Jwk[]; expiresAt: number } | null = null;

// OAuth client IDs are public (they ship inside the app and the web page), so the ZhaoXi project's
// own IDs (Google Cloud `zhaoxi-516310`) are the defaults; env vars only override them.
const DEFAULT_WEB_CLIENT_ID = "855379016351-gl1ur283ut5s90077fcorggn9p9u4sf2.apps.googleusercontent.com";
const DEFAULT_IOS_CLIENT_ID = "855379016351-9b6uu4v0k9n4soaf6tvvb0kl7qa2b558.apps.googleusercontent.com";
const DEFAULT_ANDROID_CLIENT_ID = "855379016351-f6bpjij4fs6m5d1dtql61t7evr8vbv92.apps.googleusercontent.com";

/** Client ID the web sign-in button uses (Google Identity Services on the customer and partner web). */
export function googleWebClientId() {
  return process.env.GOOGLE_OAUTH_WEB_CLIENT_ID?.trim() || DEFAULT_WEB_CLIENT_ID;
}

/** Web, iOS and Android OAuth client IDs this backend accepts as the token audience. */
export function googleClientIds() {
  const ids = [
    ...(process.env.GOOGLE_OAUTH_CLIENT_IDS || "").split(","),
    googleWebClientId(),
    process.env.GOOGLE_OAUTH_IOS_CLIENT_ID?.trim() || DEFAULT_IOS_CLIENT_ID,
    process.env.GOOGLE_OAUTH_ANDROID_CLIENT_ID?.trim() || DEFAULT_ANDROID_CLIENT_ID,
    ...(process.env.GOOGLE_OAUTH_EXTRA_CLIENT_IDS || "").split(","),
  ];
  return [...new Set(ids.map((id) => String(id || "").trim()).filter(Boolean))];
}

export function resetGoogleJwksCache() {
  jwksCache = null;
}

async function loadJwks(forceRefresh = false): Promise<Jwk[]> {
  if (!forceRefresh && jwksCache && jwksCache.expiresAt > Date.now()) return jwksCache.keys;
  let response: Response;
  try {
    response = await fetch(GOOGLE_JWKS_URL, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  } catch {
    throw new GoogleIdTokenError("GOOGLE_KEYS_UNAVAILABLE", "Google signing keys are unavailable.");
  }
  const body = (await response.json().catch(() => null)) as { keys?: Jwk[] } | null;
  if (!response.ok || !Array.isArray(body?.keys)) {
    throw new GoogleIdTokenError("GOOGLE_KEYS_UNAVAILABLE", "Google signing keys are unavailable.");
  }
  // Google rotates keys roughly daily and sends a max-age; keep at most 6 hours.
  const maxAge = Number(/max-age=(\d+)/.exec(response.headers.get("cache-control") || "")?.[1] || 3600);
  jwksCache = { keys: body.keys, expiresAt: Date.now() + Math.min(Math.max(maxAge, 60), 6 * 3600) * 1000 };
  return body.keys;
}

function decodeSegment(segment: string) {
  try {
    return JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as Record<string, unknown>;
  } catch {
    throw new GoogleIdTokenError("GOOGLE_TOKEN_INVALID", "Google ID token is malformed.");
  }
}

export async function verifyGoogleIdToken(
  idToken: unknown,
  options: { audiences?: string[]; nowSeconds?: number } = {},
): Promise<GoogleIdentityClaims> {
  const audiences = options.audiences ?? googleClientIds();
  if (!audiences.length) {
    throw new GoogleIdTokenError("GOOGLE_NOT_CONFIGURED", "Google sign-in is not configured.");
  }
  const token = String(idToken || "").trim();
  const parts = token.split(".");
  if (token.length > 4096 || parts.length !== 3 || parts.some((part) => !part)) {
    throw new GoogleIdTokenError("GOOGLE_TOKEN_INVALID", "Google ID token is malformed.");
  }
  const [headerPart, payloadPart, signaturePart] = parts as [string, string, string];
  const header = decodeSegment(headerPart);
  const payload = decodeSegment(payloadPart);
  if (header.alg !== "RS256" || typeof header.kid !== "string") {
    throw new GoogleIdTokenError("GOOGLE_TOKEN_INVALID", "Google ID token uses an unexpected algorithm.");
  }

  let jwk = (await loadJwks()).find((key) => key.kid === header.kid);
  // A new signing key appears before our cache expires: fetch once more.
  if (!jwk) jwk = (await loadJwks(true)).find((key) => key.kid === header.kid);
  if (!jwk) throw new GoogleIdTokenError("GOOGLE_TOKEN_INVALID", "Google ID token was signed by an unknown key.");

  const publicKey = crypto.createPublicKey({ key: { kty: jwk.kty, n: jwk.n, e: jwk.e }, format: "jwk" });
  const signedOk = crypto.verify(
    "RSA-SHA256",
    Buffer.from(`${headerPart}.${payloadPart}`),
    publicKey,
    Buffer.from(signaturePart, "base64url"),
  );
  if (!signedOk) throw new GoogleIdTokenError("GOOGLE_TOKEN_INVALID", "Google ID token signature is invalid.");

  const now = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (!GOOGLE_ISSUERS.has(String(payload.iss))) {
    throw new GoogleIdTokenError("GOOGLE_TOKEN_INVALID", "Google ID token issuer is invalid.");
  }
  const tokenAudiences = Array.isArray(payload.aud) ? payload.aud.map(String) : [String(payload.aud || "")];
  const aud = tokenAudiences.find((value) => audiences.includes(value));
  if (!aud) throw new GoogleIdTokenError("GOOGLE_TOKEN_AUDIENCE", "Google ID token was issued for another app.");
  if (!Number.isFinite(payload.exp) || Number(payload.exp) + CLOCK_SKEW_SECONDS < now) {
    throw new GoogleIdTokenError("GOOGLE_TOKEN_EXPIRED", "Google ID token has expired.");
  }
  if (Number.isFinite(payload.iat) && Number(payload.iat) - CLOCK_SKEW_SECONDS > now) {
    throw new GoogleIdTokenError("GOOGLE_TOKEN_INVALID", "Google ID token is not valid yet.");
  }
  const sub = String(payload.sub || "");
  if (!/^[A-Za-z0-9_-]{1,255}$/.test(sub)) {
    throw new GoogleIdTokenError("GOOGLE_TOKEN_INVALID", "Google ID token has no subject.");
  }
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase().slice(0, 255) : undefined;
  return {
    sub,
    email: email || undefined,
    emailVerified: Boolean(email) && (payload.email_verified === true || payload.email_verified === "true"),
    name: typeof payload.name === "string" ? payload.name.trim().slice(0, 120) || undefined : undefined,
    picture: typeof payload.picture === "string" && /^https:\/\//.test(payload.picture) ? payload.picture : undefined,
    locale: typeof payload.locale === "string" ? payload.locale : undefined,
    aud,
    azp: typeof payload.azp === "string" ? payload.azp : undefined,
  };
}
