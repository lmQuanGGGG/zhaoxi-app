import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { useEffect, useRef, useState } from "react";
import { AppState, KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown, LinearTransition } from "react-native-reanimated";
import { ApiError, loginWithPassword, loginWithPin, setPin, signInWithGoogle, startOtp, verifyOtp, type OtpChallenge, type OtpChannel } from "../src/api/client";
import { getAuthCapabilities } from "../src/api/endpoints";
import { WEB_URL } from "../src/config";
import { GoogleSignInCancelled, getGoogleIdToken, googleSignInAvailable } from "../src/google-sign-in";
import { useNow } from "../src/hooks";
import { useI18n } from "../src/i18n";
import { registerForPush } from "../src/notifications";
import { colors, font, radius, shadow, space } from "../src/theme";
import { Button, Chip, Field, GlassCard, IconButton, Ionicons, Screen, haptic } from "../src/ui";
import { toast } from "../src/ui/toast";

type Mode = "otp" | "pin" | "password";
const dialCodes = ["+84", "+86", "+852", "+1"] as const;

/** The 6-digit code in copied text ("123456", or a whole Zalo message), or "". */
export function codeFromText(text: string | null | undefined) {
  const match = String(text || "").match(/(?:^|\D)(\d{6})(?!\d)/);
  return match ? match[1]! : "";
}

