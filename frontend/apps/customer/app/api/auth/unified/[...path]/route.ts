import { NextRequest, NextResponse } from "next/server";
export const dynamic = "force-dynamic";

const backend=()=>((process.env.ZHAOXI_BACKEND_URL||process.env.NEXT_PUBLIC_ZHAOXI_API_URL||"").match(/zhaoxi-backend\.vercel\.app|zhaoxi-app-puce\.vercel\.app/)?"https://api.zhaoxi.trieuhymedia.net":(process.env.ZHAOXI_BACKEND_URL||process.env.NEXT_PUBLIC_ZHAOXI_API_URL||"https://api.zhaoxi.trieuhymedia.net")).replace(/\/+$/,"");

const ACCESS_COOKIE = "zx_access_v2";
const REFRESH_COOKIE = "zx_refresh_v2";
const TRUSTED_COOKIE = "zx_trusted_device_v1";
// Readable companion of the httpOnly access cookie with the same lifetime. The client
// uses it to render immediately when the access token is still valid instead of
// blocking the whole app on a session round trip.
const ACCESS_HINT_COOKIE = "zx_access_hint";
const ACCESS_MAX_AGE = 15 * 60;

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

async function jsonBody(request: NextRequest) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

async function responsePayload(response: Response) {
  try {
    const text = await response.text();
    return JSON.parse(text);
  } catch {
    return {
      ok: false,
      error: {
        code: "AUTH_BACKEND_INVALID_RESPONSE",
        message: "Authentication service returned an invalid response.",
      },
    };
  }
}

async function upstream(path: string, method: string, body?: unknown, access?: string, extra?: Record<string, string>) {
  const primaryUrl = backend();
  try {
    return await fetch(`${primaryUrl}/api/auth/${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...(access ? { authorization: `Bearer ${access}` } : {}),
        ...(extra || {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    if (primaryUrl !== "https://api.zhaoxi.trieuhymedia.net") {
      try {
        return await fetch(`https://api.zhaoxi.trieuhymedia.net/api/auth/${path}`, {
          method,
          headers: {
            ...(body !== undefined ? { "content-type": "application/json" } : {}),
            ...(access ? { authorization: `Bearer ${access}` } : {}),
        ...(extra || {}),
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
          cache: "no-store",
          signal: AbortSignal.timeout(15000),
        });
      } catch {}
    }
    throw err;
  }
}

/**
 * The backend limits OTP sends per client IP. Requests reach it from this server, so pass
 * the browser's IP along; the backend only believes it with the shared secret.
 */
function clientHeaders(request: NextRequest): Record<string, string> {
  const secret = (process.env.AUTH_PROXY_SHARED_SECRET || "").trim();
  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0]?.trim() || request.headers.get("x-real-ip") || "";
  return secret && ip ? { "x-zhaoxi-proxy-secret": secret, "x-zhaoxi-client-ip": ip.slice(0, 64) } : {};
}

function clearAuthCookies(response: NextResponse) {
  response.cookies.set(ACCESS_COOKIE, "", cookieOptions(0));
  response.cookies.set(REFRESH_COOKIE, "", cookieOptions(0));
  response.cookies.set(ACCESS_HINT_COOKIE, "", { ...cookieOptions(0), httpOnly: false });
}

function setAuthCookies(response: NextResponse, data: any) {
  if (data?.accessToken) {
    response.cookies.set(ACCESS_COOKIE, String(data.accessToken), cookieOptions(ACCESS_MAX_AGE));
    response.cookies.set(ACCESS_HINT_COOKIE, "1", { ...cookieOptions(ACCESS_MAX_AGE - 60), httpOnly: false });
  }
  if (data?.refreshToken) {
    const expires = Date.parse(String(data?.session?.refreshExpiresAt || ""));
    const maxAge = Number.isFinite(expires)
      ? Math.max(60, Math.floor((expires - Date.now()) / 1000))
      : 24 * 60 * 60;
    response.cookies.set(REFRESH_COOKIE, String(data.refreshToken), cookieOptions(maxAge));
  }
}

async function refreshWithCookie(request: NextRequest) {
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) return null;
  try {
    const r = await upstream("session/refresh", "POST", { refreshToken });
    const payload = await responsePayload(r);
    if (!r.ok || !payload?.ok) return null;
    return payload.data;
  } catch {
    return null;
  }
}

