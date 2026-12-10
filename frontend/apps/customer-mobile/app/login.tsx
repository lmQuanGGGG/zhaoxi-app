import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown, LinearTransition } from "react-native-reanimated";
import { ApiError, loginWithPassword, loginWithPin, setPin, signInWithGoogle, startOtp, updateSessionProfile, verifyOtp, type OtpChallenge, type OtpChannel } from "../src/api/client";
import { getAuthCapabilities, updateProfile } from "../src/api/endpoints";
import { ProfileBasicsFields, isoBirthday, profileBasicsComplete, type ProfileBasicsValue } from "../src/components/ProfileBasics";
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

export default function LoginScreen() {
  const { t, locale } = useI18n();
  const client = useQueryClient();
  const now = useNow(1000);
  // Phone + PIN is the everyday sign-in; a code (Zalo / SMS) is only for signing up and a forgotten PIN.
  const [mode, setMode] = useState<Mode>("pin");
  const [otpPurpose, setOtpPurpose] = useState<"register" | "forgot">("register");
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
  const [stage, setStage] = useState<"form" | "profile" | "setupPin">("form");
  // Phone sign-in: ask name / birthday / gender when missing, then offer a PIN when the account has none.
  const [basics, setBasics] = useState<ProfileBasicsValue>({ name: "", birthday: "", gender: "" });
  const [offerPin, setOfferPin] = useState(false);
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
    // No PIN yet: offer one so the next sign-in needs no code. Older backends only say isNewUser.
    const pinMissing = otpPurpose === "forgot" || result.hasPin === false || (result.hasPin === undefined && Boolean(result.isNewUser));
    setOfferPin(pinMissing);
    if (result.needsBasicProfile) {
      setBasics({ name: result.needsProfileCompletion ? "" : result.session?.displayName ?? "", birthday: "", gender: "" });
      setStage("profile");
    } else if (pinMissing) setStage("setupPin");
    else await finish();
  });
  const onCode = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    // The OS autofills the whole SMS code at once (iOS oneTimeCode / Android sms-otp): verify right away.
    if (digits.length === 6 && !busy) void verify(digits);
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
  const openCodeFlow = (purpose: "register" | "forgot") => {
    setOtpPurpose(purpose);
    setChallenge(null);
    setCode("");
    setPinValue("");
    setSuggestSms(false);
    setMode("otp");
  };
  const passwordLogin = () => run(async () => {
    const result = await loginWithPassword({ username, password, mode: register ? "register" : "login", locale });
    if (register || result.isNewUser) setStage("setupPin");
    else await finish();
  });
  const afterProfile = async () => {
    setError("");
    if (offerPin) setStage("setupPin");
    else await finish();
  };
  const saveProfile = () => run(async () => {
    if (!profileBasicsComplete(basics) || !basics.gender) throw new Error(t.profile.completeRequired);
    const displayName = basics.name.trim();
    await updateProfile({ displayName, birthday: isoBirthday(basics.birthday), gender: basics.gender });
    updateSessionProfile({ displayName });
    await afterProfile();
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
            <Text style={[font.h1, { textAlign: "center" }]}>{stage === "setupPin" ? t.login.setupPin : stage === "profile" ? t.profile.completeTitle : t.login.title}</Text>
            <Text style={[font.small, { textAlign: "center" }]}>{stage === "setupPin" ? t.login.setupPinHint : stage === "profile" ? t.profile.completeHint : t.login.subtitle}</Text>
          </Animated.View>

          {stage === "profile" ? (
            <Animated.View entering={FadeInDown.duration(200)}>
              <View style={{ gap: 12 }}>
                <ProfileBasicsFields value={basics} onChange={setBasics} autoFocus />
                {error ? <Text style={styles.error}>{error}</Text> : null}
                <Button title={t.profile.continue} icon="arrow-forward" loading={busy} disabled={!profileBasicsComplete(basics)} onPress={saveProfile} />
                <Button title={t.login.skip} variant="ghost" onPress={() => void afterProfile()} />
              </View>
            </Animated.View>
          ) : stage === "setupPin" ? (
            <Animated.View entering={FadeInDown.duration(200)}>
              <View style={{ gap: 12 }}>
                {/* The account the PIN belongs to: iOS Passwords / Google Password Manager save "phone + PIN". */}
                {mode !== "password" && phone.trim() ? (
                  <Field label={t.login.phone} value={fullPhone} editable={false} textContentType="username" autoComplete="username" />
                ) : null}
                <Field label={t.security.newPin} value={pin} onChangeText={(v) => setPinValue(v.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" secureTextEntry maxLength={6} textContentType="newPassword" autoComplete={Platform.OS === "android" ? "password-new" : "new-password"} passwordRules="required: digit; minlength: 6; maxlength: 6;" />
                <Field label={t.security.confirmPin} value={pinConfirm} onChangeText={(v) => setPinConfirm(v.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" secureTextEntry maxLength={6} textContentType="newPassword" autoComplete={Platform.OS === "android" ? "password-new" : "new-password"} passwordRules="required: digit; minlength: 6; maxlength: 6;" />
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
                {mode === "otp" ? <Text style={styles.hint}>{otpPurpose === "forgot" ? t.login.forgotHint : t.login.registerHint}</Text> : null}

                {mode !== "password" ? (
                  <View style={{ gap: 6 }}>
                    <Text style={styles.label}>{t.login.phone}</Text>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <Button small variant="secondary" title={dial} onPress={() => setDial(dialCodes[(dialCodes.indexOf(dial) + 1) % dialCodes.length]!)} style={{ minHeight: 48, minWidth: 72 }} />
                      <View style={{ flex: 1 }}><Field value={phone} onChangeText={setPhone} keyboardType="phone-pad" textContentType="username" autoComplete={mode === "pin" ? "username" : "tel"} placeholder="912 345 678" /></View>
                    </View>
                  </View>
                ) : null}

                {mode === "otp" ? (
                  <>
                    {challenge ? (
                      <Animated.View entering={FadeIn.duration(200)} style={{ gap: 10 }}>
                        {challenge.testMode ? <Text style={styles.testMode}>{t.login.testMode}</Text> : null}
                        <Field label={t.login.code} value={code} onChangeText={onCode} keyboardType="number-pad" autoComplete={Platform.OS === "android" ? "sms-otp" : "one-time-code"} textContentType="oneTimeCode" autoFocus maxLength={6} style={styles.code} />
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
                    <Field label={t.login.pin} value={pin} onChangeText={(v) => setPinValue(v.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" secureTextEntry maxLength={6} style={styles.code} textContentType="password" autoComplete={Platform.OS === "android" ? "password" : "current-password"} onSubmitEditing={pinLogin} />
                    <Button title={t.login.login} icon="log-in" loading={busy} disabled={pin.length !== 6 || phone.replace(/\D/g, "").length < 8} onPress={pinLogin} />
                    <Button title={t.login.forgotPin} variant="ghost" onPress={() => openCodeFlow("forgot")} />
                    <Button title={t.login.registerPhone} variant="secondary" icon="person-add" onPress={() => openCodeFlow("register")} />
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

                {mode !== "pin" ? <Button title={t.login.backToPin} variant="ghost" onPress={() => { setChallenge(null); setMode("pin"); }} /> : null}
                {/* Older accounts made with a username and password still sign in here. */}
                {mode === "pin" ? <Button title={t.login.useAccount} variant="ghost" onPress={() => { setRegister(false); setMode("password"); }} /> : null}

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
  hint: { fontSize: 13, lineHeight: 18, color: colors.textSecondary },
  code: { fontSize: 24, letterSpacing: 8, textAlign: "center", fontWeight: "800" },
  errorBox: { flexDirection: "row", alignItems: "center", gap: 6, padding: 10, borderRadius: radius.sm, backgroundColor: colors.dangerSoft },
  error: { flex: 1, color: colors.danger, fontSize: 13, fontWeight: "700" },
});