export default function LoginScreen() {
  const { t, locale } = useI18n();
  const client = useQueryClient();
  const now = useNow(1000);
  const [mode, setMode] = useState<Mode>("otp");
  const [dial, setDial] = useState<(typeof dialCodes)[number]>("+84");
  const [phone, setPhone] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [register, setRegister] = useState(false);
  const [code, setCode] = useState("");
  const [pin, setPinValue] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [challenge, setChallenge] = useState<OtpChallenge | null>(null);
  // Zalo is cheaper and most Vietnamese numbers use it, so it is the default when offered.
  const [preferredChannel, setPreferredChannel] = useState<OtpChannel>("zalo");
  const [suggestSms, setSuggestSms] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [smsSwitchAt, setSmsSwitchAt] = useState(0);
  const [stage, setStage] = useState<"form" | "setupPin">("form");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [googleBusy, setGoogleBusy] = useState(false);
  const showGoogle = googleSignInAvailable();
  const capabilities = useQuery({ queryKey: ["auth-capabilities"], queryFn: getAuthCapabilities, staleTime: 5 * 60_000 });
  const zaloOffered = dial === "+84" && capabilities.data?.methods?.zaloOtp?.available === true;
  const channel: OtpChannel = zaloOffered ? preferredChannel : "sms";

  const fullPhone = `${dial}${phone.replace(/\D/g, "").replace(/^0/, "")}`;
  useEffect(() => setError(""), [mode]);

  const describe = (e: unknown) => {
    const codeValue = e instanceof ApiError ? e.code : "";
    if (codeValue === "PHONE_ALREADY_REGISTERED") return t.login.registered;
    if (codeValue === "OTP_ALREADY_SENT") return t.login.otpActive;
    if (codeValue === "OTP_RESEND_TOO_SOON") return t.login.resendSoon;
    if (codeValue === "OTP_RATE_LIMITED") return t.login.rateLimited;
    if (codeValue === "OTP_INVALID_OR_EXPIRED") return t.login.codeWrong;
    if (codeValue === "OTP_ATTEMPTS_EXCEEDED") return t.login.attempts;
    if (codeValue === "PHONE_INVALID") return t.login.phoneInvalid;
    if (codeValue === "PHONE_COUNTRY_NOT_SUPPORTED") return t.login.country;
    if (codeValue === "IDENTITY_IN_USE") return t.login.inUse;
    if (codeValue === "ACCOUNT_DISABLED") return t.login.disabled;
    if (codeValue === "ZALO_OTP_FAILED") return t.login.zaloFailed;
    if (codeValue === "ZALO_OTP_NOT_CONFIGURED") return t.login.zaloUnavailable;
    if (codeValue === "OTP_CHANNEL_NOT_SUPPORTED") return t.login.zaloCountry;
    if (/^(OTP_PROVIDER_|ESMS_|UNIMATRIX_|SUPABASE_OTP)/.test(codeValue)) return t.login.unavailable;
    if (codeValue.startsWith("GOOGLE_") || (e instanceof Error && e.message.startsWith("GOOGLE_"))) return t.login.googleFailed;
    return e instanceof Error && e.message && !/^HTTP_|^[A-Z_]+$/.test(e.message) ? e.message : t.login.invalid;
  };

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      haptic.warn();
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    haptic.success();
    await client.invalidateQueries();
    void registerForPush(locale, true);
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  const sendOtp = (via: OtpChannel = channel) => run(async () => {
    setSuggestSms(false);
    if (via === "sms" && zaloOffered) setPreferredChannel("sms");
    try {
      const result = await startOtp(fullPhone, locale, via);
      const sentBy: OtpChannel = result.channel === "zalo" ? "zalo" : "sms";
      setChallenge({ ...result, channel: sentBy });
      setResendAt(Date.now() + Number(result.resendAfterSeconds || 60) * 1000);
      setSmsSwitchAt(Date.now() + Number(result.smsSwitchAfterSeconds || 0) * 1000);
      setCode("");
      toast(`${sentBy === "zalo" ? t.login.sentZalo : t.login.sent} ${result.maskedPhone || fullPhone}`, "info");
    } catch (e) {
      // Zalo could not deliver (or is not offered): say so and offer SMS in one tap.
      if (via === "zalo" && e instanceof ApiError && e.details?.suggestChannel === "sms") setSuggestSms(true);
      throw e;
    }
  });
  const verify = (value = code) => run(async () => {
    if (!challenge || busy) return;
    const result = await verifyOtp(fullPhone, challenge.challengeId, value, locale, challenge.channel ?? "sms");
    // A first sign-in by phone offers a PIN for quick sign-in later; returning users go straight in.
    if (result.isNewUser) setStage("setupPin");
    else await finish();
  });
  const onCode = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    // The OS autofills the whole SMS code at once (iOS oneTimeCode / Android sms-otp): verify right away.
    if (digits.length === 6 && !busy) void verify(digits);
  };

  // iOS and Android only autofill codes from SMS, never from Zalo. The Zalo OTP message has a
  // "Sao chép mã" button, so when the user comes back from Zalo the copied code is read and
  // verified. Each clipboard value is used once, so a stale or wrong code is not retried.
  const triedClip = useRef("");
  const fillFromClipboard = async (manual = false) => {
    try {
      if (!manual && !(await Clipboard.hasStringAsync())) return;
      const found = codeFromText(await Clipboard.getStringAsync());
      if (!found) {
        if (manual) setError(t.login.noCodeCopied);
        return;
      }
      if (!manual && found === triedClip.current) return;
      triedClip.current = found;
      haptic.success();
      onCode(found);
    } catch {
      // Paste refused (iOS "Don't Allow"): the user can still type the code.
    }
  };
  const challengeId = challenge?.challengeId;
  const zaloChallenge = challenge?.channel === "zalo";
  useEffect(() => {
    if (!challengeId || !zaloChallenge) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void fillFromClipboard();
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-subscribe per challenge only
  }, [challengeId, zaloChallenge]);
  const openZalo = () => {
    Linking.openURL("zalo://").catch(() => Linking.openURL("https://zalo.me").catch(() => undefined));
  };
  const googleLogin = async () => {
    setGoogleBusy(true);
    setError("");
    try {
      const idToken = await getGoogleIdToken();
      await signInWithGoogle(idToken, locale);
      await finish();
    } catch (e) {
      if (!(e instanceof GoogleSignInCancelled)) {
        haptic.warn();
        setError(describe(e));
      }
    } finally {
      setGoogleBusy(false);
    }
  };
  const pinLogin = () => run(async () => {
    if (pin.length !== 6) throw new Error(t.login.invalid);
    await loginWithPin(phone.trim() ? { phone: fullPhone, pin } : { username: username.trim().toLowerCase(), pin });
    await finish();
  });
  const passwordLogin = () => run(async () => {
    const result = await loginWithPassword({ username, password, mode: register ? "register" : "login", locale });
    if (register || result.isNewUser) setStage("setupPin");
    else await finish();
  });
  const savePin = () => run(async () => {
    if (pin.length !== 6 || pin !== pinConfirm) throw new Error(t.security.mismatch);
    await setPin(pin);
    await finish();
  });

  const resendSeconds = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const smsSwitchSeconds = Math.max(0, Math.ceil((smsSwitchAt - now) / 1000));

  return (
    <Screen topbar={false} edges={["top", "bottom"]} style={{ backgroundColor: "rgba(15,23,42,0.55)" }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 16 }} keyboardShouldPersistTaps="handled">
          <View style={styles.sheet}>
          <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
            <IconButton icon="close" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
          </View>
          <Animated.View entering={FadeInDown.duration(200)} style={{ alignItems: "center", gap: 10 }}>
            <Image source={require("../assets/brand-logo.png")} style={styles.logo} contentFit="cover" />
            <Text style={[font.h1, { textAlign: "center" }]}>{stage === "setupPin" ? t.login.setupPin : t.login.title}</Text>
            <Text style={[font.small, { textAlign: "center" }]}>{stage === "setupPin" ? t.login.setupPinHint : t.login.subtitle}</Text>
          </Animated.View>

          {stage === "setupPin" ? (
            <Animated.View entering={FadeInDown.duration(200)}>
              <View style={{ gap: 12 }}>
                <Field label={t.security.newPin} value={pin} onChangeText={(v) => setPinValue(v.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" secureTextEntry maxLength={6} />
                <Field label={t.security.confirmPin} value={pinConfirm} onChangeText={(v) => setPinConfirm(v.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" secureTextEntry maxLength={6} />
                {error ? <Text style={styles.error}>{error}</Text> : null}
                <Button title={t.security.savePin} icon="lock-closed" loading={busy} onPress={savePin} />
                <Button title={t.login.skip} variant="ghost" onPress={() => void finish()} />
              </View>
            </Animated.View>
          ) : (
            <Animated.View entering={FadeInDown.delay(35).duration(200)} layout={LinearTransition.duration(180)}>
              <View style={{ gap: 14 }}>
                {showGoogle ? (
                  <>
                    <Button title={t.login.google} icon="logo-google" variant="secondary" loading={googleBusy} disabled={busy} onPress={() => void googleLogin()} />
                    <View style={styles.divider}>
                      <View style={styles.rule} />
                      <Text style={styles.dividerText}>{t.login.or}</Text>
                      <View style={styles.rule} />
                    </View>
                  </>
                ) : null}
                <View style={styles.segment}>
                  {(["otp", "pin", "password"] as const).map((key) => (
                    <Chip key={key} label={key === "otp" ? t.login.otp : key === "pin" ? t.login.pinTab : t.login.passwordTab} active={mode === key} onPress={() => setMode(key)} />
                  ))}
                </View>

                {mode !== "password" ? (
                  <View style={{ gap: 6 }}>
                    <Text style={styles.label}>{t.login.phone}</Text>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <Button small variant="secondary" title={dial} onPress={() => setDial(dialCodes[(dialCodes.indexOf(dial) + 1) % dialCodes.length]!)} style={{ minHeight: 48, minWidth: 72 }} />
                      <View style={{ flex: 1 }}><Field value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" placeholder="912 345 678" /></View>
                    </View>
                  </View>
                ) : null}

                {mode === "otp" ? (
                  <>
                    {challenge ? (
                      <Animated.View entering={FadeIn.duration(200)} style={{ gap: 10 }}>
                        {challenge.testMode ? <Text style={styles.testMode}>{t.login.testMode}</Text> : null}
                        <Field label={t.login.code} value={code} onChangeText={onCode} keyboardType="number-pad" autoComplete={Platform.OS === "android" ? "sms-otp" : "one-time-code"} textContentType="oneTimeCode" autoFocus maxLength={6} style={styles.code} />
                        {challenge.channel === "zalo" ? (
                          <>
                            <Text style={[font.small, { textAlign: "center" }]}>{t.login.zaloCopyHint}</Text>
                            <View style={{ flexDirection: "row", gap: 8 }}>
                              <Button small variant="secondary" icon="chatbubbles" title={t.login.openZalo} disabled={busy} onPress={openZalo} style={{ flex: 1 }} />
                              <Button small variant="secondary" icon="clipboard" title={t.login.pasteCode} disabled={busy} onPress={() => void fillFromClipboard(true)} style={{ flex: 1 }} />
                            </View>
                          </>
                        ) : null}
                        <Button title={t.login.verify} icon="shield-checkmark" loading={busy} disabled={code.length < 4} onPress={() => void verify()} />
                        <Button title={resendSeconds ? `${t.login.resendIn} ${resendSeconds}s` : t.login.resend} variant="ghost" disabled={resendSeconds > 0 || busy} onPress={() => sendOtp(challenge.channel ?? "sms")} />
                        {challenge.channel === "zalo" ? (
                          <Button title={smsSwitchSeconds ? `${t.login.noZalo} (${smsSwitchSeconds}s)` : t.login.noZalo} variant="ghost" disabled={smsSwitchSeconds > 0 || busy} onPress={() => sendOtp("sms")} />
                        ) : null}
                      </Animated.View>
                    ) : (
                      <>
                        {zaloOffered ? (
                          <View style={{ gap: 6 }}>
                            <Text style={styles.label}>{t.login.receiveBy}</Text>
                            <View style={styles.segment}>
                              {(["zalo", "sms"] as const).map((option) => (
                                <Chip key={option} label={option === "zalo" ? t.login.viaZalo : t.login.viaSms} active={channel === option} onPress={() => { setPreferredChannel(option); setSuggestSms(false); setError(""); }} />
                              ))}
                            </View>
                          </View>
                        ) : null}
                        <Button title={t.login.sendOtp} icon={channel === "zalo" ? "chatbubbles" : "chatbox-ellipses"} loading={busy} disabled={phone.replace(/\D/g, "").length < 8} onPress={() => sendOtp()} />
                        {suggestSms ? <Button title={t.login.useSms} icon="chatbox-ellipses" variant="secondary" disabled={busy} onPress={() => sendOtp("sms")} /> : null}
                      </>
                    )}
                  </>
                ) : null}

                {mode === "pin" ? (
                  <>
                    {!phone.trim() ? <Field label={t.login.username} value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} /> : null}
                    <Field label={t.login.pin} value={pin} onChangeText={(v) => setPinValue(v.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" secureTextEntry maxLength={6} style={styles.code} />
                    <Button title={t.login.login} icon="log-in" loading={busy} disabled={pin.length !== 6 || (!phone.trim() && !username.trim())} onPress={pinLogin} />
                  </>
                ) : null}

                {mode === "password" ? (
                  <>
                    <Field label={t.login.username} value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} autoComplete="username" />
                    <Field label={t.login.password} value={password} onChangeText={setPassword} secureTextEntry autoComplete={register ? "new-password" : "current-password"} />
                    <Button title={register ? t.login.register : t.login.login} icon={register ? "person-add" : "log-in"} loading={busy} disabled={username.trim().length < 3 || password.length < 6} onPress={passwordLogin} />
                    <Button title={register ? t.login.haveAccount : t.login.noAccount} variant="ghost" onPress={() => setRegister((v) => !v)} />
                  </>
                ) : null}

                {error ? <Animated.View entering={FadeIn.duration(200)} style={styles.errorBox}><Ionicons name="alert-circle" size={16} color={colors.danger} /><Text style={styles.error}>{error}</Text></Animated.View> : null}
              </View>
            </Animated.View>
          )}
          {stage === "form" ? <Button title={t.login.guest} variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} /> : null}
          {stage === "form" ? (
            <Text style={styles.legal}>
              {t.login.legal}{" "}
              <Text style={styles.link} onPress={() => void Linking.openURL(`${WEB_URL}/terms`)}>{t.login.terms}</Text>
              {` ${t.login.and} `}
              <Text style={styles.link} onPress={() => void Linking.openURL(`${WEB_URL}/privacy`)}>{t.login.privacy}</Text>.
            </Text>
          ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sheet: { width: "100%", maxWidth: 440, alignSelf: "center", padding: 24, paddingTop: 20, borderRadius: 28, backgroundColor: colors.white, gap: 16, shadowColor: "#0F172A", shadowOpacity: 0.25, shadowRadius: 32, shadowOffset: { width: 0, height: 24 } },
  logo: { width: 64, height: 64, borderRadius: 20 },
  segment: { flexDirection: "row", gap: 8 },
  divider: { flexDirection: "row", alignItems: "center", gap: 10 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.textSecondary, opacity: 0.35 },
  dividerText: { fontSize: 12, fontWeight: "700", color: colors.textSecondary },
  testMode: { fontSize: 12, fontWeight: "700", color: colors.brandStrong, textAlign: "center" },
  legal: { fontSize: 12, lineHeight: 17, color: colors.textSecondary, textAlign: "center" },
  link: { color: colors.brandStrong, fontWeight: "700" },
  label: { fontSize: 13, fontWeight: "700", color: colors.textSecondary },
  code: { fontSize: 24, letterSpacing: 8, textAlign: "center", fontWeight: "800" },
  errorBox: { flexDirection: "row", alignItems: "center", gap: 6, padding: 10, borderRadius: radius.sm, backgroundColor: colors.dangerSoft },
  error: { flex: 1, color: colors.danger, fontSize: 13, fontWeight: "700" },
});
