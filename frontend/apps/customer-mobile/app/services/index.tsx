import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, { FadeInDown, LinearTransition } from "react-native-reanimated";
import { getModules } from "../../src/api/endpoints";
import { TAB_BAR_SPACE } from "../../src/constants";
import { useI18n } from "../../src/i18n";
import { openModule, resolveModules, type ServiceGroup } from "../../src/modules";
import { useMiniAppAccess } from "../../src/miniapps/access";
import { PARTNER_MINIAPP_ID, findMiniApp, miniAppRegistry } from "../../src/miniapps/registry";
import { keys } from "../../src/query";
import { colors, shadow } from "../../src/theme";
import { Art3D, Chip, Header, PressableScale, Screen, ServiceBadge, ZxIcon, type ZxIconName } from "../../src/ui";
import { SoftGlow } from "../../src/ui/service-icons";

const groups: Array<{ key: "all" | ServiceGroup; icon: ZxIconName }> = [
  { key: "all", icon: "services" },
  { key: "life", icon: "home" },
  { key: "food", icon: "food" },
  { key: "housing", icon: "housing" },
  { key: "travel", icon: "travel" },
  { key: "transport", icon: "car" },
  { key: "community", icon: "community" },
  { key: "finance", icon: "payment" },
  { key: "support", icon: "support" },
];

const copy = {
  "vi-VN": { title: "Trung tâm dịch vụ", subtitle: "Chọn nhóm và tìm dịch vụ phù hợp.", search: "Trung tâm dịch vụ…" },
  "en-US": { title: "Service center", subtitle: "Choose a group and find the right service.", search: "Service center…" },
  "zh-CN": { title: "服务中心", subtitle: "选择分类，找到合适的服务。", search: "服务中心…" },
  "zh-TW": { title: "服務中心", subtitle: "選擇分類，找到合適的服務。", search: "服務中心…" },
  "ko-KR": { title: "서비스 센터", subtitle: "카테고리를 고르고 알맞은 서비스를 찾아보세요.", search: "서비스 센터…" },
} as const;

