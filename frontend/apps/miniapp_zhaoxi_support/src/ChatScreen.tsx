import { Ionicons } from "@expo/vector-icons";
import type { MiniAppBridge, MiniAppContext } from "@zhaoxi/miniapp-sdk";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { newClientId, type Message, type SupportApi, type ThreadView } from "./api";
import { timeLabel, type SupportCopy } from "./copy";
import { photoModules, pickPhoto, type PickedPhoto } from "./photos";
import { Art3D, Card, Glass, PrimaryButton } from "./ui";

// Near real time: the chat polls every 4 s while open and on foreground; a push refreshes it at once.
const POLL_MS = 4_000;

type Local = { clientMessageId: string; body: string; photos: PickedPhoto[]; state: "pending" | "failed"; createdAt: string };
type Props = { id: string; api: SupportApi; bridge: MiniAppBridge; context: MiniAppContext; t: SupportCopy; topInset: number; pulse: number };

export function ChatScreen({ id, api, bridge, context, t, topInset, pulse }: Props) {
  const { colors } = context.theme;
  const [view, setView] = useState<ThreadView | null>(null);
  const [error, setError] = useState(false);
  const [draft, setDraft] = useState("");
  const [locals, setLocals] = useState<Local[]>([]);
  const [token, setToken] = useState<string | null>(null);
  const [canPickPhotos, setCanPickPhotos] = useState(false);
  const scroll = useRef<ScrollView>(null);
  const lastStaffMessage = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await api.thread(id);
      setView(next);
      setError(false);
      // Drop optimistic copies the server now has.
      setLocals((list) => list.filter((local) => !next.messages.some((m) => m.clientMessageId === local.clientMessageId)));
      const lastIncoming = [...next.messages].reverse().find((m) => m.senderRole !== "customer");
      if (next.thread.unreadCount > 0 || (lastIncoming && lastIncoming.id !== lastStaffMessage.current)) {
        lastStaffMessage.current = lastIncoming?.id ?? null;
        if (next.thread.unreadCount > 0) void api.read(id).catch(() => undefined);
      }
    } catch {
      setError(true);
    }
  }, [api, id]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), POLL_MS);
    const sub = AppState.addEventListener("change", (state) => state === "active" && void load());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [load, pulse]);

  useEffect(() => {
    // Photos are served with the host session; the token is refreshed by the host, so ask again on each open.
    void bridge.getAccessToken().then(setToken).catch(() => setToken(null));
    void photoModules().then((m) => setCanPickPhotos(Boolean(m)));
  }, [bridge]);

  const count = (view?.messages.length ?? 0) + locals.length;
  useEffect(() => {
    const timer = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 60);
    return () => clearTimeout(timer);
  }, [count]);

  const deliver = async (local: Local) => {
    setLocals((list) => list.map((l) => (l.clientMessageId === local.clientMessageId ? { ...l, state: "pending" } : l)));
    try {
      const attachmentIds = [];
      for (const photo of local.photos) attachmentIds.push((await api.upload({ base64: photo.base64, width: photo.width, height: photo.height })).id);
      await api.send(id, { message: local.body, attachmentIds, clientMessageId: local.clientMessageId });
      bridge.haptic("light");
      await load();
    } catch {
      bridge.haptic("error");
      setLocals((list) => list.map((l) => (l.clientMessageId === local.clientMessageId ? { ...l, state: "failed" } : l)));
    }
  };

  const send = (photos: PickedPhoto[] = []) => {
    const body = draft.trim();
    if (!body && !photos.length) return;
    const local: Local = { clientMessageId: newClientId(), body, photos, state: "pending", createdAt: new Date().toISOString() };
    setDraft("");
    setLocals((list) => [...list, local]);
    void deliver(local);
  };

  const attach = async () => {
    try {
      const photo = await pickPhoto();
      if (photo) send([photo]);
    } catch {
      bridge.toast(t.photoFailed, "error");
    }
  };

  const openZalo = (url: string) => void bridge.openUrl(url).catch(() => bridge.toast(url, "info"));

  if (!view) {
    return (
      <View style={[styles.center, { paddingTop: topInset + 40 }]}>
        {error ? (
          <Card style={{ gap: 12, width: "100%" }}>
            <Text style={{ color: colors.textSecondary }}>{t.loadFailed}</Text>
            <PrimaryButton label={t.retry} color={colors.brand} onPress={() => void load()} />
          </Card>
        ) : <ActivityIndicator color={colors.brand} />}
      </View>
    );
  }

  const { thread, settings } = view;
  const closed = thread.status === "resolved";
  const waiting = !closed && thread.awaitingReplySince && !thread.zaloFallbackSentAt && settings.zalo.enabled;
  const lastCustomer = [...view.messages].reverse().find((m) => m.senderRole === "customer");

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView ref={scroll} contentContainerStyle={{ paddingTop: topInset + 12, paddingHorizontal: 14, paddingBottom: 16, gap: 10 }} keyboardShouldPersistTaps="handled">
        <Card style={styles.threadCard}>
          <Art3D kind={thread.topic} size={40} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.threadTitle, { color: colors.ink }]} numberOfLines={2}>{thread.subject}</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={1}>
              {[t.topics[thread.topic], thread.request ? `#${thread.request.requestCode}` : "", thread.assignedAgent?.name ? t.assigned(thread.assignedAgent.name) : ""].filter(Boolean).join(" · ")}
            </Text>
          </View>
        </Card>

        {view.messages.map((message) => (
          <Bubble key={message.id} message={message} t={t} context={context} token={token} showStatus={message.id === lastCustomer?.id} onZalo={openZalo} />
        ))}
        {locals.map((local) => (
          <Pressable key={local.clientMessageId} disabled={local.state !== "failed"} onPress={() => void deliver(local)} style={[styles.bubble, styles.mine, { backgroundColor: colors.brand, opacity: local.state === "failed" ? 0.7 : 0.85 }]}>
            {local.photos.map((photo) => <Image key={photo.key} source={{ uri: photo.uri }} style={styles.photo} />)}
            {local.body ? <Text style={styles.mineText}>{local.body}</Text> : null}
            <Text style={styles.mineMeta}>{local.state === "failed" ? t.failed : `${t.pending}…`}</Text>
          </Pressable>
        ))}

        {waiting ? (
          <Glass style={styles.notice} tint="rgba(254,243,199,0.85)">
            <Ionicons name="time-outline" size={18} color="#B45309" />
            <Text style={styles.noticeText}>{t.waiting(settings.zalo.minutes)}</Text>
          </Glass>
        ) : null}
        {closed ? (
          <Glass style={styles.notice}>
            <Ionicons name="checkmark-done-circle-outline" size={18} color={colors.textSecondary} />
            <Text style={[styles.noticeText, { color: colors.textSecondary }]}>{t.reopenHint}</Text>
          </Glass>
        ) : null}
      </ScrollView>

      {settings.chatEnabled ? (
        <Glass style={styles.composer}>
          {canPickPhotos ? (
            <Pressable onPress={attach} hitSlop={8} accessibilityLabel={t.addPhoto} style={styles.iconButton}>
              <Ionicons name="image-outline" size={24} color={colors.brandDeep} />
            </Pressable>
          ) : null}
          <TextInput value={draft} onChangeText={setDraft} placeholder={t.message} placeholderTextColor={colors.textMuted} multiline maxLength={2000} style={[styles.input, { color: colors.ink }]} />
          <Pressable onPress={() => send()} disabled={!draft.trim()} accessibilityLabel={t.send} style={[styles.sendButton, { backgroundColor: draft.trim() ? colors.brand : "#CBD5E1" }]}>
            <Ionicons name="arrow-up" size={20} color="#fff" />
          </Pressable>
        </Glass>
      ) : (
        <Glass style={styles.composer}>
          <Text style={[styles.meta, { flex: 1, color: colors.textSecondary }]}>{t.disabled}</Text>
          <Pressable onPress={() => openZalo(settings.zalo.url)} style={styles.zaloButton}><Text style={styles.zaloButtonText}>{t.openZalo}</Text></Pressable>
        </Glass>
      )}
    </KeyboardAvoidingView>
  );
}

