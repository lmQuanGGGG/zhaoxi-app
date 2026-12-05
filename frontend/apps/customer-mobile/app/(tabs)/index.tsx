import { useQuery, useQueryClient } from "@tanstack/react-query";
import { localizeOrganizationName, localizeServiceModuleName, localizeServiceName, statusLabels } from "@zhaoxi/i18n";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router, useFocusEffect, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown, useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { getHomeFeed, getModules, getNearbyServices, getOrders, getRecommendations, getUiConfig } from "../../src/api/endpoints";
import type { FeedPartner, FeedService, HomeFeed, Recommendation } from "../../src/api/types";
import { TAB_BAR_SPACE } from "../../src/constants";
import { imageUri, money } from "../../src/format";
import { feedServices, usePrefetchService, useSession } from "../../src/hooks";
import { useI18n } from "../../src/i18n";
import { routeForWebHref } from "../../src/links";
import { locate, pointKey, useLocationState } from "../../src/location";
import { openModule, resolveModules } from "../../src/modules";
import { keys } from "../../src/query";
import { ACTIVE_STATUSES } from "../../src/status";
import { colors, shadow } from "../../src/theme";
import { ExploreCoverflow } from "../../src/components/explore-coverflow";
import { HeroCard, HomeBackdrop, HomeHeader, QuickActions, ServiceArc } from "../../src/components/home-hero";
import { ArtLabel, Art3D, AppImage, GlassFill, PressableScale, Screen, SectionTitle, ServiceArt, ServiceIcon, Skeleton, StatusPill, ZxIcon } from "../../src/ui";

const landmarks = [
  { image: require("../../assets/landmarks/dragon-bridge.webp"), label: { "vi-VN": "Cầu Rồng", "en-US": "Dragon Bridge", "zh-CN": "龙桥", "zh-TW": "龍橋", "ko-KR": "용다리" } },
  { image: require("../../assets/landmarks/ba-na-hills.webp"), label: { "vi-VN": "Bà Nà Hills", "en-US": "Ba Na Hills", "zh-CN": "巴拿山", "zh-TW": "巴拿山", "ko-KR": "바나힐" } },
  { image: require("../../assets/landmarks/my-khe-beach.webp"), label: { "vi-VN": "Biển Mỹ Khê", "en-US": "My Khe Beach", "zh-CN": "美溪海滩", "zh-TW": "美溪海灘", "ko-KR": "미케 해변" } },
  { image: require("../../assets/landmarks/marble-mountains.webp"), label: { "vi-VN": "Ngũ Hành Sơn", "en-US": "Marble Mountains", "zh-CN": "五行山", "zh-TW": "五行山", "ko-KR": "오행산" } },
  { image: require("../../assets/landmarks/linh-ung.webp"), label: { "vi-VN": "Chùa Linh Ứng", "en-US": "Linh Ung Pagoda", "zh-CN": "灵应寺", "zh-TW": "靈應寺", "ko-KR": "린응사" } },
  { image: require("../../assets/landmarks/han-river.webp"), label: { "vi-VN": "Sông Hàn", "en-US": "Han River", "zh-CN": "韩江", "zh-TW": "韓江", "ko-KR": "한강" } },
] as const;

const locationCopy = {
  "vi-VN": { title: "Vị trí hiện tại", hint: "ZhaoXi sẽ ưu tiên dịch vụ gần bạn", choose: "Chọn vị trí" },
  "en-US": { title: "Current location", hint: "ZhaoXi will prioritise services near you", choose: "Choose location" },
  "zh-CN": { title: "当前位置", hint: "赵喜将优先推荐您附近的服务", choose: "选择位置" },
  "zh-TW": { title: "目前位置", hint: "趙喜將優先推薦您附近的服務", choose: "選擇位置" },
  "ko-KR": { title: "현재 위치", hint: "ZhaoXi가 가까운 서비스를 먼저 보여드려요", choose: "위치 선택" },
} as const;