async function handle(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  let path = "";
  try {
    const raw = await (context?.params ?? {});
    const parts = (raw as any)?.path;
    if (Array.isArray(parts) && parts.length) {
      path = parts.join("/");
    }
  } catch {}
  if (!path) {
    path = request.nextUrl.pathname
      .replace(/^\/api\/auth\/unified\/?/, "")
      .split("?")[0]
      .replace(/^\/+|\/+$/g, "");
  }
  if (
    !(
      path.startsWith("session/") ||
      path.startsWith("qr/") ||
      path.startsWith("identity/") ||
      path === "guest/bootstrap" ||
      path === "admin/card"
    )
  ) {
    return NextResponse.json(
      { ok: false, error: { message: "Unsupported auth route", code: "AUTH_ROUTE_NOT_FOUND" } },
      { status: 404 }
    );
  }

  const method = request.method;
  let access = request.cookies.get(ACCESS_COOKIE)?.value || "";
  const sessionRead = method === "GET" && (path === "session/me" || path === "session/devices");
  // The access cookie expired but the refresh cookie is still present: refresh first
  // instead of sending a request that is certain to return 401 and then refreshing.
  const preRefreshAttempted = !access && sessionRead;
  const preRefreshed = preRefreshAttempted ? await refreshWithCookie(request) : null;
  if (preRefreshed?.accessToken) access = String(preRefreshed.accessToken);
  let body = method === "POST" ? await jsonBody(request) : undefined;
  if (path === "session/refresh" || path === "session/logout") {
    body = { ...((body as any) || {}), refreshToken: request.cookies.get(REFRESH_COOKIE)?.value || "" };
  }
  if (path === "guest/bootstrap") {
    body = { ...((body as any) || {}), trustedDeviceToken: request.cookies.get(TRUSTED_COOKIE)?.value || undefined };
  }

  let r: Response;
  let payload: any;
  try {
    r = await upstream(path, method, body, access, clientHeaders(request));
    payload = await responsePayload(r);
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "AUTH_BACKEND_UNAVAILABLE",
          message: err instanceof Error ? err.message : "Authentication backend unavailable.",
        },
      },
      { status: 503 }
    );
  }

  if (
    r.status === 401 &&
    !preRefreshAttempted &&
    (sessionRead || path.startsWith("identity/otp/") || path === "identity/google")
  ) {
    const refreshed = await refreshWithCookie(request);
    if (refreshed) {
      access = String(refreshed.accessToken || "");
      try {
        r = await upstream(path, method, method === "POST" ? body : undefined, access, clientHeaders(request));
        payload = await responsePayload(r);
      } catch (err) {
        return NextResponse.json(
          {
            ok: false,
            error: {
              code: "AUTH_BACKEND_UNAVAILABLE",
              message: err instanceof Error ? err.message : "Authentication backend unavailable.",
            },
          },
          { status: 503 }
        );
      }
      const status = payload?.ok ? r.status : r.status >= 400 ? r.status : 502;
      const response = NextResponse.json(payload, {
        status,
        headers: { "cache-control": "no-store" },
      });
      setAuthCookies(response, refreshed);
      if ((path === "identity/otp/verify" || path === "identity/google") && payload?.ok) {
        const verified = NextResponse.json(
          {
            ok: true,
            data: {
              ...payload.data.session,
              needsProfileCompletion: payload.data.needsProfileCompletion,
              needsBasicProfile: payload.data.needsBasicProfile,
              hasPin: payload.data.hasPin,
              isNewUser: payload.data.isNewUser,
              mergedGuest: payload.data.mergedGuest,
              linked: payload.data.linked,
            },
          },
          { status: r.status, headers: { "cache-control": "no-store" } }
        );
        setAuthCookies(verified, payload.data);
        if (payload.data?.trustedDeviceToken) {
          verified.cookies.set(
            TRUSTED_COOKIE,
            String(payload.data.trustedDeviceToken),
            cookieOptions(180 * 24 * 60 * 60)
          );
        }
        return verified;
      }
      return response;
    }
  }

  const status = payload?.ok ? r.status : r.status >= 400 ? r.status : 502;
  if (
    path === "session/exchange" ||
    path === "qr/exchange" ||
    path === "guest/bootstrap" ||
    path === "admin/card" ||
    path === "session/refresh" ||
    path === "identity/otp/verify" ||
    path === "identity/google" ||
    path === "identity/pin/login" ||
    path === "identity/account/login"
  ) {
    const response = NextResponse.json(
      payload?.ok
        ? {
            ok: true,
            data: {
              ...payload.data.session,
              needsProfileCompletion: payload.data.needsProfileCompletion,
              needsBasicProfile: payload.data.needsBasicProfile,
              hasPin: payload.data.hasPin,
              isNewUser: payload.data.isNewUser,
              mergedGuest: payload.data.mergedGuest,
              linked: payload.data.linked,
            },
          }
        : payload,
      { status, headers: { "cache-control": "no-store" } }
    );
    if (payload?.ok) setAuthCookies(response, payload.data);
    if (payload.data?.trustedDeviceToken) {
      response.cookies.set(
        TRUSTED_COOKIE,
        String(payload.data.trustedDeviceToken),
        cookieOptions(180 * 24 * 60 * 60)
      );
    }
    return response;
  }

  const response = NextResponse.json(payload, { status, headers: { "cache-control": "no-store" } });
  if (preRefreshed) setAuthCookies(response, preRefreshed);
  if (path === "session/logout" || path === "session/logout-all") {
    clearAuthCookies(response);
    // The trusted-device token outlives the guest it was made for: once that guest signs in it
    // resolves to the account, so keeping it would sign the next guest bootstrap straight back in.
    response.cookies.set(TRUSTED_COOKIE, "", cookieOptions(0));
  }
  return response;
}

export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return handle(request, context);
}
export async function POST(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return handle(request, context);
}