export default function ServicesHub() {
  const { t, locale } = useI18n();
  const c = copy[locale];
  const [group, setGroup] = useState<"all" | ServiceGroup>("all");
  const [query, setQuery] = useState("");
  const modules = useQuery({ queryKey: keys.modules(locale), queryFn: () => getModules(locale), staleTime: 5 * 60_000 });
  const items = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return resolveModules(modules.data, locale).filter((item) => (group === "all" || item.group === group) && (!needle || `${item.name} ${item.description}`.toLowerCase().includes(needle)));
  }, [modules.data, locale, group, query]);
  // Other mini apps this account may open sit with the services. Partner is not listed here: the
  // "Gian hàng" module tile opens it for store members and partner sign-up for everyone else (app/store.tsx).
  const { canOpen } = useMiniAppAccess();
  const needle = query.trim().toLowerCase();
  // Store owners: "Gian hàng" opens their store, so opening another one gets its own card (partner sign-up).
  const partnerEntry = findMiniApp(PARTNER_MINIAPP_ID);
  const newStore = { "vi-VN": { title: "Đăng ký gian hàng mới", desc: "Mở thêm một gian hàng bằng tài khoản này" }, "en-US": { title: "Open another store", desc: "Add a new store to this account" }, "zh-CN": { title: "开通新店铺", desc: "用此账号再开一家店铺" }, "zh-TW": { title: "開通新店鋪", desc: "用此帳號再開一家店鋪" }, "ko-KR": { title: "매장 하나 더 열기", desc: "이 계정에 새 매장을 추가해요" } }[locale];
  const showNewStore = (group === "all" || group === "life") && Boolean(partnerEntry && canOpen(partnerEntry)) && (!needle || `${newStore.title} ${newStore.desc}`.toLowerCase().includes(needle));
  const miniApps = group === "all" || group === "life" ? miniAppRegistry.filter((entry) => entry.id !== PARTNER_MINIAPP_ID && canOpen(entry)).filter((entry) => !needle || `${entry.title[locale]} ${entry.subtitle[locale]}`.toLowerCase().includes(needle)) : [];

  return (
    <Screen tab>
      <ScrollView contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE }} keyboardShouldPersistTaps="handled">
        <Header title={c.title} subtitle={c.subtitle} back={false} />
        <View style={{ paddingHorizontal: 14, gap: 14, paddingTop: 6 }}>
          <View style={[styles.search, shadow("card")]}>
            <ZxIcon name="search" size={17} color="#64748B" />
            <TextInput value={query} onChangeText={setQuery} placeholder={c.search} placeholderTextColor="#94A3B8" style={styles.input} clearButtonMode="while-editing" />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 14 }} style={{ marginRight: -14 }}>
            {groups.map(({ key, icon }) => (
              <Chip key={key} label={t.services[key]} active={group === key} onPress={() => setGroup(key)} image={<ZxIcon name={icon} size={15} color={group === key ? colors.white : "#475569"} />} />
            ))}
          </ScrollView>
          <View style={{ gap: 10 }}>
            {miniApps.map((entry) => (
              <Animated.View key={entry.id} entering={FadeInDown.duration(200)} layout={LinearTransition.duration(180)}>
                <PressableScale onPress={() => router.push(`/miniapp/${encodeURIComponent(entry.id)}`)} scaleTo={0.98} style={[styles.card, shadow("card")]}>
                  <View style={styles.miniArt}>
                    <SoftGlow color={entry.tint} size={66} />
                    <Art3D kind={entry.id === "zhaoxi.partner" ? "store" : "sparkle"} size={42} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.cardTitle} numberOfLines={1}>{entry.title[locale]}</Text>
                    {entry.subtitle[locale] ? <Text style={styles.cardDesc} numberOfLines={2}>{entry.subtitle[locale]}</Text> : null}
                  </View>
                  <ZxIcon name="chevron" size={18} color="#64748B" />
                </PressableScale>
              </Animated.View>
            ))}
            {showNewStore ? (
              <Animated.View entering={FadeInDown.duration(200)} layout={LinearTransition.duration(180)}>
                <PressableScale onPress={() => router.push("/store?mode=new")} scaleTo={0.98} style={[styles.card, shadow("card")]}>
                  <View style={styles.miniArt}>
                    <SoftGlow color="#E2482F" size={66} />
                    <Art3D kind="store" size={42} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.cardTitle} numberOfLines={1}>{newStore.title}</Text>
                    <Text style={styles.cardDesc} numberOfLines={2}>{newStore.desc}</Text>
                  </View>
                  <ZxIcon name="plus" size={18} color="#64748B" />
                </PressableScale>
              </Animated.View>
            ) : null}
            {items.map((item, index) => (
              <Animated.View key={item.code} entering={FadeInDown.delay(Math.min(index, 6) * 20).duration(200)} layout={LinearTransition.duration(180)}>
                <PressableScale onPress={() => openModule(item.code)} scaleTo={0.98} style={[styles.card, shadow("card")]}>
                  <ServiceBadge code={item.code} size={52} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.cardTitle} numberOfLines={1}>{item.name}</Text>
                    <Text style={styles.cardDesc} numberOfLines={2}>{item.description}</Text>
                  </View>
                  <ZxIcon name="chevron" size={18} color="#64748B" />
                </PressableScale>
              </Animated.View>
            ))}
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: { height: 44, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, borderRadius: 16, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  input: { flex: 1, fontSize: 14, color: colors.text },
  card: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14, minHeight: 78, borderRadius: 20, backgroundColor: colors.white, ...shadow("card") },
  miniArt: { width: 52, height: 52, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontSize: 15, fontWeight: "700", color: colors.ink },
  cardDesc: { fontSize: 12, color: colors.slate, marginTop: 3 },
});