export default function HomeScreen() {
  const { t, locale } = useI18n();
  const { userId } = useSession();
  const client = useQueryClient();
  const location = useLocationState();

  const uiConfig = useQuery({ queryKey: keys.uiConfig, queryFn: getUiConfig, staleTime: 5 * 60_000 });
  const modules = useQuery({ queryKey: keys.modules(locale), queryFn: () => getModules(locale), staleTime: 5 * 60_000 });
  const recommendations = useQuery({ queryKey: keys.recommendations(locale), queryFn: () => getRecommendations(locale) });
  const feed = useQuery({ queryKey: keys.homeFeed(locale, userId), queryFn: () => getHomeFeed(locale), enabled: Boolean(userId) });
  const orders = useQuery({ queryKey: keys.orders(locale, userId), queryFn: () => getOrders(locale), enabled: Boolean(userId) });
  const activeOrder = orders.data?.find((order) => ACTIVE_STATUSES.has(order.status));


  // Use the last known GPS point silently; only prompt when the user taps "Chọn vị trí".
  useEffect(() => { if (!location.point) void locate(false); }, [location.point]);

  const tiles = useMemo(() => resolveModules(modules.data, locale).filter((m) => m.code !== "emergency").slice(0, 8), [modules.data, locale]);
  const banner = uiConfig.data?.bannerContent?.[locale];
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([modules.refetch(), recommendations.refetch(), feed.refetch(), orders.refetch()]);
    setRefreshing(false);
  }, [modules, recommendations, feed, orders]);

  const prefetchModule = (code: string) => {
    if (code === "emergency" || code === "payment" || code === "entertainment" || code === "store") return;
    void client.prefetchQuery({ queryKey: keys.nearby(code, locale, pointKey(location.point)), queryFn: () => getNearbyServices(code, locale, location.point), staleTime: 60_000 });
  };
  const lc = locationCopy[locale];

  const exploreCopy = {
    "vi-VN": { title: "Khám phá", highlight: "không giới hạn", more: "Xem tất cả", all: "Tất cả" },
    "en-US": { title: "Explore", highlight: "without limits", more: "See all", all: "All" },
    "zh-CN": { title: "探索", highlight: "无限精彩", more: "查看全部", all: "全部" },
    "zh-TW": { title: "探索", highlight: "無限精彩", more: "查看全部", all: "全部" },
    "ko-KR": { title: "끝없는", highlight: "탐색", more: "전체 보기", all: "전체" },
  }[locale];
  const overHeaderSV = useSharedValue(true);
  const scrollY = useSharedValue(0);
  // No scrim behind the status bar: content scrolls right up under it, and the clock/battery
  // switch to dark once the petrol header has scrolled away.
  const [overHeader, setOverHeader] = useState(true);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.value = event.contentOffset.y;
    const next = event.contentOffset.y < 260;
    if (next !== overHeaderSV.value) { overHeaderSV.value = next; scheduleOnRN(setOverHeader, next); }
  });
  const quickCopy = {
    "vi-VN": { locate: "Vị trí", coupons: "Ưu đãi", favorites: "Yêu thích", payments: "Thanh toán", emergency: "Khẩn cấp", support: "Hỗ trợ", landmarks: "Khám phá Đà Nẵng" },
    "en-US": { locate: "Location", coupons: "Offers", favorites: "Favorites", payments: "Payments", emergency: "Emergency", support: "Support", landmarks: "Explore Da Nang" },
    "zh-CN": { locate: "位置", coupons: "优惠", favorites: "收藏", payments: "支付", emergency: "紧急", support: "客服", landmarks: "探索岘港" },
    "zh-TW": { locate: "位置", coupons: "優惠", favorites: "收藏", payments: "支付", emergency: "緊急", support: "客服", landmarks: "探索峴港" },
    "ko-KR": { locate: "위치", coupons: "쿠폰", favorites: "찜", payments: "결제", emergency: "긴급", support: "고객센터", landmarks: "다낭 둘러보기" },
  }[locale];
  const arcTiles = resolveModules(modules.data, locale);

  return (
    <Screen topbar={false}>
      <FocusedStatusBar style={overHeader ? "light" : "dark"} />
      <Animated.ScrollView
        contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.white} />}
        showsVerticalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
      >
        <View>
          <HomeBackdrop height={540} />
          <HomeHeader />
          <HeroCard
            eyebrow={`ZHAOXI · ${banner?.cityLabel || t.home.city}`}
            title={banner?.title || t.home.welcome}
            slides={landmarks.map((item) => ({ image: item.image, label: item.label[locale] }))}
            locationLabel={location.status === "locating" ? t.home.locating : location.label || lc.choose}
            onLocate={() => router.push("/location")}
          />
          <View style={{ height: 96 }} />
        </View>

        <ServiceArc tiles={arcTiles} onOpen={openModule} onPressIn={prefetchModule} more={`${t.common.more}`} />

        <QuickActions
          items={[
            { key: "locate", icon: "location", label: quickCopy.locate, onPress: () => router.push("/location") },
            { key: "support", icon: "support", label: quickCopy.support, onPress: () => router.push("/support"), accent: "#F5A524" },
            { key: "coupons", icon: "ticket", label: quickCopy.coupons, onPress: () => router.push("/coupons"), accent: "#EC5B2C" },
            { key: "favorites", icon: "heart", label: quickCopy.favorites, onPress: () => router.push("/favorites"), accent: "#E2564A" },
            { key: "payments", icon: "payment", label: quickCopy.payments, onPress: () => router.push("/payments"), accent: "#2F72D2" },
            { key: "emergency", icon: "emergency", label: quickCopy.emergency, onPress: () => router.push("/emergency"), accent: "#D83A3A" },
          ]}
        />

        <View style={{ paddingHorizontal: 16 }}>
        {activeOrder ? (
          <Animated.View entering={FadeInDown.duration(200)}>
            <PressableScale onPress={() => router.push(`/order/${activeOrder.id}`)} style={[styles.activeOrder, shadow("soft")]} scaleTo={0.985}>
              <View style={styles.activeIcon}><ZxIcon name="orders" size={20} color={colors.white} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontSize: 11, color: colors.textSecondary }}>{t.home.activeOrder} · {activeOrder.requestCode}</Text>
                <Text style={{ fontSize: 14, fontWeight: "700", color: colors.ink }} numberOfLines={1}>{activeOrder.serviceName || activeOrder.title}</Text>
              </View>
              <StatusPill label={statusLabels[locale][activeOrder.status] || activeOrder.status} />
            </PressableScale>
          </Animated.View>
        ) : null}


        <PersonalFeed feed={feed.data} />

        {recommendations.isPending ? (
          <View style={{ marginTop: 28 }}><Skeleton height={420} radius={34} /></View>
        ) : (
          <ExploreCoverflow
            items={(recommendations.data?.items || []).slice(0, 10)}
            title={exploreCopy.title}
            highlight={exploreCopy.highlight}
            more={exploreCopy.more}
          />
        )}

        <PressableScale onPress={() => router.push("/emergency")} style={[styles.emergency, { shadowColor: "#A6472B", shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 10 } }]} scaleTo={0.985}>
          <View style={styles.emIcon}><ServiceIcon code="emergency" size={34} /></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.emTitle}>{t.home.emergency}</Text>
            <Text style={styles.emBody}>{t.home.emergencyHint}</Text>
          </View>
          <ZxIcon name="chevron" size={18} color="#A6472B" />
        </PressableScale>
        <Text style={styles.footer}>{t.home.footer}</Text>
        </View>
      </Animated.ScrollView>
    </Screen>
  );
}

