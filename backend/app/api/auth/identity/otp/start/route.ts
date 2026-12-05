import { optionalSession } from "@/lib/auth-optional-session";
import { failure, success } from "@/lib/core/api-response";
import { clientIp } from "@/lib/request-ip";
import { OtpIdentityError, otpIdentityService } from "@/lib/services/otp-identity-service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { session, expired } = await optionalSession(request);
    if (expired) return failure("Session expired.", 401, undefined, "AUTH_EXPIRED");
    const body = await request.json().catch(() => ({}));
    return success(await otpIdentityService.start(session, body, { clientIp: clientIp(request) }));
  } catch (error) {
    if (error instanceof OtpIdentityError) {
      console.warn("[otp.start] rejected", { code: error.code, status: error.status });
      const response = failure(error.message, error.status, error.details, error.code);
      const retryAfter = Number(error.details?.retryAfterSeconds);
      if (Number.isFinite(retryAfter)) response.headers.set("retry-after", String(retryAfter));
      return response;
    }
    console.error(error);
    return failure("Unable to start OTP verification.", 500, undefined, "OTP_START_FAILED");
  }
}
