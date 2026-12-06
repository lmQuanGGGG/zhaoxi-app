import { NextResponse } from "next/server";
import { OTP_ADAPTER_CONTRACT, otpIdentityService } from "@/lib/services/otp-identity-service";
import { googleWebClientId } from "@/lib/services/google-id-token";

export const dynamic = "force-dynamic";

export async function GET() {
  const otp = otpIdentityService.capabilities();
  const wechatConfigured = Boolean(process.env.WECHAT_OPEN_APP_ID && process.env.WECHAT_OPEN_APP_SECRET && (process.env.WECHAT_AUTH_CALLBACK_ORIGIN || process.env.ZHAOXI_BACKEND_PUBLIC_URL));
  // OAuth client IDs are public (they are in every web page and app build); no secret here.
  const webClientId = googleWebClientId();
  return NextResponse.json({
    ok: true,
    data: {
      guestFirst: true,
      methods: {
        smsOtp: { available: otp.sms, testMode: otp.testMode },
        // Zalo (ZNS) codes: offered for +84 numbers only, next to SMS.
        zaloOtp: { available: otp.zalo, testMode: otp.zaloTestMode, countryCodes: ["84"] },
        whatsappOtp: { available: otp.whatsapp },
        wechatOAuth: { available: wechatConfigured },
        google: { available: true, webClientId },
      },
      otpAdapterContract: OTP_ADAPTER_CONTRACT,
      passwordCollection: { wechat: false, whatsapp: false },
    },
  }, { headers: { "cache-control": "no-store" } });
}
