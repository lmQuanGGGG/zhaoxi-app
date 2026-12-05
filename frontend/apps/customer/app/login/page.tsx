"use client";

import { Suspense, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { IdentityUpgradeSheet, useZhaoXiSession } from "@zhaoxi/auth";
import { useZhaoXiAppLocale } from "@zhaoxi/i18n";

const copy = {
  "zh-CN": { loading: "正在加载…" },
  "zh-TW": { loading: "正在載入…" },
  "vi-VN": { loading: "Đang tải…" },
  "en-US": { loading: "Loading…" },
  "ko-KR": { loading: "불러오는 중…" },
} as const;

/**
 * Sign in / sign up for the customer web: Google, phone number + SMS code, or the
 * existing username/password. Pages send guests here with ?redirect=<path>; after
 * signing in they go back there with the orders they placed as a guest.
 */
function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const session = useZhaoXiSession();
  const redirect = searchParams.get("redirect") || "/";
  // Same-site paths only: no "//host" or scheme.
  const targetUrl = /^\/(?![\/\\])/.test(redirect) ? redirect : "/";
  // Only someone already signed in when the page opens is sent straight on; a sign-in made here
  // finishes through onVerified, after the sheet asks a new account for its name.
  const firstSession = useRef<"unknown" | "guest" | "signed-in">("unknown");
  useEffect(() => {
    if (!session || firstSession.current !== "unknown") return;
    firstSession.current = session.authMethod !== "guest" ? "signed-in" : "guest";
    if (firstSession.current === "signed-in") router.replace(targetUrl);
  }, [session, router, targetUrl]);

  return (
    <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: "24px 16px", background: "linear-gradient(180deg,#ECFDF5 0%,#F6FAF7 45%,#F8FAFC 100%)" }}>
      <IdentityUpgradeSheet
        role="customer"
        inline
        onClose={() => router.replace(targetUrl)}
        onVerified={() => router.replace(targetUrl)}
      />
    </main>
  );
}

export default function LoginPage() {
  const { locale } = useZhaoXiAppLocale();
  return (
    <Suspense fallback={<div style={{ padding: 40, textAlign: "center", color: "#64748B" }}>{copy[locale].loading}</div>}>
      <LoginContent />
    </Suspense>
  );
}
