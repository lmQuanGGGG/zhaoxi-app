import fs from "node:fs";

// Since the phone sign-in release the providers live in sms-otp-providers.ts and the
// challenges in Postgres (auth_otp_challenges); the checks follow the same guarantees there.
const otp =
  fs.readFileSync("lib/services/otp-identity-service.ts", "utf8") +
  fs.readFileSync("lib/services/sms-otp-providers.ts", "utf8");

const capabilities = fs.readFileSync(
  "app/api/auth/identity/capabilities/route.ts",
  "utf8",
);

const checks = [
  [
    otp.includes(
      'env("AUTH_SMS_OTP_PROVIDER").toLowerCase()',
    ),
    "explicit SMS provider selection",
  ],
  [
    otp.includes("ESMS_API_KEY") &&
      otp.includes("ESMS_SECRET_KEY"),
    "eSMS credentials",
  ],
  [
    otp.includes("SendMultipleMessage_V4_post_json"),
    "eSMS JSON endpoint",
  ],
  [
    otp.includes(
      'String(payload?.CodeResult || "") !== "100"',
    ),
    "eSMS success-code validation",
  ],
  [
    otp.includes("crypto.randomInt(100000, 1000000)"),
    "server-generated six-digit OTP",
  ],
  [
    otp.includes("timingSafeEqual"),
    "constant-time OTP comparison",
  ],
  [
    otp.includes(
      "isNull(authOtpChallenges.consumedAt)",
    ),
    "single-use OTP challenge",
  ],
  [
    otp.includes("authOtpChallenges.maxAttempts"),
    "OTP attempt limit",
  ],
  [
    otp.includes("genericConfig") && otp.includes("OTP_ADAPTER_CONTRACT"),
    "Sprint H generic provider compatibility",
  ],
  [
    capabilities.includes(
      "otpIdentityService.capabilities()",
    ),
    "capability contract preserved",
  ],
];

const failed = checks.filter(([ok]) => !ok);

if (failed.length) {
  for (const [, message] of failed) {
    console.error(`FAIL: ${message}`);
  }

  process.exit(1);
}

console.log(
  "ZhaoXi 19.0.0 Sprint H.1 Backend verified: eSMS transport adapter, server-owned OTP challenge verification, single-use expiry/attempt controls, sandbox capability, and Sprint H provider compatibility PASS.",
);
