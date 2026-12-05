import { Ionicons } from "@expo/vector-icons";
import type { MiniAppBridge, MiniAppContext } from "@zhaoxi/miniapp-sdk";
import { LinearGradient } from "expo-linear-gradient";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, AppState, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import type { GroupLink, Home, SupportApi, ThreadSummary } from "./api";
import { timeLabel, type SupportCopy } from "./copy";
import { Art3D, Badge, Card, PrimaryButton, shadow, type ArtKind } from "./ui";

const POLL_MS = 15_000;

type Props = { api: SupportApi; bridge: MiniAppBridge; context: MiniAppContext; t: SupportCopy; topInset: number; pulse: number; onOpen: (id: string) => void; onNew: () => void };

export function HomeScreen({ api, bridge, context, t, topInset, pulse, onOpen, onNew }: Props) {
  const { colors } = context.theme;
  const [home, setHome] = useState<Home | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setHome(await api.home());
      setError(false);
    } catch {
      setError(true);
    }
  }, [api]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), POLL_MS);
    const sub = AppState.addEventListener("change", (state) => state === "active" && void load());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [load, pulse]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const zalo = home?.settings.zalo;
  const openZalo = () => zalo && void bridge.openUrl(zalo.url).catch(() => bridge.toast(zalo.display, "info"));

  return (
    <ScrollView
      contentContainerStyle={{ paddingTop: topInset, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} progressViewOffset={topInset} tintColor={colors.brand} />}
    >
      <LinearGradient colors={[colors.header, colors.bgSoft]} style={styles.hero}>
        <Art3D kind="chat" size={64} />
        <View style={{ flex: 1 }}>
          <Text style={styles.heroTitle}>{t.title}</Text>
          <Text style={styles.heroSubtitle}>{t.subtitle}</Text>
        </View>
      </LinearGradient>

      <View style={styles.section}>
        {home && !home.settings.chatEnabled ? (
          <Card><Text style={{ color: colors.textSecondary, fontSize: 15 }}>{t.disabled}</Text></Card>
        ) : (
          <PrimaryButton label={t.newChat} color={colors.brand} onPress={onNew} icon={<Ionicons name="create-outline" size={20} color="#fff" />} />
        )}

        {zalo?.enabled ? (
          <Card onPress={openZalo} style={styles.zaloCard}>
            <Art3D kind="zalo" size={46} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: colors.ink }]}>{t.zaloCardTitle}</Text>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>{t.zaloCardBody(zalo.display)}</Text>
            </View>
            <View style={styles.zaloButton}><Text style={styles.zaloButtonText}>{t.openZalo}</Text></View>
          </Card>
        ) : null}

        {home?.settings.groupLinks?.length ? (
          <GroupsCard links={home.settings.groupLinks} t={t} context={context} onOpen={(link) => void bridge.openUrl(link.url).catch(() => bridge.toast(link.url, "info"))} />
        ) : null}

        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t.history}</Text>
        {!home && !error ? <ActivityIndicator color={colors.brand} style={{ marginTop: 24 }} /> : null}
        {error && !home ? (
          <Card style={{ gap: 12 }}>
            <Text style={{ color: colors.textSecondary }}>{t.loadFailed}</Text>
            <PrimaryButton label={t.retry} color={colors.brand} onPress={() => void load()} />
          </Card>
        ) : null}
        {home && !home.threads.length ? <Card><Text style={{ color: colors.textSecondary, lineHeight: 20 }}>{t.empty}</Text></Card> : null}
        {home?.threads.map((thread) => <ThreadRow key={thread.id} thread={thread} t={t} context={context} onPress={() => onOpen(thread.id)} />)}

        <View style={styles.links}>
          <LinkButton icon="help-buoy-outline" label={t.help} color={colors.ink} onPress={() => bridge.openHostRoute("/help")} />
          <LinkButton icon="medkit-outline" label={t.emergency} color={colors.danger} onPress={() => bridge.openHostRoute("/emergency")} />
        </View>
      </View>
    </ScrollView>
  );
}

const GROUP_COLOR: Record<GroupLink["kind"], string> = { zalo: "#0068FF", telegram: "#229ED9", other: "#6650D4" };
const GROUP_ART: Record<GroupLink["kind"], ArtKind> = { zalo: "zalo", telegram: "telegram", other: "group" };

