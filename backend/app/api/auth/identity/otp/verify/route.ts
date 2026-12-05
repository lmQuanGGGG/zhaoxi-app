import { optionalSession } from "@/lib/auth-optional-session";
import { failure, success } from "@/lib/core/api-response";
import { OtpIdentityError, otpIdentityService } from "@/lib/services/otp-identity-service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { session, expired } = await optionalSession(request);
    if (expired) return failure("Session expired.", 401, undefined, "AUTH_EXPIRED");
    const body = await request.json().catch(() => ({}));
    return success(await otpIdentityService.verify(session, body));
  } catch (error) {
    if (error instanceof OtpIdentityError) return failure(error.message, error.status, error.details, error.code);
    console.error(error);
    return failure("Unable to verify OTP.", 500, undefined, "OTP_VERIFY_FAILED");
  }
}
