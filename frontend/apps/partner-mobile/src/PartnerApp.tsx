import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import * as Application from "expo-application";
import * as Notifications from "expo-notifications";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, AppState, Easing, Image, Keyboard, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, RefreshControl, ScrollView, Text, TextInput, TouchableWithoutFeedback, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import { AuthApiError, configureApi, getAuthCapabilities, getOrderHistory, getPartnerOrganizations, getQueue, getRestaurantAnalytics, fulfill, loadAuth, login, loginWithGoogle, loginWithHandoff, loginWithOtp, loginWithPin, logout, registerPush, startPartnerOtp, switchPartnerOrganization, updateKitchen, type OtpChallenge, type OtpChannel } from "./api";
import { configureNotifications, getPushToken, hostPushReason, isPartnerPush, notifyNewOrder } from "./notifications";
import { ServiceOrderCard, ServiceOrderModal } from "./service-orders";
import { C, s } from "./styles";
import type { AnalyticsData, AuthState, Order, OrderStage, PartnerOrganization, QueueData } from "./types";
import { Language, LANGUAGES, LANGUAGE_STORAGE_KEY, I18N, isLanguage } from "./i18n";
import { GlassFill } from "./glass";
import { images } from "./images";
import { WebView } from "react-native-webview";
import { THREE_SPHERE_HTML } from "./threeJsHtml";
import { OrderChatList, OrderChatModal, isOrderMessagePush, orderChatCopy, useOrderChatUnread } from "./OrderChat";

/**
 * Môi trường khi Partner chạy như mini app trong host ZhaoXi (`src/miniapp.tsx` dựng từ `MiniAppProps`).
 * App độc lập (`App.tsx`) không truyền: Partner tự giữ ngôn ngữ, đăng nhập riêng và header đầy đủ.
 */
export type PartnerHost = {
  /** Ngôn ngữ của host: Partner theo host, ẩn bộ chọn ngôn ngữ riêng. */
  language: Language;
  /** Chỗ chừa bên phải header cho nút kính "••• ×" của host. */
  capsuleInset: number;
  /**
   * Mở thẳng một đơn từ deep link / push của host (`?screen=orders|messages&order=<id>&org=<gian hàng>`).
   * `org` có từ host mới; host cũ không truyền thì Partner đọc từ push vừa chạm.
   */
  launch: { screen?: "orders" | "messages"; order?: string; organizationId?: string };
  /** Thông báo ngắn của host (ví dụ "đã chuyển sang gian hàng X" khi chạm push của gian hàng khác). */
  toast?: (message: string) => void;
  /** Người dùng host đang đăng nhập (null: khách guest). Phiên partner lấy qua host gắn với id này. */
  userId: string | null;
  /** Xin mã đổi vai trò partner bằng phiên host; null khi host không cấp quyền `auth.handoff`. */
  createHandoff: (() => Promise<string>) | null;
  /** Đóng mini app (như nút "×" của host). */
  close: () => void;
  /**
   * Expo push token của host (quyền `notifications.push`): Partner đăng ký nó với `/api/partner-push/mobile` như app
   * độc lập, host gỡ khi người dùng đăng xuất ZhaoXi. null với host cũ: Partner tự lấy token qua expo-notifications.
   */
  getPushToken: (() => Promise<{ token: string | null; reason: string }>) | null;
};

const EMPTY: QueueData = { generatedAt: "", counts: { waiting: 0, preparing: 0, ready: 0, courier: 0, late: 0 }, items: [] };
const money = (value: number) => `${Number(value || 0).toLocaleString("vi-VN")} ₫`;

function formatOrderTime(dateStr?: string): string {
  if (!dateStr) return "—";
  try {
    const normalized = dateStr.includes(" ") && !dateStr.includes("T") ? dateStr.replace(" ", "T") : dateStr;
    const d = new Date(normalized);
    if (isNaN(d.getTime())) return "—";
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const mo = String(d.getMonth() + 1).padStart(2, "0");
    return `${hh}:${mm} · ${dd}/${mo}`;
  } catch {
    return "—";
  }
}

/** Mã 6 số trong chữ vừa chép ("123456" hoặc cả tin Zalo), không có thì "". */
function codeFromText(text: string | null | undefined) {
  const match = String(text || "").match(/(?:^|\D)(\d{6})(?!\d)/);
  return match ? match[1]! : "";
}

async function deviceId() {
  return (Platform.OS === "android" ? Application.getAndroidId() : await Application.getIosIdForVendorAsync()) || `partner-${Platform.OS}`;
}

