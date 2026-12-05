import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, AppState, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { formatFee, formatFeeDate, platformFeeCopy, platformFeeNeedsBanner, type PlatformFeeLocale, type PlatformFeeState } from "@zhaoxi/store-signup/platform-fee";
import { getPlatformFee, startPlatformFeeCheckout } from "./api";
import type { Language } from "./i18n";
import { C } from "./styles";

const LOCALE: Record<Language, PlatformFeeLocale> = { vi: "vi-VN", en: "en-US", zh: "zh-CN", ko: "ko-KR" };
const REFRESH_MS = 10 * 60 * 1000;

/**
 * Platform fee of the current store, on top of the orders tab: a slim line during the free trial, a reminder
 * with the pay button in the last 7 days, the "not taking orders" reason with the pay button once overdue.
 * Exempt (older) and paid stores see nothing. `refreshKey` reloads it, e.g. when a platform fee push is opened.
 */
export function PlatformFeeBanner({ organizationId, lang, refreshKey = 0 }: { organizationId: string; lang: Language; refreshKey?: number }) {
  const locale = LOCALE[lang] ?? "vi-VN";
  const t = platformFeeCopy[locale];
  const [state, setState] = useState<PlatformFeeState | null>(null);
  const [paying, setPaying] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      setState(await getPlatformFee(organizationId));
    } catch {
      // Older backend (no route) or a network blip: keep what is shown.
    }
  }, [organizationId]);

  useEffect(() => {
    setState(null);
    setMessage("");
  }, [organizationId]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    const subscription = AppState.addEventListener("change", next => { if (next === "active") void load(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [load, refreshKey]);

  const pay = useCallback(async () => {
    setPaying(true);
    setMessage("");
    try {
      const result = await startPlatformFeeCheckout(organizationId);
      if (result.checkoutUrl) await Linking.openURL(result.checkoutUrl);
      if (result.state) setState(result.state);
    } catch (error) {
      setMessage((error as { code?: string }).code === "PLATFORM_FEE_PAYMENT_NOT_READY" ? t.notReady : t.failed);
    } finally {
      setPaying(false);
    }
  }, [organizationId, t]);

  if (!platformFeeNeedsBanner(state)) return null;
  const amount = formatFee(state.amountDue ?? state.feeAmount, locale);
  const endsOn = formatFeeDate(state.trialEndsAt, locale);

  if (state.status === "trial") {
    return (
      <View style={st.trial} accessibilityRole="text">
        <Ionicons name="gift" size={16} color={C.header}/>
        <Text style={st.trialText} numberOfLines={2}>
          {t.trial(state.daysLeft ?? 0)}{endsOn ? <Text style={st.trialDate}> · {t.endsOn(endsOn)}</Text> : null}
        </Text>
      </View>
    );
  }

  const overdue = state.status === "overdue";
  return (
    <View style={[st.card, overdue ? st.cardOverdue : st.cardDue]} accessibilityRole="alert">
      <View style={st.head}>
        <View style={[st.icon, { backgroundColor: overdue ? "#fde4e4" : "#fff0d6" }]}>
          <Ionicons name={overdue ? "pause-circle" : "hourglass"} size={24} color={overdue ? C.red : C.amber}/>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[st.title, { color: overdue ? C.red : C.amber }]}>{overdue ? t.overdueTitle : t.dueSoonTitle(state.daysLeft ?? 0)}</Text>
          <Text style={st.body}>{overdue ? t.overdueBody(amount) : t.dueSoonBody(amount)}</Text>
          {endsOn ? <Text style={st.date}>{t.endsOn(endsOn)}</Text> : null}
        </View>
      </View>
      <Pressable style={({ pressed }) => [st.button, (pressed || paying) && { opacity: 0.75 }]} disabled={paying} onPress={() => void pay()}>
        {paying ? <ActivityIndicator color={C.white}/> : <Ionicons name="card" size={18} color={C.white}/>}
        <Text style={st.buttonText}>{paying ? t.paying : t.pay(amount)}</Text>
      </Pressable>
      {message ? <Text style={st.message}>{message}</Text> : null}
    </View>
  );
}

const st = StyleSheet.create({
  trial: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "rgba(225,245,246,0.95)", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9, marginBottom: 14, shadowColor: C.header, shadowOpacity: 0.07, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 1 },
  trialText: { flex: 1, color: C.header, fontSize: 13, fontWeight: "800" },
  trialDate: { color: C.muted, fontWeight: "600" },
  card: { borderRadius: 22, padding: 16, marginBottom: 16, gap: 12, shadowColor: "#0F172A", shadowOpacity: 0.09, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 3 },
  cardDue: { backgroundColor: "#fffaf0" },
  cardOverdue: { backgroundColor: "#fff5f5" },
  head: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  icon: { width: 44, height: 44, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 16, fontWeight: "900" },
  body: { color: C.ink, fontSize: 13.5, lineHeight: 19, marginTop: 4 },
  date: { color: C.muted, fontSize: 12, marginTop: 4 },
  button: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: C.header, borderRadius: 16, minHeight: 48, paddingHorizontal: 16, shadowColor: C.header, shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 3 },
  buttonText: { color: C.white, fontSize: 15, fontWeight: "900" },
  message: { color: C.muted, fontSize: 12.5, lineHeight: 18 },
});
