import { FlashList } from "@shopify/flash-list";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { getThreads } from "../../src/api/endpoints";
import type { ThreadKind } from "../../src/api/types";
import { CenterChip, CenterEmpty, SoftButton, TextLink } from "../../src/components/center";
import { TAB_BAR_SPACE } from "../../src/constants";
import { relativeTime } from "../../src/format";
import { usePullRefresh, useSession } from "../../src/hooks";
import { useI18n } from "../../src/i18n";
import { useSupportMiniApp } from "../../src/miniapps/support";
import { keys } from "../../src/query";
import { colors, shadow } from "../../src/theme";
import { Art3D, Badge, Header, PressableScale, Screen, ServiceIcon, SkeletonList } from "../../src/ui";

const copy = {
  "vi-VN": { title: "Trung tâm tin nhắn", search: "Trung tâm tin nhắn…", empty: "Chưa có hội thoại", help: "Trung tâm trợ giúp", create: "Tạo hội thoại hỗ trợ", notify: "Trung tâm thông báo", payment: "Hỗ trợ thanh toán", support: "Hỗ trợ ZhaoXi" },
  "en-US": { title: "Message Center", search: "Message Center…", empty: "No conversations yet", help: "Help center", create: "Start a support chat", notify: "Notification Center", payment: "Payment support", support: "ZhaoXi Support" },
  "zh-CN": { title: "消息中心", search: "消息中心…", empty: "暂无会话", help: "帮助中心", create: "创建客服会话", notify: "通知中心", payment: "支付支持", support: "赵喜客服" },
  "zh-TW": { title: "消息中心", search: "消息中心…", empty: "暫無對話", help: "幫助中心", create: "建立客服對話", notify: "通知中心", payment: "支付支援", support: "趙喜客服" },
  "ko-KR": { title: "메시지 센터", search: "메시지 센터…", empty: "대화가 없어요", help: "도움말 센터", create: "상담 채팅 시작", notify: "알림 센터", payment: "결제 지원", support: "ZhaoXi 고객센터" },
} as const;

const tabs: Array<"all" | ThreadKind> = ["all", "order", "housing", "travel", "payment", "support"];

export default function MessagesScreen() {
  const { t, locale } = useI18n();
  const c = copy[locale];
  const { userId } = useSession();
  const [filter, setFilter] = useState<"all" | ThreadKind>("all");
  const [query, setQuery] = useState("");
  const threads = useQuery({ queryKey: keys.threads(locale, userId), queryFn: () => getThreads(locale), enabled: Boolean(userId), refetchInterval: 20_000 });
  const pull = usePullRefresh(threads.refetch);
  // Support chats open in the "Hỗ trợ ZhaoXi" mini app once it is published; the native chat until then.
  const support = useSupportMiniApp();
  const open = (item: { id: string; kind: ThreadKind }) =>
    router.push(item.kind === "support" && support.available ? support.href({ thread: item.id.replace(/^support:/, "") }) as never : `/chat/${encodeURIComponent(item.id)}`);
  const label = (kind: "all" | ThreadKind) => (kind === "all" ? t.notifications.all : kind === "payment" ? c.payment : kind === "support" ? c.support : kind === "order" ? t.messages.order : t.messages[kind]);
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (threads.data?.threads || []).filter((x) => (filter === "all" || x.kind === filter) && (!needle || `${x.title} ${x.lastMessage}`.toLowerCase().includes(needle)));
  }, [threads.data, filter, query]);

  return (
    <Screen tab>
      <FlashList
        data={visible}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} tintColor={colors.brand} />}
        contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE }}
        ListHeaderComponent={
          <View>
            <Header back={false} title={c.title} subtitle={`${threads.data?.summary.unread || 0} ${t.notifications.unread}`} />
            <View style={{ paddingHorizontal: 14, gap: 10, paddingTop: 4 }}>
              <View style={styles.search}>
                <Art3D kind="search" size={16} />
                <TextInput value={query} onChangeText={setQuery} placeholder={c.search} placeholderTextColor="#94A3B8" style={styles.searchInput} />
              </View>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 14, paddingVertical: 10 }}>
              {tabs.map((key) => <CenterChip key={key} label={label(key)} active={filter === key} onPress={() => setFilter(key)} />)}
            </ScrollView>
            <View style={styles.toolbar}>
              <TextLink label={c.help} onPress={() => router.push("/help")} />
              <SoftButton dark icon="plus" label={c.create} onPress={() => router.push("/support")} />
            </View>
          </View>
        }
        ListEmptyComponent={<View style={{ paddingHorizontal: 14 }}>{threads.isPending ? <SkeletonList count={4} image={false} /> : <CenterEmpty title={c.empty} />}</View>}
        renderItem={({ item, index }) => (
          <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 20).duration(200)} style={{ paddingHorizontal: 14, paddingBottom: 7 }}>
            <PressableScale scaleTo={0.985} onPress={() => open(item)} style={[styles.thread, shadow("card")]}>
              {item.kind === "support" ? <View style={styles.supportAvatar}><Text style={styles.supportGlyph}>喜</Text></View> : <ServiceIcon code={item.kind === "order" ? item.moduleCode : item.kind} size={40} />}
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text style={styles.meta}>{label(item.kind)}{item.subtitle ? ` · ${item.subtitle}` : ""} · {item.lastMessageAt ? relativeTime(item.lastMessageAt, locale) : ""}</Text>
                <Text style={styles.threadTitle} numberOfLines={1}>{item.title}</Text>
                <Text style={[styles.meta, item.unreadCount > 0 && { color: colors.text, fontWeight: "700" }]} numberOfLines={1}>{item.lastMessage}</Text>
              </View>
              <Badge value={item.unreadCount} />
            </PressableScale>
          </Animated.View>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: "row", alignItems: "center", gap: 8, height: 46, paddingHorizontal: 12, borderRadius: 14, backgroundColor: "#F1F4F2" },
  searchInput: { flex: 1, fontSize: 15, color: colors.text, backgroundColor: "#F8FAF9", borderRadius: 6, paddingHorizontal: 6, height: 32 },
  toolbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingBottom: 12 },
  thread: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 12, backgroundColor: colors.white, ...shadow("card") },
  meta: { fontSize: 11, color: colors.textSecondary },
  supportAvatar: { width: 40, height: 40, borderRadius: 12, backgroundColor: "#DDEFE6", alignItems: "center", justifyContent: "center" },
  supportGlyph: { fontSize: 17, fontWeight: "800", color: colors.brandDeep },
  threadTitle: { fontSize: 13.5, fontWeight: "700", color: colors.text },
});