/**
 * Light status bar over the coral header only while Home is focused: the <StatusBar> entry unmounts
 * on blur so the root "dark" style applies again. The focus flag lives here, not in HomeScreen, so
 * blurring Home (every push from it) re-renders this leaf instead of the whole Home tree while the
 * next screen is mounting.
 */
function FocusedStatusBar({ style }: { style: "light" | "dark" }) {
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  return focused ? <StatusBar style={style} animated /> : null;
}

/**
 * A recently viewed partner opens its menu when it is a restaurant; any other partner has no native
 * storefront (the restaurant screen would sit on an empty food menu), so it reopens the service last
 * viewed there.
 */
function partnerRoute(partner: FeedPartner, feed: HomeFeed): Href {
  if (!partner.lastServiceId) return routeForWebHref(partner.href);
  const last = feedServices(feed).find((item) => item.id === partner.lastServiceId);
  return last?.moduleCode === "food" ? `/restaurant/${partner.organizationId}` : `/service/${partner.lastServiceId}`;
}

/** Coral strip behind the status bar once the header has scrolled away (keeps the light status bar readable). */
/** `PersonalizedHomeFeed` from the PWA. */
function PersonalFeed({ feed }: { feed?: HomeFeed | null }) {
  const { t, locale } = useI18n();
  const prefetchService = usePrefetchService();
  if (!feed) return null;
  const resume = feed.smartResume?.service;
  const partner = feed.recentlyViewedPartners?.[0];
  // Feed rows are services (the viewed / favourited / suggested item itself): open its detail like
  // Explore and the favourites list do. `useServiceDetail` paints it at once from this feed's cache.
  const openService = (item: FeedService) => router.push(`/service/${item.id}`);
  const card = (item: FeedService, fill = false) => (
    <PressableScale key={item.id} onPressIn={() => prefetchService(item.id)} onPress={() => openService(item)} style={[styles.feedCard, fill ? { flex: 1 } : { width: 128 }, shadow("card")]}>
      <View>
        <AppImage uri={imageUri(item.imageUrl)} fallbackCode={item.moduleCode} style={styles.feedThumb} />
        <View style={styles.feedBadge}><ServiceIcon code={item.moduleCode} size={20} /></View>
      </View>
      <Text style={styles.feedTitle} numberOfLines={1}>{localizeServiceName(locale, item.name, item.code)}</Text>
      <Text style={styles.feedSub} numberOfLines={2}>{localizeOrganizationName(locale, item.organizationCode, item.organizationName, item.metadata?.organizationMetadata)}</Text>
      {Number(item.priceFrom) > 0 ? <Text style={styles.feedPrice}>{money(item.priceFrom, item.currency)}</Text> : null}
    </PressableScale>
  );
  return (
    <View style={{ gap: 12, marginTop: 8 }}>
      {resume || partner ? (
        <View style={{ flexDirection: "row", gap: 12 }}>
          {resume ? (
            <PressableScale onPressIn={() => prefetchService(resume.id)} onPress={() => openService(resume)} style={[styles.shortcut, shadow("soft"), !partner && { flex: 0, width: "48.5%" }]}>
              <LinearGradient colors={["#F7FBFA", "#DDF4F0"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 20 }]} />
              <ArtLabel kind="play" size={18} style={styles.shortcutTitle}>{t.home.resume}</ArtLabel>
              <View style={styles.shortcutBody}>
                <AppImage uri={imageUri(resume.imageUrl)} fallbackCode={resume.moduleCode} style={styles.shortcutThumb} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.feedSub} numberOfLines={1}>{localizeServiceModuleName(locale, resume.moduleCode, resume.moduleName)}</Text>
                  <Text style={{ fontSize: 13, fontWeight: "700", color: colors.ink }} numberOfLines={1}>{localizeServiceName(locale, resume.name, resume.code)}</Text>
                  <Text style={styles.feedSub} numberOfLines={2}>{localizeOrganizationName(locale, resume.organizationCode, resume.organizationName, resume.metadata?.organizationMetadata)}</Text>
                </View>
              </View>
            </PressableScale>
          ) : null}
          {partner ? (
            <PressableScale onPress={() => router.push(partnerRoute(partner, feed))} style={[styles.shortcut, shadow("soft")]}>
              <LinearGradient colors={["#FFFDF8", "#F5EBCD"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 20 }]} />
              <ArtLabel kind="store" size={18} style={styles.shortcutTitle}>{t.home.partners}</ArtLabel>
              <View style={styles.shortcutBody}>
                <View style={[styles.shortcutThumb, { alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.66)" }]}><Art3D kind="store" size={30} /></View>
                <Text style={{ flex: 1, fontSize: 13, fontWeight: "700", color: colors.ink }} numberOfLines={2}>{localizeOrganizationName(locale, partner.code, partner.name)}</Text>
              </View>
            </PressableScale>
          ) : null}
        </View>
      ) : null}
      {feed.favorites?.length ? (
        <View style={[styles.feedBox, shadow("card")]}>
          <ArtLabel kind="heart" size={18} style={styles.feedBoxTitle}>{t.home.favorites}</ArtLabel>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 8, paddingBottom: 4, paddingRight: 18 }}>{feed.favorites.slice(0, 8).map((item) => card(item))}</ScrollView>
        </View>
      ) : null}
      {feed.forYou?.length ? (
        <View style={[styles.feedBox, shadow("card")]}>
          <ArtLabel kind="sparkle" size={18} style={styles.feedBoxTitle}>{t.home.forYou}</ArtLabel>
          <View style={{ flexDirection: "row", gap: 9, paddingTop: 8 }}>{feed.forYou.slice(0, 3).map((item) => card(item, true))}</View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  activeOrder: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12, padding: 12, borderRadius: 18, backgroundColor: colors.white, ...shadow("card") },
  activeIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: colors.wechat, alignItems: "center", justifyContent: "center" },
  shortcut: { flex: 1, minHeight: 116, padding: 14, borderRadius: 20, overflow: "hidden" },
  shortcutTitle: { fontSize: 13, fontWeight: "700", color: colors.text, letterSpacing: -0.2 },
  shortcutBody: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 },
  shortcutThumb: { width: 44, height: 44, borderRadius: 14 },
  feedBox: { padding: 11, borderRadius: 12, backgroundColor: colors.white },
  feedBoxTitle: { fontSize: 16, fontWeight: "700", color: colors.text },
  feedCard: { borderRadius: 12, backgroundColor: colors.white, overflow: "hidden", paddingBottom: 7 },
  feedThumb: { width: "100%", aspectRatio: 1 },
  feedBadge: { position: "absolute", left: 5, top: 5, width: 26, height: 26, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.86)", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(70,105,95,0.1)" },
  feedTitle: { fontSize: 12, fontWeight: "700", color: colors.text, paddingHorizontal: 7, paddingTop: 6 },
  feedSub: { fontSize: 10, color: colors.textSecondary, paddingHorizontal: 7, paddingTop: 2, lineHeight: 13 },
  feedPrice: { fontSize: 10, fontWeight: "700", color: colors.danger, paddingHorizontal: 7, paddingTop: 2 },
  emergency: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 18, paddingVertical: 9, paddingHorizontal: 10, borderRadius: 18, backgroundColor: "#FBE8E1" },
  emIcon: { width: 42, height: 42, borderRadius: 12, backgroundColor: "#F4CFC1", alignItems: "center", justifyContent: "center" },
  emTitle: { fontSize: 14, fontWeight: "700", color: "#A6472B" },
  emBody: { fontSize: 10, color: "#7C665E", marginTop: 2 },
  footer: { textAlign: "center", color: colors.textMuted, fontSize: 10, paddingTop: 18, paddingBottom: 3 },
});
