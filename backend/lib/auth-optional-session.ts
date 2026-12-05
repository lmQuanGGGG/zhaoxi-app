import { bearer } from "@/lib/auth-request";
import { sessionService, type PublicAuthSession } from "@/lib/services/session-service";

/**
 * Sign-in routes work without a session, but a session that is present must be valid:
 * an expired access token answers 401 so the app refreshes it and retries, instead of
 * silently signing in without the guest whose orders should be kept.
 */
export async function optionalSession(request: Request): Promise<{ session: PublicAuthSession | null; expired: boolean }> {
  const token = bearer(request);
  if (!token) return { session: null, expired: false };
  const session = await sessionService.authenticate(token);
  return { session, expired: !session };
}