function Login({
  onDone,
  lang,
  onChangeLanguage,
  t,
  host,
  onHandoff,
  handoffError = "",
  google,
}: {
  onDone: (value: AuthState) => void;
  lang: Language;
  onChangeLanguage: (lang: Language) => void;
  t: typeof I18N["vi"];
  host?: PartnerHost;
  /** Mini app: vào bằng tài khoản ZhaoXi đang đăng nhập ở host (đổi vai trò partner). */
  onHandoff?: () => Promise<AuthState>;
  handoffError?: string;
  google?: PartnerGoogle;
}) {
  // Giống web (packages/auth): màn chính là SĐT + OTP (Zalo/SMS); link phụ mở
  // "Tên đăng nhập / mật khẩu", và từ đó "Quên mật khẩu? Đăng nhập bằng mã PIN 6 số".
  const [mode, setMode] = useState<"otp" | "account" | "pin">("otp");
  const [showPassword, setShowPassword] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const showGoogle = Boolean(google?.available());
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(handoffError);
  const [caps, setCaps] = useState<{ sms: boolean; zalo: boolean } | null>(null);
  const [preferredChannel, setPreferredChannel] = useState<OtpChannel>("zalo");
  const [challenge, setChallenge] = useState<OtpChallenge | null>(null);
  const [code, setCode] = useState("");
  const [suggestSms, setSuggestSms] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [smsSwitchAt, setSmsSwitchAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const triedClip = useRef("");
  const otpDigits = phone.replace(/\D/g, "").replace(/^84/, "").replace(/^0/, "");
  const otpPhone = `+84${otpDigits}`;
  const zaloOffered = caps?.zalo === true;
  const otpChannel: OtpChannel = zaloOffered ? preferredChannel : "sms";

  useEffect(() => { void getAuthCapabilities().then(setCaps); }, []);
  useEffect(() => {
    if (!challenge) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [challenge]);

  async function sendOtp(via: OtpChannel = otpChannel) {
    if (otpDigits.length < 8 || otpDigits.length > 10) return setError(t.otpPhoneInvalid);
    setBusy(true); setError(""); setSuggestSms(false);
    if (via === "sms" && zaloOffered) setPreferredChannel("sms");
    try {
      const sent = await startPartnerOtp(otpPhone, via);
      setChallenge(sent);
      setCode("");
      setResendAt(Date.now() + Number(sent.resendAfterSeconds || 60) * 1000);
      setSmsSwitchAt(Date.now() + Number(sent.smsSwitchAfterSeconds || 0) * 1000);
      setNow(Date.now());
    } catch (e) {
      if (e instanceof AuthApiError) {
        if (via === "zalo" && e.details?.suggestChannel === "sms") setSuggestSms(true);
        if (Number(e.details?.retryAfterSeconds) > 0) setResendAt(Date.now() + Number(e.details?.retryAfterSeconds) * 1000);
      }
      setError(e instanceof Error ? e.message : t.loginFailed);
    } finally {
      setBusy(false);
    }
  }
  async function verifyOtp(value = code) {
    if (!challenge || value.length !== 6 || busy) return;
    setBusy(true); setError("");
    try {
      onDone(await loginWithOtp(otpPhone, challenge, value, await deviceId()));
    } catch (e) {
      setError(e instanceof Error ? e.message : t.loginFailed);
      if (e instanceof AuthApiError && e.code === "OTP_ATTEMPTS_EXCEEDED") setChallenge(null);
      setCode("");
    } finally {
      setBusy(false);
    }
  }
  function onCode(value: string) {
    const digits = value.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    // Hệ điều hành tự điền mã SMS một lần đủ 6 số (iOS oneTimeCode / Android sms-otp): xác nhận luôn.
    if (digits.length === 6) void verifyOtp(digits);
  }
  // iOS/Android chỉ tự điền mã từ SMS, không đọc được Zalo. Tin OTP Zalo có nút "Sao chép mã":
  // quay lại app thì đọc mã 6 số vừa chép, điền và xác nhận (mỗi mã chỉ thử một lần).
  async function fillFromClipboard(manual = false) {
    try {
      if (!manual && !(await Clipboard.hasStringAsync())) return;
      const found = codeFromText(await Clipboard.getStringAsync());
      if (!found) { if (manual) setError(t.otpNoCodeCopied); return; }
      if (!manual && found === triedClip.current) return;
      triedClip.current = found;
      onCode(found);
    } catch {
      // Người dùng không cho dán (iOS "Không cho phép"): vẫn gõ tay được.
    }
  }
  const challengeId = challenge?.challengeId;
  const zaloChallenge = challenge?.channel === "zalo";
  useEffect(() => {
    if (!challengeId || !zaloChallenge) return;
    const sub = AppState.addEventListener("change", state => { if (state === "active") void fillFromClipboard(); });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- đăng ký lại theo từng mã
  }, [challengeId, zaloChallenge]);
  const resendSeconds = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const smsSwitchSeconds = Math.max(0, Math.ceil((smsSwitchAt - now) / 1000));
  const switchMode = (next: "otp" | "account" | "pin") => { setMode(next); setError(""); setSuggestSms(false); };
  async function googleLogin() {
    if (!google) return;
    setGoogleBusy(true); setError("");
    try {
      const idToken = await google.getIdToken();
      if (idToken) onDone(await loginWithGoogle(idToken, await deviceId()));
    } catch (e) {
      setError(e instanceof AuthApiError || (e instanceof Error && !/^GOOGLE_/.test(e.message)) ? (e as Error).message : t.googleFailed);
    } finally {
      setGoogleBusy(false);
    }
  }
  async function handoff() {
    if (!onHandoff) return;
    setBusy(true); setError("");
    try {
      onDone(await onHandoff());
    } catch (e) {
      setError(e instanceof Error ? e.message : t.loginFailed);
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    if (mode === "account" && (username.trim().length < 3 || password.length < 6)) {
      return setError(t.loginAccountInvalid);
    }
    // Màn PIN: ô tên đăng nhập nhận cả số điện thoại (partner cũ đăng nhập bằng SĐT + PIN).
    const typed = username.trim().replace(/[\s().-]/g, "");
    const pinPhone = /^\+[1-9]\d{7,14}$/.test(typed) ? typed : /^0\d{8,10}$/.test(typed) ? `+84${typed.slice(1)}` : /^84\d{8,10}$/.test(typed) ? `+${typed}` : "";
    if (mode === "pin" && (typed.length < 3 || !/^\d{6}$/.test(pin))) {
      return setError(t.pinInvalid);
    }
    setBusy(true); setError("");
    try {
      const id = await deviceId();
      onDone(mode === "pin" ? await loginWithPin(pinPhone ? { phone: pinPhone } : { username: typed }, pin, id) : await login(username, password, id));
    } catch (e) {
      setError(e instanceof Error ? e.message : t.loginFailed);
    } finally {
      setBusy(false);
    }
  }
  return (
    <KeyboardAvoidingView style={s.login} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <StatusBar style="light"/>
      <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <ScrollView style={s.flex} contentContainerStyle={s.loginScroll} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}>
          <View style={s.loginCard}>
            <View style={s.between}>
              <Image source={images.icon} style={s.logo}/>
              {/* Trong host, ngôn ngữ theo ZhaoXi; vùng này còn là chỗ của nút kính "••• ×". */}
              {!host && <View style={{ flexDirection: "row", gap: 6, marginBottom: 18 }}>
                {LANGUAGES.map(item => (
                  <Pressable
                    key={item.code}
                    onPress={() => onChangeLanguage(item.code)}
                    style={[
                      { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, borderWidth: 1.5, borderColor: "#d1ddd6", backgroundColor: "#f6f9f7" },
                      lang === item.code && { backgroundColor: C.mint, borderColor: C.green }
                    ]}
                  >
                    <Text style={[{ fontSize: 12, fontWeight: "900", color: C.muted }, lang === item.code && { color: C.green }]}>{item.sub}</Text>
                  </Pressable>
                ))}
              </View>}
            </View>
            <Text style={s.loginEyebrow}>ZHAOXI ACCOUNT</Text>
            <Text style={s.loginTitle}>{mode === "otp" ? t.quickTitle : mode === "pin" ? t.pinTitle : t.accountTitle}</Text>
            <Text style={s.loginSub}>{mode === "otp" ? t.quickHint : mode === "pin" ? t.pinHint : t.accountHint}</Text>
            {onHandoff && mode === "otp" && !challenge && (
              <>
                <Pressable style={[s.button, s.buttonGreen, { marginTop: 0 }]} disabled={busy} onPress={() => void handoff()}>
                  {busy ? <ActivityIndicator color="white"/> : <Text style={s.buttonText}>{t.loginWithZhaoXi}</Text>}
                </Pressable>
                <Text style={[s.loginHint, { textAlign: "center", marginTop: 14, marginBottom: 14 }]}>{t.orLoginPartner}</Text>
              </>
            )}
            {mode !== "otp" && (
              <Pressable onPress={() => switchMode("otp")} style={{ paddingVertical: 4, marginBottom: 14 }}>
                <Text style={s.loginLink}>{showGoogle ? t.quickBackGoogle : t.quickBack}</Text>
              </Pressable>
            )}
            {mode !== "otp" && (
              <View style={s.loginTabs}>
                <Pressable onPress={() => switchMode("account")} style={[s.loginTab, mode === "account" && s.loginTabOn]}>
                  <Text style={[s.loginTabText, mode === "account" && s.loginTabTextOn]}>{t.accountTabSignIn}</Text>
                </Pressable>
                <Pressable onPress={() => { setError(t.accountSignUpHint); }} style={s.loginTab}>
                  <Text style={s.loginTabText}>{t.accountTabSignUp}</Text>
                </Pressable>
              </View>
            )}
            {!!error && <Text style={s.error}>{error}</Text>}
            {mode !== "otp" && error === t.accountSignUpHint && (
              <Pressable style={[s.button, s.buttonGhost, { marginBottom: 14 }]} onPress={() => { void Linking.openURL("https://partner.zhaoxi.trieuhymedia.net/onboarding"); }}>
                <Text style={{ color: C.green, fontWeight: "900" }}>{t.accountSignUpOpen}</Text>
              </Pressable>
            )}

            {mode === "otp" ? (
              challenge ? (
                <>
                  <Text style={s.loginHint}>
                    {challenge.channel === "zalo" ? t.otpSentZalo : t.otpSentSms} <Text style={{ fontWeight: "900", color: C.ink }}>{challenge.maskedPhone || otpPhone}</Text>
                    {"  "}<Text style={{ fontWeight: "900", color: C.green }} onPress={() => { setChallenge(null); setCode(""); setError(""); }}>{t.otpChangePhone}</Text>
                  </Text>
                  {challenge.testMode && <Text style={[s.loginHint, { color: "#b45309", fontWeight: "800" }]}>{t.otpTestMode}</Text>}
                  <Text style={s.label}>{t.otpCode}</Text>
                  <TextInput
                    value={code}
                    onChangeText={onCode}
                    style={[s.input, s.loginCodeInput]}
                    keyboardType="number-pad"
                    autoComplete={Platform.OS === "android" ? "sms-otp" : "one-time-code"}
                    textContentType="oneTimeCode"
                    autoFocus
                    maxLength={6}
                    placeholder="••••••"
                  />
                  {challenge.channel === "zalo" && (
                    <>
                      <Text style={[s.loginHint, { textAlign: "center" }]}>{t.otpZaloCopyHint}</Text>
                      <View style={{ flexDirection: "row", gap: 8, marginBottom: 6 }}>
                        <Pressable style={[s.button, s.buttonGhost, { flex: 1, minHeight: 42 }]} disabled={busy} onPress={() => { Linking.openURL("zalo://").catch(() => Linking.openURL("https://zalo.me").catch(() => undefined)); }}>
                          <Text style={{ color: C.green, fontWeight: "900" }}>{t.otpOpenZalo}</Text>
                        </Pressable>
                        <Pressable style={[s.button, s.buttonGhost, { flex: 1, minHeight: 42 }]} disabled={busy} onPress={() => void fillFromClipboard(true)}>
                          <Text style={{ color: C.green, fontWeight: "900" }}>{t.otpPaste}</Text>
                        </Pressable>
                      </View>
                    </>
                  )}
                  <Pressable style={[s.button, s.buttonGreen, (busy || code.length !== 6) && s.buttonDim]} disabled={busy || code.length !== 6} onPress={() => void verifyOtp()}>
                    {busy ? <ActivityIndicator color="white"/> : <Text style={s.buttonText}>{t.otpVerify}</Text>}
                  </Pressable>
                  <Pressable style={{ paddingVertical: 12, alignItems: "center" }} disabled={busy || resendSeconds > 0} onPress={() => void sendOtp(challenge.channel)}>
                    <Text style={{ color: resendSeconds > 0 ? C.muted : C.green, fontWeight: "800" }}>{resendSeconds > 0 ? `${t.otpResendIn} ${resendSeconds}s` : t.otpResend}</Text>
                  </Pressable>
                  {challenge.channel === "zalo" && (
                    <Pressable style={{ paddingVertical: 6, alignItems: "center" }} disabled={busy || smsSwitchSeconds > 0} onPress={() => void sendOtp("sms")}>
                      <Text style={{ color: smsSwitchSeconds > 0 ? C.muted : C.green, fontWeight: "800", textAlign: "center" }}>{smsSwitchSeconds > 0 ? `${t.otpNoZalo} (${smsSwitchSeconds}s)` : t.otpNoZalo}</Text>
                    </Pressable>
                  )}
                </>
              ) : (
                <>
                  {showGoogle && (
                    <>
                      <Pressable style={[s.googleButton, (busy || googleBusy) && s.buttonDim]} disabled={busy || googleBusy} onPress={() => void googleLogin()}>
                        {googleBusy ? <ActivityIndicator color={C.ink}/> : (
                          <>
                            <Ionicons name="logo-google" size={20} color="#4285F4"/>
                            <Text style={s.googleButtonText}>{t.googleContinue}</Text>
                          </>
                        )}
                      </Pressable>
                      <View style={s.orRow}>
                        <View style={s.orRule}/>
                        <Text style={s.orText}>{t.orDivider}</Text>
                        <View style={s.orRule}/>
                      </View>
                    </>
                  )}
                  <Text style={s.label}>{t.phoneNumberLabel}</Text>
                  <View style={s.phoneRow}>
                    <View style={s.dialCode}><Text style={s.dialCodeText}>🇻🇳 +84</Text></View>
                    <TextInput value={phone} onChangeText={value => setPhone(value.replace(/\D/g, ""))} style={[s.input, s.phoneInput]} keyboardType="phone-pad" autoComplete="tel" placeholder="090 123 4567" maxLength={11} onSubmitEditing={() => void sendOtp()}/>
                  </View>
                  {zaloOffered && (
                    <>
                      <Text style={s.label}>{t.otpReceiveBy}</Text>
                      <View style={s.loginTabs}>
                        {(["zalo", "sms"] as const).map(option => (
                          <Pressable key={option} onPress={() => { setPreferredChannel(option); setSuggestSms(false); setError(""); }} style={[s.loginTab, otpChannel === option && s.loginTabOn]}>
                            <Text style={[s.loginTabText, otpChannel === option && s.loginTabTextOn]}>{option === "zalo" ? "Zalo" : "SMS"}</Text>
                          </Pressable>
                        ))}
                      </View>
                    </>
                  )}
                  {caps && !caps.sms && !caps.zalo && <Text style={s.loginHint}>{t.otpUnavailable}</Text>}
                  <Pressable style={[s.button, s.buttonGreen, (busy || otpDigits.length < 8) && s.buttonDim]} disabled={busy || otpDigits.length < 8 || (caps !== null && !caps.sms && !caps.zalo)} onPress={() => void sendOtp()}>
                    {busy ? <ActivityIndicator color="white"/> : <Text style={s.buttonText}>{t.otpSend}</Text>}
                  </Pressable>
                  {suggestSms && (
                    <Pressable style={[s.button, s.buttonGhost, { marginTop: 10 }]} disabled={busy} onPress={() => void sendOtp("sms")}>
                      <Text style={{ color: C.green, fontWeight: "900" }}>{t.otpUseSms}</Text>
                    </Pressable>
                  )}
                  <Pressable onPress={() => switchMode("account")} style={{ paddingVertical: 14, alignItems: "center" }}>
                    <Text style={s.loginLink}>{t.quickUseAccount}</Text>
                  </Pressable>
                </>
              )
            ) : mode === "account" ? (
              <>
                <Text style={s.label}>{t.usernameLabel}</Text>
                <TextInput value={username} onChangeText={setUsername} style={s.input} autoCapitalize="none" autoCorrect={false} autoComplete="username" placeholder={t.usernamePlaceholder}/>
                <Text style={s.label}>{t.passwordLabel}</Text>
                <View style={{ justifyContent: "center" }}>
                  <TextInput value={password} onChangeText={setPassword} style={[s.input, { paddingRight: 48 }]} secureTextEntry={!showPassword} autoComplete="current-password" placeholder={t.passwordPlaceholder} onSubmitEditing={() => void submit()}/>
                  <Pressable onPress={() => setShowPassword(v => !v)} hitSlop={10} style={{ position: "absolute", right: 14, top: 14 }}>
                    <Ionicons name={showPassword ? "eye-outline" : "eye-off-outline"} size={22} color={C.muted}/>
                  </Pressable>
                </View>
                <Pressable style={[s.button, s.buttonGreen, (busy || username.trim().length < 3 || password.length < 6) && s.buttonDim]} disabled={busy} onPress={() => void submit()}>
                  {busy ? <ActivityIndicator color="white"/> : <Text style={s.buttonText}>{t.loginButton}</Text>}
                </Pressable>
                <Pressable onPress={() => switchMode("pin")} style={{ paddingVertical: 14, alignItems: "center" }}>
                  <Text style={s.loginLink}>{t.forgotPasswordPin}</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={s.label}>{t.usernameLabel}</Text>
                <TextInput value={username} onChangeText={setUsername} style={s.input} autoCapitalize="none" autoCorrect={false} autoComplete="username" placeholder={t.pinUserPlaceholder}/>
                <Text style={s.label}>{t.pinLabel}</Text>
                <TextInput value={pin} onChangeText={value => setPin(value.replace(/\D/g, "").slice(0, 6))} style={[s.input, s.loginCodeInput]} secureTextEntry keyboardType="number-pad" placeholder="••••••" maxLength={6} onSubmitEditing={() => void submit()}/>
                <Pressable style={[s.button, s.buttonGreen, (busy || pin.length !== 6 || username.trim().length < 3) && s.buttonDim]} disabled={busy} onPress={() => void submit()}>
                  {busy ? <ActivityIndicator color="white"/> : <Text style={s.buttonText}>{t.loginButton}</Text>}
                </Pressable>
                <Pressable onPress={() => switchMode("account")} style={{ paddingVertical: 14, alignItems: "center" }}>
                  <Text style={s.loginLink}>{t.backToPassword}</Text>
                </Pressable>
              </>
            )}
          </View>
        </ScrollView>
      </TouchableWithoutFeedback>
    </KeyboardAvoidingView>
  );
}

function OrderCard({
  order,
  onOpen,
  onAction,
  onCancel,
  busy = false,
  onPriority,
  onEta,
  interactive = true,
  onChanged,
  t,
}: {
  order: Order;
  onOpen: () => void;
  onAction?: () => void;
  onCancel?: () => void;
  busy?: boolean;
  onPriority: (priority: Order["priority"]) => void;
  onEta: (minutes: number) => void;
  interactive?: boolean;
  onChanged?: () => void;
  t: typeof I18N["vi"];
}) {
  if (order.kind !== "food_delivery") return <ServiceOrderCard order={order} t={t} interactive={interactive} onOpen={onOpen} onChanged={onChanged}/>;
  const provider = order.deliveryProvider === "grab" ? "Grab" : order.deliveryProvider === "green_sm" ? "Xanh SM" : "";
  const completed = order.status === "completed";
  const cancelled = ["cancelled", "rejected"].includes(order.status);
  const statusText = completed ? t.statusCompleted : cancelled ? t.statusCancelled : t.stageLabel[order.stage] || order.stage;
  const next = t.nextAction[order.stage];
  return (
    <View style={[s.card, order.late && s.cardLate]}>
      <Pressable onPress={onOpen} accessible={false}>
        <View style={s.between}>
          <Text style={s.code}>{order.requestCode}</Text>
          {order.late && !completed && !cancelled ? (
            <Text style={[s.meta, { color: C.red, fontWeight: "900" }]}>{t.lateTime(order.overdueMinutes)}</Text>
          ) : (
            <View style={s.pill}><Text style={s.pillText}>{statusText}</Text></View>
          )}
        </View>
        <Text style={s.itemName}>{order.serviceName} · ×{order.quantity}</Text>
        <View style={s.between}>
          <View style={s.row}>
            <Ionicons name="person" size={16} color={C.ink}/>
            <Text style={s.meta}>{order.customerName} · ×{order.quantity}</Text>
          </View>
          {!!order.customerPhone && (
            <Pressable style={s.phoneBadge} onPress={() => Linking.openURL(`tel:${order.customerPhone}`)}>
              <Ionicons name="call" size={14} color={C.green}/>
              <Text style={s.phoneText}>{order.customerPhone}</Text>
            </Pressable>
          )}
        </View>
        {!!order.addressText && (
          <View style={s.row}>
            <Ionicons name="location" size={16} color={C.muted}/>
            <Text style={[s.meta, { flex: 1 }]}>{order.addressText}</Text>
          </View>
        )}
      </Pressable>
      {interactive && (
        <View style={s.externalBadge}>
          <Text style={s.externalBadgeText}>{t.externalDelivery} · {t.stageLabel[order.stage] || order.stage}</Text>
        </View>
      )}
      {provider && (
        <View style={[s.providerBadge, order.deliveryProvider === "grab" && { backgroundColor: "#dcfce7" }]}>
          <Image source={order.deliveryProvider === "grab" ? images.grab : images.greenSm} style={s.providerLogo}/>
          <Text style={s.providerText}>{provider} ({t.customerPaysDelivery})</Text>
        </View>
      )}
      <View style={s.row}>
        <Ionicons name="stopwatch-outline" size={16} color={C.muted}/>
        <Text style={s.meta}>{t.elapsedTime(order.elapsedMinutes)}</Text>
      </View>
      <View style={s.detailGrid}>
        <View style={s.detailTile}><Text style={s.detailLabel}>{t.quantity}</Text><Text style={s.detailValue}>{order.quantity}</Text></View>
        <View style={s.detailTile}><Text style={s.detailLabel}>{t.itemSubtotal}</Text><Text style={s.detailValue}>{money(order.itemSubtotal || order.totalAmount)}</Text></View>
        <View style={s.detailTile}><Text style={s.detailLabel}>{t.grossDeliveryFee}</Text><Text style={s.detailValue}>{money(order.deliveryGrossFee || 0)}</Text></View>
        <View style={s.detailTile}><Text style={s.detailLabel}>{t.customerDeliveryFee}</Text><Text style={s.detailValue}>{money(order.customerDeliveryFee || 0)}</Text></View>
        <View style={s.detailTile}><Text style={s.detailLabel}>{t.deliveryDistance}</Text><Text style={s.detailValue}>{order.deliveryDistanceKm ? `${order.deliveryDistanceKm.toFixed(1)} km` : "—"}</Text></View>
        <View style={s.detailTile}><Text style={[s.detailLabel, s.detailValueGreen]}>{t.totalAmount}</Text><Text style={[s.detailValue, s.detailValueGreen]}>{money(order.totalAmount)}</Text></View>
        <View style={s.detailTile}>
          <Text style={s.detailLabel}>{t.payment}</Text>
          <Text style={s.detailValue}>
            {order.paymentMethod === "bank_transfer" ? t.bankTransfer : t.cashOnDelivery}
            {order.paymentStatus === "paid" ? ` · ${t.paid}` : ""}
          </Text>
        </View>
        <View style={s.detailTile}>
          <Text style={s.detailLabel}>{t.orderTime}</Text>
          <Text style={s.detailValue} numberOfLines={1} adjustsFontSizeToFit>{formatOrderTime(order.createdAt)}</Text>
        </View>
      </View>
      {interactive && (
        <View style={s.priorityRow}>
          {(["normal", "high", "urgent"] as const).map(level => (
            <Pressable
              key={level}
              onPress={() => onPriority(level)}
              style={[s.priorityButton, order.priority === level && (level === "urgent" ? s.priorityUrgentOn : s.priorityOn)]}
            >
              <Text style={[s.priorityText, order.priority === level && (level === "urgent" ? s.priorityUrgentTextOn : s.priorityTextOn)]}>
                {level === "normal" ? t.priorityNormal : level === "high" ? t.priorityHigh : t.priorityUrgent}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
      {interactive && order.stage === "preparing" && (
        <Pressable style={s.etaSelect} onPress={() => onEta(order.estimatedMinutes || 15)}>
          <View style={s.between}>
            <Text style={s.meta}>{t.adjustTimeLabel} <Text style={{ color: C.ink, fontWeight: "900" }}>{order.estimatedMinutes || 15} {t.minutesSuffix}</Text></Text>
            <Ionicons name="chevron-down" size={20} color={C.ink}/>
          </View>
        </Pressable>
      )}
      {interactive && !cancelled && !completed && (
        <View style={s.actions}>
          <Pressable disabled={busy} style={[s.button, s.buttonGreen, { flex: 1, opacity: busy ? 0.65 : 1 }]} onPress={onAction}>
            {busy ? <ActivityIndicator color="white"/> : <Text style={s.buttonText}>{order.stage === "assigned" ? (t.nextAction.assigned?.label || t.serviceOrder.actions.food_delivery.accept) : next?.label || t.stageLabel[order.stage] || "OK"}</Text>}
          </Pressable>
          <Pressable disabled={busy} style={[s.button, s.buttonRed, { flex: 0.85, opacity: busy ? 0.65 : 1 }]} onPress={onCancel}>
            <Text style={s.buttonRedText}>{t.cancelOrder}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function OrderModal({
  order,
  onClose,
  onRefresh,
  waitingCount = 1,
  waitingIndex = 1,
  onSelectOrder,
  onChat,
  chatLabel,
  t,
}: {
  order: Order | null;
  onClose: () => void;
  onRefresh: () => Promise<QueueData | null>;
  waitingCount?: number;
  waitingIndex?: number;
  onSelectOrder?: (order: Order) => void;
  onChat?: (order: Order) => void;
  chatLabel?: string;
  t: typeof I18N["vi"];
}) {
  const [eta, setEta] = useState(15);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  useEffect(() => { if (order) { setEta(order.estimatedMinutes || 15); setError(""); } }, [order]);
  async function run(payload: Record<string, unknown>) {
    if (!order || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      await fulfill(order.requestId, payload);
      const nextQueue = await onRefresh();
      if (order.stage === "assigned") {
        const remaining = (nextQueue?.items || []).filter(x => x.stage === "assigned" && x.requestId !== order.requestId);
        const nextWaiting = remaining[0];
        if (nextWaiting && onSelectOrder) {
          onSelectOrder(nextWaiting);
          return;
        }
      }
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t.serviceOrder.actionFailed);
    } finally {
      setSubmitting(false);
    }
  }
  if (!order) return null;
  if (order.kind !== "food_delivery") return <ServiceOrderModal order={order} t={t} onClose={onClose} onRefresh={onRefresh}/>;
  const next = t.nextAction[order.stage];
  const remainingBehind = Math.max(0, waitingCount - waitingIndex);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.centerModalBackdrop}>
        <ScrollView style={s.centerModal} contentContainerStyle={{ paddingBottom: 34 }}>
          <View style={s.modalHandle}/>
          {order.stage === "assigned" && (
            <View style={[s.pill, { alignSelf: "flex-start", backgroundColor: "#fee2e2", marginBottom: 10 }]}>
              <Text style={{ color: "#b91c1c", fontWeight: "900", fontSize: 13 }}>
                {waitingCount > 1 ? t.modalQueueOrderProgress(waitingIndex, waitingCount, remainingBehind) : t.modalSingleNewOrder}
              </Text>
            </View>
          )}
          <View style={s.between}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={s.code}>{order.requestCode}</Text>
              <Text style={s.modalTitle}>{order.serviceName} · ×{order.quantity}</Text>
            </View>
            {onChat ? (
              <Pressable accessibilityLabel={chatLabel} onPress={() => onChat(order)} hitSlop={8} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.mint, alignItems: "center", justifyContent: "center", marginRight: 8 }}>
                <Ionicons name="chatbubble-ellipses" size={20} color={C.green}/>
              </Pressable>
            ) : null}
            <Pressable onPress={onClose} hitSlop={10}><Ionicons name="close-circle" size={32} color={C.muted}/></Pressable>
          </View>
          <View style={s.row}>
            <Ionicons name="person-outline" size={16} color={C.muted}/>
            <Text style={s.meta}>{order.customerName}</Text>
          </View>
          {!!order.customerPhone && (
            <Pressable style={s.row} onPress={() => Linking.openURL(`tel:${order.customerPhone}`)}>
              <Ionicons name="call-outline" size={16} color={C.green}/>
              <Text style={[s.meta, { color: C.green, fontWeight: "900" }]}>{order.customerPhone}</Text>
            </Pressable>
          )}
          {!!order.addressText && (
            <View style={s.row}>
              <Ionicons name="location-outline" size={16} color={C.muted}/>
              <Text style={s.meta}>{order.addressText}</Text>
            </View>
          )}
          {order.deliveryProvider && (
            <View style={[s.providerBadge, order.deliveryProvider === "grab" && { backgroundColor: "#dcfce7" }]}>
              <Image source={order.deliveryProvider === "grab" ? images.grab : images.greenSm} style={s.providerLogo}/>
              <Text style={s.providerText}>{order.deliveryProvider === "grab" ? "Grab" : "Xanh SM"} · {t.customerPaysDelivery}</Text>
            </View>
          )}
          <View style={s.detailGrid}>
            <View style={s.detailTile}><Text style={s.detailLabel}>{t.quantity}</Text><Text style={s.detailValue}>{order.quantity}</Text></View>
            <View style={s.detailTile}><Text style={s.detailLabel}>{t.itemSubtotal}</Text><Text style={s.detailValue}>{money(order.itemSubtotal || order.totalAmount)}</Text></View>
            <View style={s.detailTile}><Text style={s.detailLabel}>{t.grossDeliveryFee}</Text><Text style={s.detailValue}>{money(order.deliveryGrossFee || 0)}</Text></View>
            <View style={s.detailTile}><Text style={s.detailLabel}>{t.customerDeliveryFee}</Text><Text style={s.detailValue}>{money(order.customerDeliveryFee || 0)}</Text></View>
            <View style={s.detailTile}><Text style={s.detailLabel}>{t.deliveryDistance}</Text><Text style={s.detailValue}>{order.deliveryDistanceKm ? `${order.deliveryDistanceKm.toFixed(1)} km` : "—"}</Text></View>
            <View style={s.detailTile}><Text style={[s.detailLabel, s.detailValueGreen]}>{t.totalAmount}</Text><Text style={[s.detailValue, s.detailValueGreen]}>{money(order.totalAmount)}</Text></View>
        <View style={s.detailTile}>
          <Text style={s.detailLabel}>{t.payment}</Text>
          <Text style={s.detailValue}>
            {order.paymentMethod === "bank_transfer" ? t.bankTransfer : t.cashOnDelivery}
            {order.paymentStatus === "paid" ? ` · ${t.paid}` : ""}
          </Text>
        </View>
        <View style={s.detailTile}>
          <Text style={s.detailLabel}>{t.orderTime}</Text>
          <Text style={s.detailValue} numberOfLines={1} adjustsFontSizeToFit>{formatOrderTime(order.createdAt)}</Text>
        </View>
      </View>
          {order.stage === "assigned" && (
            <>
              <Text style={[s.sectionTitle, { marginTop: 22, marginBottom: 0 }]}>{t.prepTimeSection}</Text>
              <View style={s.modalGrid}>
                {[10, 15, 20, 25, 30, 45].map(value => (
                  <Pressable key={value} onPress={() => setEta(value)} style={[s.eta, eta === value && s.etaOn]}>
                    <Text style={[s.etaText, eta === value && s.etaTextOn]}>{value} {t.minutesSuffix}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}
          {!!error && <Text style={[s.error, { marginTop: 15 }]}>{error}</Text>}
          <View style={s.actions}>
            {order.stage === "assigned" ? (
              <>
                <Pressable disabled={submitting} style={[s.button, s.buttonRed, { flex: 1 }]} onPress={() => void run({ action: "cancelled", note: "partner_mobile_rejected" })}>
                  <Text style={s.buttonRedText}>{t.rejectButton}</Text>
                </Pressable>
                <Pressable disabled={submitting} style={[s.button, s.buttonGreen, { flex: 1.5 }]} onPress={() => void run({ action: "accept", estimatedMinutes: eta, note: `partner_mobile_accept_eta:${eta}` })}>
                  {submitting ? <ActivityIndicator color="white"/> : <Text style={s.buttonText}>{t.acceptButton(eta)}</Text>}
                </Pressable>
              </>
            ) : next ? (
              <Pressable disabled={submitting} style={[s.button, s.buttonGreen, { flex: 1 }]} onPress={() => void run({ action: next.action })}>
                {submitting ? <ActivityIndicator color="white"/> : <Text style={s.buttonText}>{next.label}</Text>}
              </Pressable>
            ) : null}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

function extractOrderId(data: unknown): string {
  if (!data) return "";
  let obj = data;
  if (typeof data === "string") {
    try { obj = JSON.parse(data); } catch { return ""; }
  }
  if (typeof obj !== "object" || obj === null) return "";
  const record = obj as Record<string, unknown>;
  const directId = record.orderId || record.requestId || record.id || record.requestCode;
  if (directId) return String(directId);
  if (record.body && typeof record.body === "object") {
    const bodyRecord = record.body as Record<string, unknown>;
    const bodyId = bodyRecord.orderId || bodyRecord.requestId || bodyRecord.id || bodyRecord.requestCode;
    if (bodyId) return String(bodyId);
  }
  return "";
}

/** Nơi một push Partner dẫn tới: đơn / cuộc chat, kèm gian hàng của đơn (backend mới ghi `organizationId`). */
type PushTarget = { orderId: string; screen: "orders" | "messages"; organizationId?: string; organizationName?: string };

function pushTargetOf(data: unknown): PushTarget {
  const record = data && typeof data === "object" ? data as Record<string, unknown> : {};
  const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : undefined);
  return {
    orderId: extractOrderId(data),
    screen: isOrderMessagePush(data) || record.screen === "messages" ? "messages" : "orders",
    organizationId: text(record.organizationId),
    organizationName: text(record.organizationName),
  };
}

/** Mỗi lần chạm push chỉ xử lý một lần (đọc lại phản hồi cuối khi về foreground không được kéo về gian hàng cũ). */
function pushResponseKey(response: Notifications.NotificationResponse) {
  return `${response.notification.request.identifier}@${response.notification.date}`;
}

function GreenSphereAnalysisLoader({ visible, title, desc, status }: { visible: boolean; title: string; desc: string; status: string }) {
  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={s.analysisBackdrop}>
        <View style={s.analysisCard}>
          {/* Real 3D Three.js Glass Liquid Cyber Sphere - 100% Transparent Background */}
          <View
            style={{
              width: 200,
              height: 200,
              alignItems: "center",
              justifyContent: "center",
              marginVertical: 4,
            }}
          >
            <WebView
              originWhitelist={["*"]}
              source={{ html: THREE_SPHERE_HTML }}
              style={{ width: 200, height: 200, backgroundColor: "transparent" }}
              containerStyle={{ backgroundColor: "transparent" }}
              opaque={false}
              scrollEnabled={false}
              bounces={false}
              showsHorizontalScrollIndicator={false}
              showsVerticalScrollIndicator={false}
              pointerEvents="none"
              javaScriptEnabled={true}
              domStorageEnabled={true}
            />
          </View>

          <Text style={s.analysisTitle}>{title}</Text>
          <Text style={s.analysisDesc}>{desc}</Text>

          {/* Clean status pill - no green dot, no icon */}
          <View
            style={{
              backgroundColor: "#f0fdf4",
              paddingHorizontal: 18,
              paddingVertical: 10,
              borderRadius: 20,
              marginTop: 4,
            }}
          >
            <Text style={{ color: C.green, fontSize: 13, fontWeight: "800", textAlign: "center" }}>
              {status}
            </Text>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function Main({
  auth,
  onLogout,
  onAuth,
  lang,
  onChangeLanguage,
  t,
  host,
}: {
  auth: AuthState;
  onLogout: () => void;
  onAuth: (value: AuthState) => void;
  lang: Language;
  onChangeLanguage: (lang: Language) => void;
  t: typeof I18N["vi"];
  host?: PartnerHost;
}) {
  const orgId = auth.session.organizationId!;
  const [data, setData] = useState(EMPTY);
  const [history, setHistory] = useState<Order[]>([]);
  const [selected, setSelected] = useState<Order | null>(null);
  const selectedRef = useRef<Order | null>(null);
  selectedRef.current = selected;
  // Đơn đồ ăn và đơn dịch vụ dùng hai Modal khác nhau: đổi thẳng từ loại này sang loại kia thì iOS bỏ Modal mới
  // (Modal cũ chưa đóng xong). Tự chọn đơn (push, đơn mới) khác loại thì đóng sheet cũ trước.
  const selectOrder = useCallback((order: Order) => {
    const current = selectedRef.current;
    if (!current || current.requestId === order.requestId || current.kind === order.kind) return setSelected(order);
    setSelected(null);
    setTimeout(() => setSelected(order), 500);
  }, []);
  // `load()` của gian hàng trước còn đang chạy khi vừa đổi gian hàng: bỏ kết quả, không bật sheet đơn cũ.
  const orgIdRef = useRef(orgId);
  orgIdRef.current = orgId;
  const [successOrder, setSuccessOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [orderView, setOrderView] = useState<"new" | "history">("new");
  const [activeStage, setActiveStage] = useState<"waiting" | "preparing" | "ready">("waiting");
  const [historyFilter, setHistoryFilter] = useState<"all" | "completed" | "cancelled">("all");
  const [tab, setTab] = useState<"orders" | "messages" | "revenue" | "settings">("orders");
  const insets = useSafeAreaInsets();
  const [chatOrderId, setChatOrderId] = useState<string | null>(null);
  const [chatTick, setChatTick] = useState(0);
  const bumpChat = useCallback(() => setChatTick(x => x + 1), []);
  // Đơn đang mở chat theo push: `load()` không kéo về tab Đơn hàng / bật sheet đơn mới đè lên chat.
  const chatTarget = useRef<string | null>(null);
  // Push đang chờ đổi sang gian hàng của nó: `load()` cũng không tự bật sheet đơn của gian hàng đang rời đi.
  const pendingPush = useRef<PushTarget | null>(null);
  // Mở cuộc chat của một đơn (push tin nhắn / `launch`). iOS không trình bày được Modal chat khi sheet chi tiết
  // đơn (cũng là Modal) đang mở, nên đóng sheet trước rồi mới mở chat.
  const openChat = useCallback((orderId: string) => {
    chatTarget.current = orderId;
    setTab("messages");
    if (!selectedRef.current) return setChatOrderId(orderId);
    setSelected(null);
    setTimeout(() => setChatOrderId(orderId), 450);
  }, []);
  const chatUnread = useOrderChatUnread(orgId, chatTick);
  type PeriodType = 1 | 7 | 30 | 90 | "custom";
  const [analyticsPeriod, setAnalyticsPeriod] = useState<PeriodType>(30);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [customModalVisible, setCustomModalVisible] = useState(false);
  const [customInputFrom, setCustomInputFrom] = useState("");
  const [customInputTo, setCustomInputTo] = useState("");
  const [customError, setCustomError] = useState("");
  const [analyticsData, setAnalyticsData] = useState<AnalyticsData | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState("");
  const analyticsCacheRef = useRef<Map<string, { data: AnalyticsData; fetchedAt: number }>>(new Map());
  const [pushStatus, setPushStatus] = useState(t.pushSettingUp);
  const [actionError, setActionError] = useState("");
  const [actionBusy, setActionBusy] = useState("");
  const [confirmAction, setConfirmAction] = useState<{ order: Order; kind: "advance" | "cancel" } | null>(null);
  const [organizations, setOrganizations] = useState<PartnerOrganization[]>([]);
  const [storeModal, setStoreModal] = useState(false);
  const [storeDropdownOpen, setStoreDropdownOpen] = useState(false);
  const [languageModal, setLanguageModal] = useState(false);
  const [switchingStore, setSwitchingStore] = useState(false);
  const [switchedStoreName, setSwitchedStoreName] = useState<string | null>(null);
  const initialized = useRef(false);
  const seen = useRef(new Set<string>());
  const notified = useRef(new Set<string>());
  const pushToken = useRef<string | undefined>(undefined);
  const pushReady = useRef(false);
  const pendingOrderId = useRef("");

  useEffect(() => {
    void getPartnerOrganizations().then(x => setOrganizations(x.organizations || [])).catch(() => undefined);
  }, []);

  async function switchStore(id: string) {
    if (id === orgId || switchingStore) return;
    setSwitchingStore(true);
    try {
      const next = await switchPartnerOrganization(id);
      const targetStoreName = next?.session?.organizationName || organizations.find(x => x.id === id)?.name || t.storeFallbackName;
      setStoreModal(false);
      setStoreDropdownOpen(false);
      onAuth(next);
      setSwitchedStoreName(targetStoreName);
      setTimeout(() => setSwitchedStoreName(null), 3000);
    } catch (e) {
      setPushStatus(e instanceof Error ? e.message : t.switchStoreFailed);
    } finally {
      setSwitchingStore(false);
    }
  }

  const load = useCallback(async () => {
    try {
      const next = await getQueue(orgId);
      if (orgIdRef.current !== orgId) return next;
      setData(next);
      await AsyncStorage.setItem(`queue:${orgId}`, JSON.stringify(next));
      const waiting = next.items.filter(x => x.stage === "assigned");
      const incoming = waiting.filter(x => !seen.current.has(x.requestId));
      const firstIncoming = incoming[0];
      const firstWaiting = waiting[0];
      const chatOpen = Boolean(chatTarget.current || pendingPush.current);
      if (firstIncoming) {
        analyticsCacheRef.current.clear();
        if (!chatOpen) {
          setTab("orders");
          setOrderView("new");
          setActiveStage("waiting");
          if (!selectedRef.current) setSelected(firstIncoming);
        }
        if (!notified.current.has(firstIncoming.requestId) && !notified.current.has(firstIncoming.requestCode)) {
          notified.current.add(firstIncoming.requestId);
          notified.current.add(firstIncoming.requestCode);
          if (!pushReady.current) {
            void notifyNewOrder(firstIncoming, t, { customSound: !host, organizationId: orgId });
          }
        }
      } else if (!initialized.current && firstWaiting && !chatOpen) {
        setTab("orders");
        setOrderView("new");
        setActiveStage("waiting");
        if (!selectedRef.current) setSelected(firstWaiting);
      }
      if (selectedRef.current) {
        const curId = selectedRef.current.requestId;
        const fresh = next.items.find(x => x.requestId === curId);
        if (fresh) setSelected(fresh);
      }
      next.items.forEach(x => seen.current.add(x.requestId));
      initialized.current = true;
      if (pendingOrderId.current) {
        const id = pendingOrderId.current;
        pendingOrderId.current = "";
        const tapped = next.items.find(x => x.requestId === id || x.requestCode === id);
        if (tapped) {
          setTab("orders");
          setOrderView("new");
          if (tapped.stage === "assigned") setActiveStage("waiting");
          else if (tapped.stage === "preparing") setActiveStage("preparing");
          else setActiveStage("ready");
          selectOrder(tapped);
        } else if (firstWaiting) {
          setTab("orders");
          setOrderView("new");
          setActiveStage("waiting");
          selectOrder(firstWaiting);
        }
      }
      return next;
    } catch {
      const cached = await AsyncStorage.getItem(`queue:${orgId}`);
      if (cached && !initialized.current) {
        const stored = JSON.parse(cached) as QueueData;
        // Queues cached by older builds only held food orders and lack kind/facts/actions.
        const parsed: QueueData = { ...stored, items: stored.items.map(item => ({ ...item, kind: item.kind || "food_delivery", facts: item.facts || [], actions: item.actions || [] })) };
        setData(parsed);
        return parsed;
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, [orgId, host, selectOrder, t]);

  const handleNotificationTarget = useCallback(async (targetId?: string) => {
    analyticsCacheRef.current.clear();
    setTab("orders");
    setOrderView("new");
    setActiveStage("waiting");
    if (targetId) {
      pendingOrderId.current = targetId;
      seen.current.add(targetId);
      notified.current.add(targetId);
    }
    const currentQueue = await load();
    let items = currentQueue?.items || [];
    if (targetId) {
      let match = items.find(x => x.requestId === targetId || x.requestCode === targetId);
      if (!match) {
        await new Promise(r => setTimeout(r, 1000));
        const retryQueue = await load();
        items = retryQueue?.items || [];
        match = items.find(x => x.requestId === targetId || x.requestCode === targetId);
      }
      if (match) {
        if (match.stage === "assigned") setActiveStage("waiting");
        else if (match.stage === "preparing") setActiveStage("preparing");
        else setActiveStage("ready");
        selectOrder(match);
        return;
      }
    }
    const waiting = items.find(x => x.stage === "assigned");
    if (waiting) {
      setActiveStage("waiting");
      selectOrder(waiting);
    }
  }, [load, selectOrder]);

  // Chạm push: đơn của gian hàng khác thì đổi phiên partner sang gian hàng đó trước (chủ nhiều gian hàng nhận push
  // của mọi gian hàng), rồi mở đơn / cuộc chat khi `orgId` đã đổi (effect bên dưới).
  const handledPush = useRef(new Set<string>());
  // Lúc đóng sheet / chat của gian hàng cũ: iOS bỏ qua Modal mở khi Modal khác chưa đóng xong.
  const modalClosedAt = useRef(0);
  const openPushTarget = useCallback((target: PushTarget) => {
    if (target.organizationId && target.organizationId !== orgId) {
      pendingPush.current = target;
      if (selectedRef.current || chatTarget.current) modalClosedAt.current = Date.now();
      // Đơn đang chờ mở thuộc gian hàng cũ: sau khi đổi, `load()` không tìm thấy sẽ rơi về đơn chờ đầu tiên.
      pendingOrderId.current = "";
      chatTarget.current = null;
      setSelected(null);
      setChatOrderId(null);
      setSwitchingStore(true);
      void switchPartnerOrganization(target.organizationId)
        .then(next => {
          onAuth(next);
          host?.toast?.(t.switchStoreSuccessDesc(next.session.organizationName || target.organizationName || ""));
        })
        .catch(e => {
          // Không còn là thành viên gian hàng đó (backend từ chối): ở lại gian hàng hiện tại.
          pendingPush.current = null;
          setPushStatus(e instanceof Error ? e.message : t.switchStoreFailed);
        })
        .finally(() => setSwitchingStore(false));
      return;
    }
    if (target.screen === "messages" && target.orderId) {
      openChat(target.orderId);
      return;
    }
    if (target.orderId) {
      seen.current.add(target.orderId);
      notified.current.add(target.orderId);
    }
    void handleNotificationTarget(target.orderId);
  }, [orgId, onAuth, host, t, openChat, handleNotificationTarget]);
  const openPushTargetRef = useRef(openPushTarget);
  openPushTargetRef.current = openPushTarget;

  useEffect(() => {
    const target = pendingPush.current;
    if (!target || target.organizationId !== orgId) return;
    const wait = Math.max(0, modalClosedAt.current + 500 - Date.now());
    // Gọi bản mới nhất của openPushTarget (đã gắn `orgId` mới) khi hết hiệu ứng đóng Modal; tới lúc đó vẫn giữ
    // `pendingPush` để thông báo đơn mới đến muộn không cướp màn.
    const timer = setTimeout(() => {
      if (pendingPush.current === target) pendingPush.current = null;
      openPushTargetRef.current(target);
    }, wait);
    return () => clearTimeout(timer);
  }, [orgId]);

  const onPushResponse = useCallback((response: Notifications.NotificationResponse | null) => {
    if (!response) return;
    const key = pushResponseKey(response);
    if (handledPush.current.has(key)) return;
    handledPush.current.add(key);
    const data = response.notification.request.content.data;
    // Trong host, phản hồi cuối có thể là push của chính ZhaoXi (đã được host xử lý).
    if (host && !isPartnerPush(data)) return;
    openPushTargetRef.current(pushTargetOf(data));
  }, [host]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => { if (AppState.currentState === "active") void load(); }, 4000);
    const appStateSub = AppState.addEventListener("change", nextState => {
      if (nextState === "active") {
        void load();
        // Trong host, chạm push đã đi qua listener (mini app đang mở) hoặc `launch` (host mở mini app).
        if (host) return;
        void Notifications.getLastNotificationResponseAsync().then(onPushResponse);
      }
    });
    return () => { clearInterval(timer); appStateSub.remove(); };
  }, [load, host, onPushResponse]);

  // Mini app mở từ push / deep link của host: `launch` thay cho getLastNotificationResponseAsync. Xử lý một lần cho
  // mỗi bộ tham số (đổi gian hàng làm các callback đổi theo, không được mở lại đơn của lần mở trước).
  const launchScreen = host?.launch.screen;
  const launchOrder = host?.launch.order;
  const launchOrg = host?.launch.organizationId;
  const handledLaunch = useRef("");
  useEffect(() => {
    if (!launchOrder) return;
    const key = `${launchScreen}|${launchOrder}|${launchOrg ?? ""}`;
    if (handledLaunch.current === key) return;
    handledLaunch.current = key;
    const target: PushTarget = { orderId: launchOrder, screen: launchScreen === "messages" ? "messages" : "orders", organizationId: launchOrg };
    // Đánh dấu ngay (trước khi chờ đọc push): `load()` / thông báo đơn mới đến trong lúc này không cướp màn.
    pendingPush.current = target;
    void (async () => {
      // Push vừa chạm (nếu đúng đơn này): lấy gian hàng khi host cũ chưa truyền `org`, và đánh dấu đã xử lý để
      // listener không mở lần nữa.
      const response = await Notifications.getLastNotificationResponseAsync().catch(() => null);
      if (response && extractOrderId(response.notification.request.content.data) === launchOrder) {
        handledPush.current.add(pushResponseKey(response));
        const fromPush = pushTargetOf(response.notification.request.content.data);
        target.organizationId ??= fromPush.organizationId;
        target.organizationName = fromPush.organizationName;
      }
      if (pendingPush.current === target) pendingPush.current = null;
      openPushTargetRef.current(target);
    })();
  }, [launchScreen, launchOrder, launchOrg]);

  useEffect(() => {
    if (orderView !== "history") return;
    setHistoryLoading(true);
    void getOrderHistory(orgId).then(setHistory).catch(() => setHistory([])).finally(() => setHistoryLoading(false));
  }, [orgId, orderView]);

  const getAnalyticsCacheKey = useCallback((org: string, period: PeriodType, from?: string, to?: string) => {
    return `${org}:${period}:${from || ""}:${to || ""}`;
  }, []);

  const loadAnalytics = useCallback(async (
    period: PeriodType = analyticsPeriod,
    from = customFrom,
    to = customTo,
    forceRefresh = false
  ) => {
    if (!orgId) return;
    const key = getAnalyticsCacheKey(orgId, period, from, to);
    const cached = analyticsCacheRef.current.get(key);

    if (cached && !forceRefresh) {
      // 0ms instant display from cache
      setAnalyticsData(cached.data);
      if (Date.now() - cached.fetchedAt < 60000) {
        return;
      }
      // Silently revalidate in background without blocking screen
    } else {
      setAnalyticsLoading(true);
    }

    setAnalyticsError("");
    try {
      const daysNum = period === "custom" ? 30 : period;
      const res = await getRestaurantAnalytics(
        orgId,
        daysNum,
        period === "custom" ? from : undefined,
        period === "custom" ? to : undefined
      );
      analyticsCacheRef.current.set(key, { data: res, fetchedAt: Date.now() });
      setAnalyticsData(res);
    } catch (e) {
      if (!cached) setAnalyticsError(e instanceof Error ? e.message : "ANALYTICS_FAILED");
    } finally {
      setAnalyticsLoading(false);
    }
  }, [orgId, analyticsPeriod, customFrom, customTo, getAnalyticsCacheKey]);

  const invalidateAnalyticsCache = useCallback(() => {
    analyticsCacheRef.current.clear();
    if (tab === "revenue") {
      void loadAnalytics(analyticsPeriod, customFrom, customTo, true);
    }
  }, [tab, analyticsPeriod, customFrom, customTo, loadAnalytics]);

  useEffect(() => {
    if (tab === "revenue") {
      void loadAnalytics(analyticsPeriod, customFrom, customTo);
    }
  }, [tab, analyticsPeriod, customFrom, customTo, loadAnalytics]);

  useEffect(() => {
    let alive = true;
    const hostPushToken = host?.getPushToken;
    void (async () => {
      // Trong host mới: kênh Android và quyền thông báo do host lo, token lấy qua bridge để host biết mà gỡ khi đăng xuất.
      const result = hostPushToken
        ? await hostPushToken().then(value => ({ token: value.token, reason: value.token ? "" : hostPushReason(value.reason, t) }))
        : await configureNotifications(t).then(() => getPushToken(t));
      if (!alive) return;
      if (!result.token) return setPushStatus(result.reason);
      pushToken.current = result.token;
      try {
        await registerPush(orgId, result.token, Platform.OS, await deviceId());
        pushReady.current = true;
        setPushStatus(t.pushReady);
      } catch {
        pushReady.current = false;
        setPushStatus(t.pushLocalOnly);
      }
    })().catch(e => setPushStatus(e instanceof Error ? e.message : t.push.failed));
    return () => { alive = false; };
  }, [orgId, t, host?.getPushToken]);

  useEffect(() => {
    const onReceived = (notification: Notifications.Notification) => {
      if (host && !isPartnerPush(notification.request.content.data)) return;
      // Push của gian hàng khác đến khi app đang mở: chỉ hiện banner, chạm vào mới đổi gian hàng.
      const store = pushTargetOf(notification.request.content.data).organizationId;
      if (store && store !== orgId) return;
      if (isOrderMessagePush(notification.request.content.data)) {
        bumpChat();
        return;
      }
      const id = extractOrderId(notification.request.content.data);
      if (id) {
        seen.current.add(id);
        notified.current.add(id);
      }
      // Đơn mới đến khi đang xem sheet đơn khác, đang chat theo push hoặc đang đổi gian hàng theo push: chỉ tải lại,
      // chạm thông báo mới mở đơn.
      if (!selectedRef.current && !chatTarget.current && !pendingPush.current) {
        void handleNotificationTarget(id);
      } else {
        void load();
      }
    };
    // Trong host, push mở app do host nhận và chuyển thành `launch` (xem effect ở trên).
    if (!host) void Notifications.getLastNotificationResponseAsync().then(onPushResponse);
    const responseSub = Notifications.addNotificationResponseReceivedListener(onPushResponse);
    const receivedSub = Notifications.addNotificationReceivedListener(onReceived);
    return () => { responseSub.remove(); receivedSub.remove(); };
  }, [handleNotificationTarget, bumpChat, host, onPushResponse, orgId, load]);

  const setPriority = async (order: Order, priority: Order["priority"]) => {
    if (order.priority === priority) return;
    try {
      await updateKitchen(orgId, order.requestId, { action: "priority", priority });
      await load();
    } catch {}
  };

  const advanceOrder = async (order: Order) => {
    const next = t.nextAction[order.stage];
    const action = order.stage === "assigned" ? "accept" : next?.action || "ready_for_pickup";
    setActionBusy(order.requestId);
    setActionError("");
    if (action === "delivered") {
      setSuccessOrder(order);
      setTimeout(() => setSuccessOrder(null), 3000);
    }
    setData(current => {
      const items = action === "delivered"
        ? current.items.filter(item => item.requestId !== order.requestId)
        : current.items.map(item => item.requestId === order.requestId
          ? { ...item, status: "in_progress", stage: action === "accept" ? "preparing" : action as Order["stage"], estimatedMinutes: action === "accept" ? 15 : item.estimatedMinutes }
          : item
        );
      return {
        ...current,
        items,
        counts: {
          ...current.counts,
          waiting: items.filter(item => item.stage === "assigned").length,
          preparing: items.filter(item => item.stage === "preparing").length,
          ready: items.filter(item => item.stage === "ready_for_pickup").length,
          courier: items.filter(item => ["courier_booked", "handed_off"].includes(item.stage)).length,
        },
      };
    });
    try {
      await fulfill(order.requestId, action === "accept" ? { action, estimatedMinutes: 15, note: "partner_mobile_accept" } : { action });
      void load();
      invalidateAnalyticsCache();
    } catch (e) {
      await load();
      setActionError(e instanceof Error ? e.message : t.advanceFailed);
    } finally {
      setActionBusy("");
    }
  };

  const cancelOrder = async (order: Order) => {
    setActionBusy(order.requestId);
    setActionError("");
    setData(current => {
      const items = current.items.filter(item => item.requestId !== order.requestId);
      return {
        ...current,
        items,
        counts: {
          ...current.counts,
          waiting: items.filter(item => item.stage === "assigned").length,
          preparing: items.filter(item => item.stage === "preparing").length,
          ready: items.filter(item => item.stage === "ready_for_pickup").length,
          courier: items.filter(item => ["courier_booked", "handed_off"].includes(item.stage)).length,
        },
      };
    });
    try {
      await fulfill(order.requestId, { action: "cancelled", note: "partner_mobile_cancelled" });
      void load();
      invalidateAnalyticsCache();
    } catch (e) {
      await load();
      setActionError(e instanceof Error ? e.message : t.cancelFailed);
    } finally {
      setActionBusy("");
    }
  };

  const confirmAdvance = (order: Order) => {
    if (order.stage === "assigned") {
      setSelected(order);
    } else {
      setConfirmAction({ order, kind: "advance" });
    }
  };
  const confirmCancel = (order: Order) => setConfirmAction({ order, kind: "cancel" });
  const setEta = (order: Order) => setSelected(order);

  const waiting = data.items.filter(order => order.stage === "assigned");
  const preparing = data.items.filter(order => order.stage === "preparing");
  const readyOrCourier = data.items.filter(order => ["ready_for_pickup", "courier_booked", "handed_off"].includes(order.stage));

  const statsTabs = [
    { key: "waiting" as const, count: waiting.length, label: t.stageWaiting, alert: waiting.length > 0 },
    { key: "preparing" as const, count: preparing.length, label: t.stagePreparing, alert: false },
    { key: "ready" as const, count: readyOrCourier.length, label: t.stageReady, alert: false },
  ];

  return (
    <View style={s.safe}>
      <StatusBar style="light"/>
      {/* Header petrol như các màn của host; trong host, hàng chữ ngang tầm nút kính "••• ×". */}
      <View style={[s.webHeader, { paddingTop: insets.top + (host ? 3 : 8) }, host && { paddingRight: host.capsuleInset }]}>
        <View style={[s.row, host && { flex: 1, minWidth: 0 }]}>
          <Image source={images.icon} style={s.brandMark}/>
          <View style={[{ marginLeft: 10 }, host && { flex: 1, minWidth: 0 }]}>
            <Text style={s.brandName}>ZHAOXI</Text>
            <Text style={s.brandSub} numberOfLines={1}>
              {(tab === "orders" ? t.orders : tab === "messages" ? orderChatCopy(lang).title : tab === "revenue" ? t.revenue : t.settings)} · {auth.session.displayName || "Partner"}
            </Text>
          </View>
        </View>
        {/* Trong host: ngôn ngữ theo ZhaoXi, đóng bằng nút kính; đăng xuất nằm ở tab Cài đặt. */}
        {!host && <View style={s.headerActions}>
          <Pressable style={s.headerAction} onPress={() => setLanguageModal(true)}>
            <GlassFill radius={22} tint="rgba(255,255,255,0.16)"/>
            <Text style={{ color: C.white, fontWeight: "900", fontSize: 13 }}>
              {LANGUAGES.find(x => x.code === lang)?.sub || "VI"}
            </Text>
          </Pressable>
          <Pressable style={s.headerAction} onPress={() => void logout(pushToken.current).finally(onLogout)}>
            <GlassFill radius={22} tint="rgba(255,255,255,0.16)"/>
            <Ionicons name="log-out-outline" size={22} color="#fca5a5"/>
          </Pressable>
        </View>}
      </View>
      {tab === "orders" ? (
          <ScrollView
            style={s.flex}
            contentContainerStyle={s.page}
            refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={C.green}/>}
          >
            <View style={s.stats}>
              {statsTabs.map(tabItem => {
                const isSelected = orderView === "new" && activeStage === tabItem.key;
                const isAlert = tabItem.alert && isSelected;
                return (
                  <Pressable
                    key={tabItem.key}
                    style={[
                      s.stat,
                      isSelected && s.statActive,
                      isAlert && s.statAlert,
                    ]}
                    onPress={() => {
                      setOrderView("new");
                      setActiveStage(tabItem.key);
                    }}
                  >
                    <Text
                      style={[
                        s.statNumber,
                        isSelected && s.statNumberActive,
                        isAlert && { color: C.red },
                      ]}
                    >
                      {tabItem.count}
                    </Text>
                    <Text
                      style={[
                        s.statLabel,
                        isSelected && s.statLabelActive,
                        isAlert && { color: C.red, fontWeight: "900" },
                      ]}
                    >
                      {tabItem.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={s.segment}>
              <Pressable style={[s.segmentButton, orderView === "new" && s.segmentOn]} onPress={() => setOrderView("new")}>
                <Text style={[s.segmentText, orderView === "new" && s.segmentTextOn]}>{t.processingView}</Text>
              </Pressable>
              <Pressable style={[s.segmentButton, orderView === "history" && s.segmentOn]} onPress={() => setOrderView("history")}>
                <Text style={[s.segmentText, orderView === "history" && s.segmentTextOn]}>{t.historyView}</Text>
              </Pressable>
            </View>
            {!!actionError && <Text style={s.error}>{actionError}</Text>}
            {orderView === "history" ? (
              <>
                <View style={s.historyFilter}>
                  {([['all', t.filterAll], ['completed', t.filterCompleted], ['cancelled', t.filterCancelled]] as const).map(([value, label]) => (
                    <Pressable
                      key={value}
                      style={[s.historyFilterButton, historyFilter === value && s.historyFilterOn]}
                      onPress={() => setHistoryFilter(value)}
                    >
                      <Text style={[s.historyFilterText, historyFilter === value && s.historyFilterTextOn]}>{label}</Text>
                    </Pressable>
                  ))}
                </View>
                {historyLoading ? (
                  <ActivityIndicator color={C.green}/>
                ) : !history.filter(order => historyFilter === "all" || (historyFilter === "completed" ? order.status === "completed" : ["cancelled", "rejected"].includes(order.status))).length ? (
                  <View style={s.empty}>
                    <Ionicons name="archive-outline" size={38} color={C.green}/>
                    <Text style={s.emptyTitle}>
                      {t.emptyHistoryTitle(historyFilter === "completed" ? t.filterCompleted : historyFilter === "cancelled" ? t.filterCancelled : "")}
                    </Text>
                    <Text style={s.emptyText}>{t.emptyHistoryDesc}</Text>
                  </View>
                ) : (
                  history.filter(order => historyFilter === "all" || (historyFilter === "completed" ? order.status === "completed" : ["cancelled", "rejected"].includes(order.status))).map(order => (
                    <OrderCard
                      key={order.requestId}
                      order={order}
                      interactive={false}
                      onOpen={() => undefined}
                      onPriority={() => undefined}
                      onEta={() => undefined}
                      t={t}
                    />
                  ))
                )}
              </>
            ) : (
              <>
                {activeStage === "waiting" && (
                  <>
                    <View style={s.between}>
                      <View style={s.row}>
                        <Ionicons name="alert-circle" size={22} color={waiting.length ? C.red : C.green} style={{ marginRight: 6 }}/>
                        <Text style={[s.webSection, { color: waiting.length ? C.red : C.ink, marginBottom: 0 }]}>{t.waitingOrdersTitle}</Text>
                      </View>
                      <View style={[s.pill, { backgroundColor: waiting.length ? "#fee2e2" : C.mint }]}>
                        <Text style={{ color: waiting.length ? C.red : C.green, fontWeight: "900", fontSize: 13 }}>{t.waitingOrdersCount(waiting.length)}</Text>
                      </View>
                    </View>
                    {waiting.map(order => (
                      <OrderCard
                        key={order.requestId}
                        order={order}
                        onOpen={() => setSelected(order)}
                        onAction={() => setSelected(order)}
                        onCancel={() => confirmCancel(order)}
                        busy={actionBusy === order.requestId}
                        onPriority={priority => void setPriority(order, priority)}
                        onEta={() => setEta(order)}
                        onChanged={() => void load()}
                        t={t}
                      />
                    ))}
                    {!waiting.length && (
                      <View style={s.empty}>
                        <Ionicons name="checkmark-done-circle-outline" size={42} color={C.green}/>
                        <Text style={s.emptyTitle}>{t.emptyWaitingTitle}</Text>
                        <Text style={s.emptyText}>{t.emptyWaitingDesc}</Text>
                      </View>
                    )}
                  </>
                )}
                {activeStage === "preparing" && (
                  <>
                    <View style={s.between}>
                      <View style={s.row}>
                        <Ionicons name="flame" size={22} color={C.amber} style={{ marginRight: 6 }}/>
                        <Text style={[s.webSection, { marginBottom: 0 }]}>{t.preparingOrdersTitle}</Text>
                      </View>
                      <View style={s.pill}><Text style={s.pillText}>{t.preparingOrdersCount(preparing.length)}</Text></View>
                    </View>
                    {preparing.map(order => (
                      <OrderCard
                        key={order.requestId}
                        order={order}
                        onOpen={() => setSelected(order)}
                        onAction={() => confirmAdvance(order)}
                        onCancel={() => confirmCancel(order)}
                        busy={actionBusy === order.requestId}
                        onPriority={priority => void setPriority(order, priority)}
                        onEta={() => setEta(order)}
                        onChanged={() => void load()}
                        t={t}
                      />
                    ))}
                    {!preparing.length && (
                      <View style={s.empty}>
                        <Ionicons name="restaurant-outline" size={42} color={C.green}/>
                        <Text style={s.emptyTitle}>{t.emptyPreparingTitle}</Text>
                        <Text style={s.emptyText}>{t.emptyPreparingDesc}</Text>
                      </View>
                    )}
                  </>
                )}
                {activeStage === "ready" && (
                  <>
                    <View style={s.between}>
                      <View style={s.row}>
                        <Ionicons name="bicycle" size={22} color={C.green} style={{ marginRight: 6 }}/>
                        <Text style={[s.webSection, { marginBottom: 0 }]}>{t.readyOrdersTitle}</Text>
                      </View>
                      {data.counts.late > 0 ? (
                        <Text style={{ color: C.red, fontWeight: "900" }}>{t.lateOrdersCount(data.counts.late)}</Text>
                      ) : (
                        <View style={s.pill}><Text style={s.pillText}>{t.ordersCount(readyOrCourier.length)}</Text></View>
                      )}
                    </View>
                    {readyOrCourier.map(order => (
                      <OrderCard
                        key={order.requestId}
                        order={order}
                        onOpen={() => setSelected(order)}
                        onAction={() => confirmAdvance(order)}
                        onCancel={() => confirmCancel(order)}
                        busy={actionBusy === order.requestId}
                        onPriority={priority => void setPriority(order, priority)}
                        onEta={() => setEta(order)}
                        onChanged={() => void load()}
                        t={t}
                      />
                    ))}
                    {!readyOrCourier.length && (
                      <View style={s.empty}>
                        <Ionicons name="cube-outline" size={42} color={C.green}/>
                        <Text style={s.emptyTitle}>{t.emptyReadyTitle}</Text>
                        <Text style={s.emptyText}>{t.emptyReadyDesc}</Text>
                      </View>
                    )}
                  </>
                )}
              </>
            )}
          </ScrollView>
      ) : tab === "messages" ? (
        <OrderChatList orgId={orgId} lang={lang} refreshKey={chatTick} onOpen={setChatOrderId}/>
      ) : tab === "revenue" ? (
        <ScrollView
          style={s.flex}
          contentContainerStyle={s.page}
          refreshControl={<RefreshControl refreshing={analyticsLoading} onRefresh={() => void loadAnalytics(analyticsPeriod, customFrom, customTo, true)} tintColor={C.green}/>}
        >
          {/* Period Selector */}
          <View style={s.periodRow}>
            {(
              [
                { key: 1 as const, label: t.d1 },
                { key: 7 as const, label: t.d7 },
                { key: 30 as const, label: t.d30 },
                { key: 90 as const, label: t.d90 },
                { key: "custom" as const, label: t.customPeriod },
              ] as const
            ).map(item => {
              const active = analyticsPeriod === item.key;
              return (
                <Pressable
                  key={String(item.key)}
                  style={[s.periodBtn, active && s.periodBtnOn]}
                  onPress={() => {
                    if (item.key === "custom") {
                      if (!customFrom || !customTo) {
                        const now = new Date();
                        const past7 = new Date(Date.now() - 7 * 86400000);
                        setCustomInputFrom(past7.toISOString().slice(0, 10));
                        setCustomInputTo(now.toISOString().slice(0, 10));
                      } else {
                        setCustomInputFrom(customFrom);
                        setCustomInputTo(customTo);
                      }
                      setCustomError("");
                      setCustomModalVisible(true);
                    } else {
                      setAnalyticsPeriod(item.key);
                      void loadAnalytics(item.key, customFrom, customTo);
                    }
                  }}
                >
                  <Text style={[s.periodBtnText, active && s.periodBtnTextOn]}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Active Custom Range Badge */}
          {analyticsPeriod === "custom" && Boolean(customFrom && customTo) && (
            <Pressable
              style={[s.customDateBadge, { marginBottom: 14 }]}
              onPress={() => {
                setCustomInputFrom(customFrom);
                setCustomInputTo(customTo);
                setCustomError("");
                setCustomModalVisible(true);
              }}
            >
              <Ionicons name="calendar-outline" size={14} color={C.green} />
              <Text style={s.customDateBadgeText}>{t.customRangeBadge(customFrom, customTo)}</Text>
              <Ionicons name="create-outline" size={13} color={C.green} />
            </Pressable>
          )}

          {/* Key Revenue & Operations Card (Shadow Card, No Border) */}
          <View style={s.shadowCard}>
            <View style={s.cardHeader}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={s.cardTitle}>{t.revenueTitle}</Text>
                <Text style={s.cardSub}>
                  {analyticsPeriod === 1
                    ? t.d1
                    : analyticsPeriod === 7
                    ? t.d7
                    : analyticsPeriod === 30
                    ? t.d30
                    : analyticsPeriod === 90
                    ? t.d90
                    : t.customRangeBadge(analyticsData?.from || customFrom, analyticsData?.to || customTo)}
                </Text>
              </View>
              <Pressable onPress={() => void loadAnalytics(analyticsPeriod, customFrom, customTo, true)} style={{ padding: 6 }}>
                <Ionicons name="refresh-outline" size={20} color={C.green}/>
              </Pressable>
            </View>

            <View style={s.metricHero}>
              <Text style={s.metricHeroLabel}>{t.revenueFood}</Text>
              <Text style={s.metricHeroValue}>{money(analyticsData?.revenue?.foodRevenue || 0)}</Text>
            </View>

            <View style={s.metricGrid}>
              <View style={s.metricBox}>
                <Text style={s.metricBoxLabel}>{t.revenueGmv}</Text>
                <Text style={s.metricBoxValue}>{money(analyticsData?.revenue?.gmv || 0)}</Text>
              </View>
              <View style={s.metricBox}>
                <Text style={s.metricBoxLabel}>{t.revenueAov}</Text>
                <Text style={s.metricBoxValue}>{money(analyticsData?.revenue?.averageOrderValue || 0)}</Text>
              </View>
              <View style={s.metricBox}>
                <Text style={s.metricBoxLabel}>{t.ordersTotal}</Text>
                <Text style={s.metricBoxValue}>{analyticsData?.orders?.total || 0}</Text>
              </View>
              <View style={s.metricBox}>
                <Text style={s.metricBoxLabel}>{t.completionRate}</Text>
                <Text style={[s.metricBoxValue, { color: C.green }]}>
                  {analyticsData?.orders?.completionRate || 0}% ({analyticsData?.orders?.completed || 0})
                </Text>
              </View>
              <View style={s.metricBox}>
                <Text style={s.metricBoxLabel}>{t.cancellationRate}</Text>
                <Text style={[s.metricBoxValue, (analyticsData?.orders?.cancelled || 0) > 0 && { color: C.red }]}>
                  {analyticsData?.orders?.cancellationRate || 0}% ({analyticsData?.orders?.cancelled || 0})
                </Text>
              </View>
              <View style={s.metricBox}>
                <Text style={s.metricBoxLabel}>{t.avgPrepMinutes}</Text>
                <Text style={s.metricBoxValue}>
                  {analyticsData?.operations?.averagePreparationMinutes || 0} {t.minutesSuffix}
                </Text>
              </View>
            </View>
          </View>

          {/* Financial Breakdown Card (Shadow Card, No Border) */}
          <View style={s.shadowCard}>
            <Text style={[s.cardTitle, { marginBottom: 12 }]}>{t.financialBreakdown}</Text>
            <View style={s.metricGrid}>
              <View style={s.metricBox}>
                <Text style={s.metricBoxLabel}>{t.itemPromotionDiscount}</Text>
                <Text style={[s.metricBoxValue, { color: "#c2410c" }]}>
                  −{money(analyticsData?.revenue?.itemPromotionDiscount || 0)}
                </Text>
              </View>
              <View style={s.metricBox}>
                <Text style={s.metricBoxLabel}>{t.couponDiscount}</Text>
                <Text style={[s.metricBoxValue, { color: "#c2410c" }]}>
                  −{money(analyticsData?.revenue?.couponDiscount || 0)}
                </Text>
              </View>
              <View style={s.metricBox}>
                <Text style={s.metricBoxLabel}>{t.deliverySubsidy}</Text>
                <Text style={[s.metricBoxValue, { color: "#c2410c" }]}>
                  −{money(analyticsData?.revenue?.deliverySubsidy || 0)}
                </Text>
              </View>
              <View style={s.metricBox}>
                <Text style={s.metricBoxLabel}>{t.analyticsCustomerShipping}</Text>
                <Text style={s.metricBoxValue}>
                  {money(analyticsData?.revenue?.customerDeliveryFee || 0)}
                </Text>
              </View>
            </View>
          </View>

          {/* Daily Revenue Trend Card (Shadow Card, No Border) */}
          {Boolean(analyticsData?.daily?.length) && (
            <View style={s.shadowCard}>
              <Text style={s.cardTitle}>{t.dailyTrend}</Text>
              <Text style={s.cardSub}>
                {analyticsPeriod === 1
                  ? t.d1
                  : analyticsPeriod === 7
                  ? t.d7
                  : analyticsPeriod === 30
                  ? t.d30
                  : analyticsPeriod === 90
                  ? t.d90
                  : t.customRangeBadge(analyticsData?.from || customFrom, analyticsData?.to || customTo)}
              </Text>
              {(() => {
                const list = analyticsData!.daily.slice(-14);
                const maxVal = Math.max(1, ...list.map(x => x.gmv));
                return (
                  <View style={s.chartRow}>
                    {list.map(day => {
                      const h = Math.max(4, Math.round((day.gmv / maxVal) * 90));
                      const label = day.date.length >= 10 ? `${day.date.slice(8, 10)}/${day.date.slice(5, 7)}` : day.date;
                      return (
                        <View key={day.date} style={s.chartCol}>
                          <View style={[s.chartBar, { height: h }, day.gmv === 0 && { backgroundColor: "#d1ddd6" }]}/>
                          <Text style={s.chartLabel} numberOfLines={1}>{label}</Text>
                        </View>
                      );
                    })}
                  </View>
                );
              })()}
            </View>
          )}

          {/* Top Selling Items (Shadow Card, No Border) */}
          <View style={s.shadowCard}>
            <Text style={[s.cardTitle, { marginBottom: 8 }]}>{t.topItems}</Text>
            {!analyticsData?.topItems?.length ? (
              <Text style={[s.meta, { paddingVertical: 12 }]}>{t.emptyAnalytics}</Text>
            ) : (
              analyticsData.topItems.map((item, idx) => (
                <View key={item.serviceId || idx} style={[s.topItemRow, idx === analyticsData.topItems.length - 1 && { borderBottomWidth: 0 }]}>
                  <View style={s.topItemRank}>
                    <Text style={s.topItemRankText}>{idx + 1}</Text>
                  </View>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={s.topItemName} numberOfLines={1}>{item.name}</Text>
                    <Text style={s.topItemMeta}>{t.quantitySold(item.quantity, item.orders)}</Text>
                  </View>
                  <Text style={s.topItemRevenue}>{money(item.revenue)}</Text>
                </View>
              ))
            )}
          </View>
        </ScrollView>
      ) : (
        <ScrollView style={s.flex} contentContainerStyle={s.page}>
          <Text style={s.sectionTitle}>{t.storeSettings}</Text>
          <View style={s.card}>
            <Text style={s.itemName}>{auth.session.displayName}</Text>
            <Text style={s.meta}>{auth.session.organizationName}</Text>
            <Text style={[s.meta, { color: C.green, fontWeight: "800" }]}>{pushStatus}</Text>
          </View>
          {!host && <View style={s.card}>
            <Text style={s.itemName}>{t.language}</Text>
            <Text style={s.meta}>{t.languageDesc}</Text>
            <View style={s.languageGrid}>
              {LANGUAGES.map(item => (
                <Pressable
                  key={item.code}
                  // Bốn ô trên một hàng: lề ngang hẹp và chữ tự co để "Tiếng Việt" không xuống dòng.
                  style={[s.languageButton, { paddingHorizontal: 4 }, lang === item.code && s.languageButtonActive]}
                  onPress={() => void onChangeLanguage(item.code)}
                >
                  <Text style={[s.languageBadge, lang === item.code && s.languageBadgeActive]}>{item.sub}</Text>
                  <Text style={[s.languageText, lang === item.code && s.languageTextActive]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{item.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>}
          {organizations.length > 1 && (
            <>
              <Pressable
                style={s.storeDropdownBtn}
                onPress={() => setStoreDropdownOpen(prev => !prev)}
              >
                <Text style={s.storeDropdownText}>{t.switchStore}</Text>
                <Ionicons
                  name={storeDropdownOpen ? "chevron-up" : "chevron-down"}
                  size={20}
                  color={C.ink}
                />
              </Pressable>
              {storeDropdownOpen && (
                <View style={s.storeDropdownList}>
                  {organizations.map(org => {
                    const isSelected = org.id === orgId;
                    return (
                      <Pressable
                        key={org.id}
                        style={[s.storeDropdownItem, isSelected && s.storeDropdownItemActive]}
                        disabled={switchingStore}
                        onPress={() => {
                          void switchStore(org.id);
                          setStoreDropdownOpen(false);
                        }}
                      >
                        <View style={{ flex: 1, paddingRight: 8 }}>
                          <Text style={[s.storeDropdownName, isSelected && s.storeDropdownNameActive]}>
                            {org.name}
                          </Text>
                        </View>
                        {isSelected ? (
                          <View style={{ flexDirection: "row", alignItems: "center" }}>
                            <View style={s.storeDropdownActiveBadge}>
                              <Text style={s.storeDropdownActiveText}>{t.currentStore}</Text>
                            </View>
                            <Ionicons name="checkmark-circle" size={20} color={C.green} />
                          </View>
                        ) : (
                          <Ionicons name="chevron-forward" size={18} color={C.muted} />
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </>
          )}
          <Pressable style={[s.button, s.buttonGhost, { marginBottom: 10 }]} onPress={() => void configureNotifications(t)}>
            <Text style={s.buttonGhostText}>{t.testPushChannel}</Text>
          </Pressable>
          <Pressable style={[s.button, s.buttonRed]} onPress={() => void logout(pushToken.current).finally(onLogout)}>
            <Text style={s.buttonRedText}>{t.logout}</Text>
          </Pressable>
        </ScrollView>
      )}
      {/* Thanh tab nổi kiểu dock kính của host; chừa vùng home indicator. Nút nằm trên lớp kính (không lồng trong GlassView). */}
      <View style={[s.tabs, { bottom: Math.max(insets.bottom - 14, 10) }]}>
        <GlassFill radius={32}/>
        {([
          { key: "orders", label: t.orders, icon: "receipt" },
          { key: "messages", label: orderChatCopy(lang).title, icon: "chatbubbles" },
          { key: "revenue", label: t.revenue, icon: "bar-chart" },
          { key: "settings", label: t.settings, icon: "settings" },
        ] as const).map(item => {
          const active = tab === item.key;
          return (
            <Pressable key={item.key} accessibilityRole="tab" accessibilityState={{ selected: active }} style={({ pressed }) => [s.tab, active && s.tabActive, pressed && { transform: [{ scale: 0.92 }] }]} onPress={() => setTab(item.key)}>
              <View>
                <Ionicons name={active ? item.icon : `${item.icon}-outline`} size={22} color={active ? C.brandDeep : "#3F4A46"}/>
                {item.key === "messages" && chatUnread > 0 ? (
                  <View style={{ position: "absolute", top: -4, right: -10, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 4, backgroundColor: C.red, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: C.white }}>
                    <Text style={{ color: C.white, fontSize: 9, fontWeight: "900" }}>{chatUnread > 99 ? "99+" : chatUnread}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[s.tabText, active && s.tabOn]} numberOfLines={1}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <OrderModal
        order={selected}
        onClose={() => setSelected(null)}
        onRefresh={load}
        waitingCount={waiting.length}
        waitingIndex={selected ? Math.max(1, waiting.findIndex(x => x.requestId === selected.requestId) + 1) : 1}
        onSelectOrder={setSelected}
        onChat={order => {
          // Close the order sheet first: iOS will not present a second modal over a dismissing one.
          setSelected(null);
          setTimeout(() => setChatOrderId(order.requestId), 350);
        }}
        chatLabel={orderChatCopy(lang).start}
        t={t}
      />
      <OrderChatModal orgId={orgId} requestId={chatOrderId} lang={lang} refreshKey={chatTick} onClose={() => { chatTarget.current = null; setChatOrderId(null); }} onChanged={bumpChat}/>
      <Modal visible={Boolean(confirmAction)} transparent animationType="fade" onRequestClose={() => setConfirmAction(null)}>
        <View style={s.confirmBackdrop}>
          <View style={s.confirmCard}>
            <View style={s.confirmIcon}>
              <Ionicons name={confirmAction?.kind === "cancel" ? "alert-outline" : "checkmark-circle-outline"} size={28} color={confirmAction?.kind === "cancel" ? C.red : C.green}/>
            </View>
            <Text style={s.confirmTitle}>{confirmAction?.kind === "cancel" ? t.confirmCancelTitle : t.confirmAdvanceTitle}</Text>
            <Text style={s.confirmText}>
              {confirmAction?.kind === "cancel"
                ? t.confirmCancelDesc
                : t.confirmAdvanceDesc(confirmAction?.order.stage === "assigned" ? (t.nextAction.assigned?.label || t.serviceOrder.actions.food_delivery.accept) : (t.nextAction[confirmAction?.order.stage || "assigned"]?.label || ""))}
            </Text>
            <View style={s.confirmActions}>
              <Pressable style={s.confirmCancel} onPress={() => setConfirmAction(null)}>
                <Text style={s.confirmCancelText}>{confirmAction?.kind === "cancel" ? t.btnNo : t.btnLater}</Text>
              </Pressable>
              <Pressable
                style={[s.confirmOk, confirmAction?.kind === "cancel" && s.confirmDanger]}
                onPress={() => {
                  const pending = confirmAction;
                  setConfirmAction(null);
                  if (pending) void (pending.kind === "cancel" ? cancelOrder(pending.order) : advanceOrder(pending.order));
                }}
              >
                <Text style={s.confirmOkText}>{confirmAction?.kind === "cancel" ? t.btnCancelAction : t.btnConfirm}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <Modal visible={Boolean(successOrder)} transparent animationType="fade" onRequestClose={() => setSuccessOrder(null)}>
        <View style={s.successBackdrop}>
          <View style={s.successToast}>
            <View style={s.successBurst}><Text style={s.partyPopper}>🎉</Text></View>
            <Text style={s.successTitle}>{t.successTitle}</Text>
            <Text style={s.successText}>{successOrder?.requestCode}</Text>
          </View>
        </View>
      </Modal>
      <Modal visible={Boolean(switchedStoreName)} transparent animationType="fade" onRequestClose={() => setSwitchedStoreName(null)}>
        <View style={s.successBackdrop}>
          <View style={s.successToast}>
            <View style={[s.confirmIcon, { width: 68, height: 68, borderRadius: 34, marginBottom: 14 }]}>
              <Ionicons name="storefront" size={36} color={C.green} />
            </View>
            <Text style={s.successTitle}>{t.switchStoreSuccessTitle}</Text>
            <Text style={[s.meta, { textAlign: "center", marginTop: 8, fontSize: 15, color: C.ink }]}>
              {t.switchStoreSuccessDesc(switchedStoreName || "")}
            </Text>
            <Pressable
              style={[s.button, s.buttonGreen, { marginTop: 18, width: "100%" }]}
              onPress={() => setSwitchedStoreName(null)}
            >
              <Text style={s.buttonText}>{t.close}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      <Modal visible={storeModal} transparent animationType="slide" onRequestClose={() => setStoreModal(false)}>
        <View style={s.modalBackdrop}>
          <View style={s.modal}>
            <View style={s.modalHandle}/>
            <Text style={s.modalTitle}>{t.switchStoreTitle}</Text>
            <Text style={s.meta}>{t.switchStoreDesc}</Text>
            {organizations.map(org => (
              <Pressable key={org.id} style={s.storeRow} disabled={switchingStore} onPress={() => void switchStore(org.id)}>
                <Text style={s.storeName}>{org.name}</Text>
                {org.id === orgId ? <Text style={s.storeActive}>{t.currentStore}</Text> : <Ionicons name="chevron-forward" size={20} color={C.muted}/>}
              </Pressable>
            ))}
            <Pressable style={[s.button, s.buttonGhost, { marginTop: 18 }]} onPress={() => setStoreModal(false)}>
              <Text style={s.buttonGhostText}>{t.close}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      <Modal visible={languageModal} transparent animationType="fade" onRequestClose={() => setLanguageModal(false)}>
        <View style={s.confirmBackdrop}>
          <View style={[s.confirmCard, { paddingVertical: 22, maxWidth: 360 }]}>
            <Text style={s.confirmTitle}>{t.language}</Text>
            <Text style={s.confirmText}>{t.languageDesc}</Text>
            <View style={{ width: "100%", gap: 10, marginBottom: 18 }}>
              {LANGUAGES.map(item => (
                <Pressable
                  key={item.code}
                  style={[
                    s.languageButton,
                    { width: "100%", minHeight: 52, flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 16 },
                    lang === item.code && s.languageButtonActive
                  ]}
                  onPress={() => {
                    void onChangeLanguage(item.code);
                    setLanguageModal(false);
                  }}
                >
                  <View style={s.row}>
                    <Text style={[s.languageBadge, { marginBottom: 0, marginRight: 12, fontSize: 14 }, lang === item.code && s.languageBadgeActive]}>{item.sub}</Text>
                    <Text style={[s.languageText, { fontSize: 15 }, lang === item.code && s.languageTextActive]}>{item.label}</Text>
                  </View>
                  {lang === item.code && <Ionicons name="checkmark-circle" size={22} color={C.green}/>}
                </Pressable>
              ))}
            </View>
            <Pressable style={[s.button, s.buttonGhost, { width: "100%" }]} onPress={() => setLanguageModal(false)}>
              <Text style={s.buttonGhostText}>{t.close}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      <GreenSphereAnalysisLoader
        visible={analyticsLoading}
        title={t.analyzingTitle}
        desc={t.analyzingDesc}
        status={t.analyzingStatus}
      />
      <Modal visible={customModalVisible} transparent animationType="slide" onRequestClose={() => setCustomModalVisible(false)}>
        <View style={s.centerModalBackdrop}>
          <View style={s.centerModal}>
            <View style={s.modalHandle}/>
            <Text style={s.modalTitle}>{t.selectDateRange}</Text>

            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 14, marginBottom: 8 }}>
              {[
                {
                  label: t.d1,
                  action: () => {
                    const d = new Date().toISOString().slice(0, 10);
                    setCustomInputFrom(d);
                    setCustomInputTo(d);
                  },
                },
                {
                  label: t.d7,
                  action: () => {
                    const to = new Date().toISOString().slice(0, 10);
                    const from = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
                    setCustomInputFrom(from);
                    setCustomInputTo(to);
                  },
                },
                {
                  label: t.d30,
                  action: () => {
                    const to = new Date().toISOString().slice(0, 10);
                    const from = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
                    setCustomInputFrom(from);
                    setCustomInputTo(to);
                  },
                },
                {
                  label: t.thisMonth,
                  action: () => {
                    const now = new Date();
                    const from = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
                    const to = now.toISOString().slice(0, 10);
                    setCustomInputFrom(from);
                    setCustomInputTo(to);
                  },
                },
              ].map(preset => (
                <Pressable
                  key={preset.label}
                  style={{ backgroundColor: "#f0f5f2", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 }}
                  onPress={preset.action}
                >
                  <Text style={{ color: C.green, fontSize: 12, fontWeight: "800" }}>{preset.label}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={s.dateInputLabel}>{t.fromDate}</Text>
            <TextInput
              style={s.dateInput}
              value={customInputFrom}
              onChangeText={setCustomInputFrom}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={C.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="numbers-and-punctuation"
            />

            <Text style={s.dateInputLabel}>{t.toDate}</Text>
            <TextInput
              style={s.dateInput}
              value={customInputTo}
              onChangeText={setCustomInputTo}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={C.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="numbers-and-punctuation"
            />

            {Boolean(customError) && (
              <Text style={[s.error, { marginTop: 10 }]}>{customError}</Text>
            )}

            <View style={{ flexDirection: "row", gap: 10, marginTop: 18 }}>
              <Pressable
                style={[s.button, s.buttonGhost, { flex: 1 }]}
                onPress={() => setCustomModalVisible(false)}
              >
                <Text style={s.buttonGhostText}>{t.btnNo}</Text>
              </Pressable>
              <Pressable
                style={[s.button, s.buttonGreen, { flex: 1.5 }]}
                onPress={() => {
                  const f = customInputFrom.trim();
                  const tVal = customInputTo.trim();
                  if (!/^\d{4}-\d{2}-\d{2}$/.test(f) || !/^\d{4}-\d{2}-\d{2}$/.test(tVal) || f > tVal) {
                    setCustomError(t.invalidDateRange);
                    return;
                  }
                  setCustomError("");
                  setCustomFrom(f);
                  setCustomTo(tVal);
                  setAnalyticsPeriod("custom");
                  setCustomModalVisible(false);
                  void loadAnalytics("custom", f, tVal, true);
                }}
              >
                <Text style={s.buttonText}>{t.apply}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

/**
 * Toàn bộ app Partner sau khi có gốc (SafeAreaProvider): app độc lập (`App.tsx`) và mini app trong host
 * (`miniapp.tsx`, có `host`) cùng render component này.
 */
/** Đăng nhập Google của app Partner độc lập (App.tsx truyền vào); mini app không có, nên không kèm thư viện native. */
export type PartnerGoogle = { available: () => boolean; getIdToken: () => Promise<string | null> };

export function PartnerApp({ host, google }: { host?: PartnerHost; google?: PartnerGoogle }) {
  const [auth, setAuth] = useState<AuthState | null>();
  const [storedLang, setLang] = useState<Language>("vi");
  const [handoffError, setHandoffError] = useState("");
  const lang = host?.language ?? storedLang;
  const t = I18N[lang];
  // Gọi khi render (trước mọi effect của con): lỗi do `src/api.ts` ném ra theo đúng ngôn ngữ đang hiển thị.
  configureApi({ language: lang });
  // Qua ref: đổi ngôn ngữ không được làm `handoffLogin` đổi theo (effect lấy phiên bên dưới sẽ chạy lại).
  const loginRequired = useRef(t.zhaoxiLoginRequired);
  loginRequired.current = t.zhaoxiLoginRequired;
  const inHost = Boolean(host);
  const hostUserId = host?.userId ?? null;
  const createHandoff = host?.createHandoff ?? null;

  // Mini app: đổi phiên khách của host lấy phiên partner (backend chỉ cấp cho thành viên gian hàng).
  const handoffLogin = useCallback(async () => {
    if (!createHandoff || !hostUserId) throw new Error(loginRequired.current);
    return loginWithHandoff(await createHandoff(), await deviceId(), hostUserId);
  }, [createHandoff, hostUserId]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const stored = await loadAuth();
      if (!inHost) return stored;
      // Phiên lấy qua host chỉ dùng lại cho đúng tài khoản ZhaoXi đó; phiên đăng nhập tay thì giữ.
      if (stored && (!stored.hostUserId || stored.hostUserId === hostUserId)) return stored;
      if (stored) await logout();
      if (!createHandoff || !hostUserId) return null;
      try {
        return await handoffLogin();
      } catch (e) {
        if (alive) setHandoffError(e instanceof Error ? e.message : "");
        return null;
      }
    })().then(value => { if (alive) setAuth(value); });
    return () => { alive = false; };
    // Đổi tài khoản ở host thì hostUserId đổi: chạy lại để lấy phiên partner của tài khoản mới.
  }, [inHost, hostUserId, createHandoff, handoffLogin]);

  useEffect(() => {
    if (inHost) return;
    void AsyncStorage.getItem(LANGUAGE_STORAGE_KEY).then(saved => {
      if (isLanguage(saved)) setLang(saved);
    });
  }, [inHost]);

  const changeLanguage = useCallback(async (next: Language) => {
    setLang(next);
    await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, next);
  }, []);

  if (auth === undefined) {
    return (
      <View style={[s.login, { alignItems: "center", justifyContent: "center", gap: 14 }]}>
        <ActivityIndicator size="large" color="white"/>
        {host && <Text style={{ color: "rgba(255,255,255,0.85)", fontWeight: "800" }}>{t.openingStore}</Text>}
      </View>
    );
  }
  return auth ? (
    <Main
      auth={auth}
      onAuth={setAuth}
      // Trong host: đăng xuất gian hàng rồi đóng mini app; lần mở sau vào lại bằng tài khoản ZhaoXi.
      onLogout={() => { setHandoffError(""); setAuth(null); host?.close(); }}
      lang={lang}
      onChangeLanguage={changeLanguage}
      t={t}
      host={host}
    />
  ) : (
    <Login
      onDone={setAuth}
      lang={lang}
      onChangeLanguage={changeLanguage}
      t={t}
      host={host}
      onHandoff={createHandoff && hostUserId ? handoffLogin : undefined}
      handoffError={handoffError}
      google={host ? undefined : google}
    />
  );
}