/** "Tham gia nhóm hỗ trợ": one brand-coloured button per group link the admin enabled. */
function GroupsCard({ links, t, context, onOpen }: { links: GroupLink[]; t: SupportCopy; context: MiniAppContext; onOpen: (link: GroupLink) => void }) {
  const { colors } = context.theme;
  return (
    <Card style={{ gap: 12 }}>
      <View style={styles.groupsHead}>
        <Art3D kind="group" size={46} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.cardTitle, { color: colors.ink }]}>{t.groupsTitle}</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>{t.groupsBody}</Text>
        </View>
      </View>
      {links.map((link) => {
        const label = link.label || t.groupDefault[link.kind];
        return (
          <Pressable
            key={link.id}
            accessibilityRole="link"
            accessibilityLabel={`${t.joinGroup}: ${label}`}
            onPress={() => onOpen(link)}
            style={({ pressed }) => [styles.groupButton, shadow, { backgroundColor: GROUP_COLOR[link.kind], opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.985 : 1 }] }]}
          >
            <View style={styles.groupIcon}><Art3D kind={GROUP_ART[link.kind]} size={26} /></View>
            <Text style={styles.groupLabel} numberOfLines={1}>{label}</Text>
            <Text style={styles.groupJoin}>{t.joinGroup}</Text>
            <Ionicons name="chevron-forward" size={16} color="#FFFFFF" />
          </Pressable>
        );
      })}
    </Card>
  );
}

function ThreadRow({ thread, t, context, onPress }: { thread: ThreadSummary; t: SupportCopy; context: MiniAppContext; onPress: () => void }) {
  const { colors } = context.theme;
  const state = thread.status === "resolved" ? { label: t.closed, color: colors.textMuted, bg: "#F1F5F9" }
    : thread.awaitingReplySince ? { label: t.waitingShort, color: "#B45309", bg: "#FEF3C7" }
    : { label: t.answered, color: colors.brandDeep, bg: colors.brandSoft };
  return (
    <Card onPress={onPress} style={styles.row}>
      <Art3D kind={thread.topic} size={44} />
      <View style={{ flex: 1, gap: 3 }}>
        <View style={styles.rowTop}>
          <Text style={[styles.cardTitle, { color: colors.ink, flex: 1 }]} numberOfLines={1}>{thread.subject}</Text>
          <Text style={[styles.time, { color: colors.textMuted }]}>{timeLabel(thread.lastMessageAt, context.locale, t)}</Text>
        </View>
        <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={2}>{thread.lastMessage}</Text>
        <View style={styles.rowTop}>
          <View style={[styles.chip, { backgroundColor: state.bg }]}><Text style={[styles.chipText, { color: state.color }]}>{state.label}</Text></View>
          {thread.request ? <Text style={[styles.time, { color: colors.textMuted }]} numberOfLines={1}>#{thread.request.requestCode}</Text> : null}
          <View style={{ flex: 1 }} />
          <Badge count={thread.unreadCount} />
        </View>
      </View>
    </Card>
  );
}

function LinkButton({ icon, label, color, onPress }: { icon: "help-buoy-outline" | "medkit-outline"; label: string; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.link, shadow, { opacity: pressed ? 0.85 : 1 }]}>
      <Ionicons name={icon} size={18} color={color} />
      <Text style={[styles.linkText, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 26 },
  heroTitle: { color: "#FFFFFF", fontSize: 24, fontWeight: "900" },
  heroSubtitle: { color: "rgba(255,255,255,0.88)", fontSize: 14, marginTop: 4 },
  section: { paddingHorizontal: 16, gap: 12, marginTop: -8 },
  sectionTitle: { fontSize: 13, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.6, marginTop: 10, marginLeft: 4 },
  zaloCard: { flexDirection: "row", alignItems: "center", gap: 12 },
  zaloButton: { backgroundColor: "#0068FF", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  zaloButtonText: { color: "#FFFFFF", fontWeight: "800", fontSize: 13 },
  groupsHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  groupButton: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 18, paddingVertical: 10, paddingLeft: 10, paddingRight: 14 },
  groupIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  groupLabel: { flex: 1, color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  groupJoin: { color: "rgba(255,255,255,0.9)", fontSize: 13, fontWeight: "700" },
  cardTitle: { fontSize: 15, fontWeight: "800" },
  meta: { fontSize: 13, lineHeight: 18 },
  row: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  rowTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  time: { fontSize: 12 },
  chip: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  chipText: { fontSize: 11, fontWeight: "800" },
  links: { flexDirection: "row", gap: 10, marginTop: 8 },
  link: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "#FFFFFF", borderRadius: 18, paddingVertical: 12 },
  linkText: { fontWeight: "700", fontSize: 14 },
});
