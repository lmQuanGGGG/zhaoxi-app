import { optionalSession } from "@/lib/auth-optional-session";
import { failure, success } from "@/lib/core/api-response";
import { AccountLinkError, accountLinkingService } from "@/lib/services/account-linking-service";
import { GoogleIdTokenError, verifyGoogleIdToken } from "@/lib/services/google-id-token";

export const dynamic = "force-dynamic";

/**
 * Sign in or sign up with Google. The body carries the ID token Google gave the web button
 * or the native iOS/Android SDK; the backend checks it with Google's public keys and the
 * configured client IDs.
 */
export async function POST(request: Request) {
  try {
    const { session, expired } = await optionalSession(request);
    if (expired) return failure("Session expired.", 401, undefined, "AUTH_EXPIRED");
    const body = await request.json().catch(() => ({}));
    const claims = await verifyGoogleIdToken(body?.idToken ?? body?.credential);
    return success(await accountLinkingService.signIn({
      session,
      identity: { kind: "google", claims },
      role: body?.role,
      locale: body?.locale,
      deviceId: body?.deviceId,
      deviceName: body?.deviceName,
    }));
  } catch (error) {
    if (error instanceof GoogleIdTokenError) {
      const status = error.code === "GOOGLE_NOT_CONFIGURED" || error.code === "GOOGLE_KEYS_UNAVAILABLE" ? 503 : 401;
      console.warn("[auth.google] rejected", { code: error.code });
      return failure(error.message, status, undefined, error.code);
    }
    if (error instanceof AccountLinkError) return failure(error.message, error.status, undefined, error.code);
    console.error(error);
    return failure("Unable to sign in with Google.", 500, undefined, "GOOGLE_SIGN_IN_FAILED");
  }
}
