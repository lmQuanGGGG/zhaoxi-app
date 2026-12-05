import { NextResponse } from "next/server";
import { OTP_ADAPTER_CONTRACT, otpIdentityService } from "@/lib/services/otp-identity-service";
import { googleClientIds } from "@/lib/services/google-id-token";

export const dynamic = "force-dynamic";

export async function GET() {
  const otp = otpIdentityService.capabilities();
  const wechatConfigured = Boolean(process.env.WECHAT_OPEN_APP_ID && process.env.WECHAT_OPEN_APP_SECRET && (process.env.WECHAT_AUTH_CALLBACK_ORIGIN || process.env.ZHAOXI_BACKEND_PUBLIC_URL));
  // OAuth client IDs are public (they are in every web page and app build); no secret here.
  const webClientId = process.env.GOOGLE_OAUTH_WEB_CLIENT_ID?.trim() || "";
  return NextResponse.json({
    ok: true,
    data: {
      guestFirst: true,
      methods: {
        smsOtp: { available: otp.sms, testMode: otp.testMode },
        whatsappOtp: { available: otp.whatsapp },
        wechatOAuth: { available: wechatConfigured },
        google: { available: Boolean(webClientId) || googleClientIds().length > 0, webClientId: webClientId || undefined },
      },
      otpAdapterContract: OTP_ADAPTER_CONTRACT,
      passwordCollection: { wechat: false, whatsapp: false },
    },
  }, { headers: { "cache-control": "no-store" } });
}
