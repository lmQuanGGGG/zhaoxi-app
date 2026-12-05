import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { formatFee, formatFeeDate, platformFeeCopy, platformFeeNeedsBanner, type PlatformFeeCopy, type PlatformFeeLocale, type PlatformFeePayment, type PlatformFeeState } from "@zhaoxi/store-signup/platform-fee";
import { getPlatformFee, getPlatformFeeCheckout, startPlatformFeeCheckout } from "./api";
import type { Language } from "./i18n";
import { C } from "./styles";

const LOCALE: Record<Language, PlatformFeeLocale> = { vi: "vi-VN", en: "en-US", zh: "zh-CN", ko: "ko-KR" };
const REFRESH_MS = 10 * 60 * 1000;
/** Poll while the fee QR is open; each poll lets the backend ask PayOS (throttled there), like the order QR. */
const QR_POLL_MS = 4000;

/**
 * Platform fee of the current store, on top of the orders tab: a slim line during the free trial, a reminder
 * with the pay button in the last 7 days, the "not taking orders" reason with the pay button once overdue.
 * Exempt (older) and paid stores see nothing. `refreshKey` reloads it, e.g. when a platform fee push is opened.
 * "Pay" opens the fee's PayOS VietQR in a sheet inside the app (never PayOS's web page); the sheet polls until
 * ZhaoXi receives the money, then the banner goes away.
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

  const [payment, setPayment] = useState<PlatformFeePayment | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const pay = useCallback(async () => {
    setPaying(true);
    setMessage("");
    try {
      const result = await startPlatformFeeCheckout(organizationId);
      setState(result.fee);
      setPayment(result);
      if (result.checkout) setSheetOpen(true);
    } catch (error) {
      setMessage((error as { code?: string }).code === "PLATFORM_FEE_PAYMENT_NOT_READY" ? t.notReady : t.failed);
    } finally {
      setPaying(false);
    }
  }, [organizationId, t]);

  const onPaymentUpdate = useCallback((next: PlatformFeePayment) => {
    setPayment(next);
    setState(next.fee);
  }, []);

  // The sheet stays mounted while open, even once the fee is paid and the banner itself would hide.
  const sheet = (
    <PlatformFeeQrSheet
      visible={sheetOpen}
      organizationId={organizationId}
      payment={payment}
      locale={locale}
      t={t}
      onUpdate={onPaymentUpdate}
      onRenew={() => void pay()}
      renewing={paying}
      onClose={() => setSheetOpen(false)}
    />
  );

  if (!platformFeeNeedsBanner(state)) return sheetOpen ? sheet : null;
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
      {sheet}
    </View>
  );
}

function clock(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

type SheetProps = {
  visible: boolean;
  organizationId: string;
  payment: PlatformFeePayment | null;
  locale: PlatformFeeLocale;
  t: PlatformFeeCopy;
  onUpdate: (next: PlatformFeePayment) => void;
  onRenew: () => void;
  renewing: boolean;
  onClose: () => void;
};

/** The fee's VietQR with the bank details, a countdown and live status; money goes to ZhaoXi's PayOS account. */
function PlatformFeeQrSheet({ visible, organizationId, payment, locale, t, onUpdate, onRenew, renewing, onClose }: SheetProps) {
  const q = t.qr;
  const [now, setNow] = useState(() => Date.now());
  const update = useRef(onUpdate);
  useEffect(() => { update.current = onUpdate; }, [onUpdate]);

  const paid = payment?.fee.status === "paid" || payment?.checkout?.status === "paid";
  const checkout = payment?.checkout ?? null;
  const open = visible && !paid && checkout?.status === "pending";

  useEffect(() => {
    if (!open) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(() => {
      getPlatformFeeCheckout(organizationId).then(next => update.current(next)).catch(() => { /* keep showing the QR; the next poll retries */ });
    }, QR_POLL_MS);
    return () => { clearInterval(tick); clearInterval(poll); };
  }, [open, organizationId]);

  const left = checkout ? new Date(checkout.expiresAt).getTime() - now : 0;
  const expired = !paid && !!checkout && (checkout.status === "expired" || checkout.status === "cancelled" || checkout.status === "failed" || (checkout.status === "pending" && left <= 0));
  const rows: Array<[string, string]> = checkout ? [
    [q.bank, checkout.bankName || checkout.bankBin || ""],
    [q.accountName, checkout.accountName || ""],
    [q.accountNumber, checkout.accountNumber || ""],
    [q.amount, formatFee(checkout.amount, locale)],
    [q.content, checkout.description],
  ].filter((row): row is [string, string] => Boolean(row[1])) : [];

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={st.backdrop}>
        <View style={st.sheet}>
          <View style={st.sheetHead}>
            <Text style={st.sheetTitle}>{q.title}</Text>
            <Pressable hitSlop={10} onPress={onClose} accessibilityRole="button" accessibilityLabel="close" style={st.close}>
              <Ionicons name="close" size={22} color={C.ink}/>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
            {paid ? (
              <View style={st.paidBox}>
                <Ionicons name="checkmark-circle" size={44} color={C.green}/>
                <Text style={st.paidText}>{q.paid}</Text>
              </View>
            ) : expired ? (
              <View style={st.paidBox}>
                <Ionicons name="time" size={40} color={C.amber}/>
                <Text style={st.expiredText}>{q.expired}</Text>
                <Pressable style={({ pressed }) => [st.button, (pressed || renewing) && { opacity: 0.75 }]} disabled={renewing} onPress={onRenew}>
                  {renewing ? <ActivityIndicator color={C.white}/> : <Ionicons name="qr-code" size={18} color={C.white}/>}
                  <Text style={st.buttonText}>{q.newQr}</Text>
                </Pressable>
              </View>
            ) : checkout?.qrDataUrl ? (
              <>
                <View style={st.qrFrame}>
                  <Image source={{ uri: checkout.qrDataUrl }} style={st.qr} resizeMode="contain" accessibilityLabel={q.title}/>
                </View>
                <Text style={st.amount}>{formatFee(checkout.amount, locale)}</Text>
                <Text style={st.countdown}>{q.expires} {clock(left)}</Text>
                <View style={st.rows}>
                  {rows.map(([label, value]) => (
                    <View key={label} style={st.row}>
                      <Text style={st.rowLabel}>{label}</Text>
                      <Text style={st.rowValue} selectable>{value}</Text>
                    </View>
                  ))}
                </View>
                <Text style={st.hint}>{q.appHint}</Text>
                <View style={st.waiting}>
                  <ActivityIndicator size="small" color={C.header}/>
                  <Text style={st.waitingText}>{q.waiting}</Text>
                </View>
              </>
            ) : (
              <View style={st.paidBox}>
                <ActivityIndicator color={C.header}/>
                <Text style={st.waitingText}>{q.creating}</Text>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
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
  backdrop: { flex: 1, backgroundColor: "rgba(3,24,16,.52)", justifyContent: "flex-end" },
  sheet: { backgroundColor: C.white, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 28, maxHeight: "92%", shadowColor: "#001d12", shadowOpacity: 0.18, shadowRadius: 25, shadowOffset: { width: 0, height: -8 }, elevation: 8 },
  sheetHead: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 14 },
  sheetTitle: { flex: 1, color: C.ink, fontSize: 19, fontWeight: "900" },
  close: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: "#eef3f0" },
  qrFrame: { alignSelf: "center", padding: 12, borderRadius: 22, backgroundColor: C.white, shadowColor: "#0F172A", shadowOpacity: 0.1, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 4 },
  qr: { width: 236, height: 236 },
  amount: { color: C.header, fontSize: 24, fontWeight: "900", textAlign: "center", marginTop: 14 },
  countdown: { color: C.muted, fontSize: 13, textAlign: "center", marginTop: 4, fontVariant: ["tabular-nums"] },
  rows: { marginTop: 16, borderRadius: 18, backgroundColor: "#f5f8f6", paddingHorizontal: 14, paddingVertical: 6 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 9 },
  rowLabel: { color: C.muted, fontSize: 13 },
  rowValue: { flexShrink: 1, color: C.ink, fontSize: 14, fontWeight: "800", textAlign: "right" },
  hint: { color: C.muted, fontSize: 12.5, lineHeight: 18, marginTop: 12 },
  waiting: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 },
  waitingText: { flex: 1, color: C.header, fontSize: 13, fontWeight: "700" },
  paidBox: { alignItems: "center", gap: 12, paddingVertical: 28 },
  paidText: { color: C.green, fontSize: 16, fontWeight: "900", textAlign: "center" },
  expiredText: { color: C.ink, fontSize: 15, fontWeight: "800", textAlign: "center" },
});
