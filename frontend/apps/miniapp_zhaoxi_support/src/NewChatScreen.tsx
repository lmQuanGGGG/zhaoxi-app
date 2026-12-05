import { Ionicons } from "@expo/vector-icons";
import type { MiniAppBridge, MiniAppContext } from "@zhaoxi/miniapp-sdk";
import { useEffect, useMemo, useState } from "react";
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { newClientId, type Order, type SupportApi } from "./api";
import type { SupportCopy, Topic } from "./copy";
import { photoModules, pickPhoto, type PickedPhoto } from "./photos";
import { Art3D, Card, Pill, PrimaryButton, shadow } from "./ui";

const TOPICS: readonly Topic[] = ["emergency", "order", "payment", "delivery", "account", "app", "other"];
const MAX_PHOTOS = 5;

type Props = {
  api: SupportApi;
  bridge: MiniAppBridge;
  context: MiniAppContext;
  t: SupportCopy;
  topInset: number;
  prefill: { topic?: Topic; requestId?: string; subject?: string };
  onCreated: (id: string) => void;
};

export function NewChatScreen({ api, bridge, context, t, topInset, prefill, onCreated }: Props) {
  const { colors } = context.theme;
  const [topic, setTopic] = useState<Topic>(prefill.topic || (prefill.requestId ? "order" : "other"));
  const [orders, setOrders] = useState<Order[]>([]);
  const [requestId, setRequestId] = useState<string | null>(prefill.requestId || null);
  const [message, setMessage] = useState("");
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [busy, setBusy] = useState(false);
  const [canPickPhotos, setCanPickPhotos] = useState(false);
  // One id per draft: a retry after a timeout does not open a second chat.
  const clientMessageId = useMemo(() => newClientId(), []);

  useEffect(() => {
    void api.home().then((home) => setOrders(home.orders)).catch(() => undefined);
    void photoModules().then((m) => setCanPickPhotos(Boolean(m)));
  }, [api]);

  const addPhoto = async () => {
    try {
      const photo = await pickPhoto();
      if (photo) setPhotos((list) => [...list, photo].slice(0, MAX_PHOTOS));
    } catch {
      bridge.toast(t.photoFailed, "error");
    }
  };

  const submit = async () => {
    if (busy || (!message.trim() && !photos.length)) return;
    setBusy(true);
    try {
      const attachmentIds = [];
      for (const photo of photos) attachmentIds.push((await api.upload({ base64: photo.base64, width: photo.width, height: photo.height })).id);
      const created = await api.create({ topic, requestId, subject: prefill.subject, message: message.trim(), attachmentIds, clientMessageId, locale: context.locale });
      bridge.haptic("success");
      onCreated(created.thread.id);
    } catch (error) {
      bridge.haptic("error");
      bridge.toast(error instanceof Error && /TOO_LARGE/.test(error.message) ? t.photoTooLarge : t.loadFailed, "error");
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={{ paddingTop: topInset + 16, paddingHorizontal: 16, paddingBottom: 40, gap: 16 }} keyboardShouldPersistTaps="handled">
        <Text style={[styles.label, { color: colors.textSecondary }]}>{t.chooseTopic}</Text>
        <View style={styles.topics}>
          {TOPICS.map((value) => (
            <Pressable key={value} onPress={() => setTopic(value)} style={({ pressed }) => [styles.topic, shadow, { backgroundColor: topic === value ? colors.brandSoft : "#FFFFFF", opacity: pressed ? 0.85 : 1 }]}>
              <Art3D kind={value} size={40} />
              <Text style={[styles.topicText, { color: topic === value ? colors.brandDeep : colors.ink }]} numberOfLines={1}>{t.topics[value]}</Text>
              {topic === value ? <Ionicons name="checkmark-circle" size={18} color={colors.brand} style={styles.topicCheck} /> : null}
            </Pressable>
          ))}
        </View>

        {orders.length ? (
          <>
            <Text style={[styles.label, { color: colors.textSecondary }]}>{t.attachOrder}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 6, paddingHorizontal: 2 }}>
              <Pill label={t.noOrder} active={!requestId} color={colors.brand} onPress={() => setRequestId(null)} />
              {orders.map((order) => (
                <Pill key={order.id} label={`#${order.requestCode} · ${order.title}`} active={requestId === order.id} color={colors.brand} onPress={() => setRequestId(order.id)} />
              ))}
            </ScrollView>
          </>
        ) : null}

        <Card style={{ gap: 12 }}>
          <TextInput
            value={message}
            onChangeText={setMessage}
            placeholder={t.describe}
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={2000}
            style={[styles.input, { color: colors.ink }]}
            editable={!busy}
          />
          {photos.length || canPickPhotos ? (
            <View style={styles.photos}>
              {photos.map((photo) => (
                <Pressable key={photo.key} onPress={() => setPhotos((list) => list.filter((p) => p.key !== photo.key))}>
                  <Image source={{ uri: photo.uri }} style={styles.thumb} />
                  <View style={styles.remove}><Ionicons name="close" size={12} color="#fff" /></View>
                </Pressable>
              ))}
              {canPickPhotos && photos.length < MAX_PHOTOS ? (
                <Pressable onPress={addPhoto} style={[styles.thumb, styles.addPhoto, { backgroundColor: colors.brandSoft }]} accessibilityLabel={t.addPhoto}>
                  <Ionicons name="image-outline" size={24} color={colors.brandDeep} />
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </Card>

        <PrimaryButton label={busy ? t.sending : t.start} busy={busy} disabled={!message.trim() && !photos.length} color={colors.brand} onPress={submit} icon={busy ? undefined : <Ionicons name="send" size={18} color="#fff" />} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 13, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.6, marginLeft: 4 },
  topics: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  topic: { width: "31%", flexGrow: 1, alignItems: "center", gap: 6, borderRadius: 20, paddingVertical: 14, paddingHorizontal: 6 },
  topicText: { fontSize: 13, fontWeight: "800" },
  topicCheck: { position: "absolute", top: 8, right: 8 },
  input: { minHeight: 140, fontSize: 16, lineHeight: 22, textAlignVertical: "top" },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  thumb: { width: 64, height: 64, borderRadius: 14 },
  addPhoto: { alignItems: "center", justifyContent: "center" },
  remove: { position: "absolute", top: 4, right: 4, width: 18, height: 18, borderRadius: 9, backgroundColor: "rgba(15,23,42,0.6)", alignItems: "center", justifyContent: "center" },
});