function Bubble({ message, t, context, token, showStatus, onZalo }: { message: Message; t: SupportCopy; context: MiniAppContext; token: string | null; showStatus: boolean; onZalo: (url: string) => void }) {
  const { colors } = context.theme;
  const time = timeLabel(message.createdAt, context.locale, t);
  const photos = message.attachments.map((photo) => (
    <Image
      key={photo.id}
      source={{ uri: `${context.host.apiUrl}${photo.url}`, headers: token ? { Authorization: `Bearer ${token}` } : undefined }}
      style={[styles.photo, photo.width && photo.height ? { aspectRatio: photo.width / photo.height } : null]}
      resizeMode="cover"
    />
  ));

  if (message.kind === "zalo_fallback" && message.zalo) {
    const zalo = message.zalo;
    return (
      <Card style={styles.zaloCard}>
        <View style={styles.zaloHead}>
          <Art3D kind="zalo" size={44} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.threadTitle, { color: colors.ink }]}>{t.zaloFallbackTitle}</Text>
            <Text style={[styles.meta, { color: colors.textMuted }]}>{time}</Text>
          </View>
        </View>
        <Text style={[styles.body, { color: colors.ink }]}>{t.zaloFallbackBody(zalo.display, zalo.minutes)}</Text>
        <Pressable onPress={() => onZalo(zalo.url)} style={({ pressed }) => [styles.zaloCta, { opacity: pressed ? 0.85 : 1 }]}>
          <Ionicons name="chatbubble-ellipses" size={18} color="#fff" />
          <Text style={styles.zaloCtaText}>{t.openZalo} · {zalo.display}</Text>
        </Pressable>
      </Card>
    );
  }

  if (message.senderRole === "customer") {
    return (
      <View style={[styles.bubble, styles.mine, { backgroundColor: colors.brand }]}>
        {photos}
        {message.body ? <Text style={styles.mineText}>{message.body}</Text> : null}
        <Text style={styles.mineMeta}>
          {time}
          {showStatus ? ` · ${message.status === "seen" ? t.seen : t.sent}` : ""}
          {showStatus ? <Ionicons name={message.status === "seen" ? "checkmark-done" : "checkmark"} size={12} color="rgba(255,255,255,0.9)" /> : null}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.theirsRow}>
      <View style={[styles.avatar, { backgroundColor: colors.brandSoft }]}><Art3D kind="chat" size={24} /></View>
      <View style={[styles.bubble, styles.theirs]}>
        <Text style={[styles.sender, { color: colors.brandDeep }]}>{message.senderName || (message.senderRole === "system" ? t.system : t.staff)}</Text>
        {photos}
        {message.body ? <Text style={[styles.body, { color: colors.ink }]}>{message.body}</Text> : null}
        <Text style={[styles.meta, { color: colors.textMuted }]}>{time}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", paddingHorizontal: 20 },
  threadCard: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 6 },
  threadTitle: { fontSize: 15, fontWeight: "800" },
  meta: { fontSize: 12, marginTop: 2 },
  body: { fontSize: 15, lineHeight: 21 },
  bubble: { maxWidth: "82%", borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, gap: 6 },
  mine: { alignSelf: "flex-end", borderBottomRightRadius: 6 },
  mineText: { color: "#FFFFFF", fontSize: 15, lineHeight: 21 },
  mineMeta: { color: "rgba(255,255,255,0.85)", fontSize: 11, alignSelf: "flex-end" },
  theirsRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  theirs: { backgroundColor: "#FFFFFF", borderBottomLeftRadius: 6, shadowColor: "#0F172A", shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  avatar: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  sender: { fontSize: 12, fontWeight: "800" },
  photo: { width: 200, height: 200, borderRadius: 14, backgroundColor: "rgba(15,23,42,0.06)" },
  zaloCard: { gap: 10 },
  zaloHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  zaloCta: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: "#0068FF", borderRadius: 999, paddingVertical: 12 },
  zaloCtaText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
  notice: { flexDirection: "row", gap: 8, alignItems: "flex-start", borderRadius: 18, padding: 12, marginTop: 4 },
  noticeText: { flex: 1, color: "#92400E", fontSize: 13, lineHeight: 18 },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: 12, paddingTop: 10, paddingBottom: Platform.OS === "ios" ? 28 : 12 },
  iconButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  input: { flex: 1, minHeight: 40, maxHeight: 120, backgroundColor: "rgba(255,255,255,0.9)", borderRadius: 20, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, fontSize: 15 },
  sendButton: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  zaloButton: { backgroundColor: "#0068FF", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 },
  zaloButtonText: { color: "#FFFFFF", fontWeight: "800" },
});
