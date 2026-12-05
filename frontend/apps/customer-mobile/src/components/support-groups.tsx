import { useQuery } from "@tanstack/react-query";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg";
import { getSupportConfig } from "../api/endpoints";
import type { SupportGroupLink } from "../api/types";
import { useI18n, type ZhaoXiLocale } from "../i18n";
import { font, shadow } from "../theme";
import { GlassCard, Ionicons, haptic } from "../ui";
import { toast } from "../ui/toast";

// "Tham gia nhóm hỗ trợ" on the native support screen: one brand-coloured button per group link the admin
// enabled in web admin (Hỗ trợ → Cấu hình hỗ trợ). Data: public /api/customer-support-config (`groupLinks`),
// the same list the "Hỗ trợ ZhaoXi" mini app shows on its home.

const copy: Record<ZhaoXiLocale, { title: string; body: string; join: string; fallback: Record<SupportGroupLink["kind"], string> }> = {
  "vi-VN": { title: "Tham gia nhóm hỗ trợ", body: "Nhận thông báo, mẹo dùng app và hỏi đáp cùng cộng đồng ZhaoXi.", join: "Tham gia", fallback: { zalo: "Nhóm Zalo ZhaoXi", telegram: "Nhóm Telegram ZhaoXi", other: "Nhóm ZhaoXi" } },
  "en-US": { title: "Join our support group", body: "News, app tips and Q&A with the ZhaoXi community.", join: "Join", fallback: { zalo: "ZhaoXi Zalo group", telegram: "ZhaoXi Telegram group", other: "ZhaoXi group" } },
  "zh-CN": { title: "加入支持群", body: "获取通知和使用技巧，与赵喜社区一起问答。", join: "加入", fallback: { zalo: "赵喜 Zalo 群", telegram: "赵喜 Telegram 群", other: "赵喜群" } },
  "zh-TW": { title: "加入支援群", body: "取得通知和使用技巧，與趙喜社群一起問答。", join: "加入", fallback: { zalo: "趙喜 Zalo 群", telegram: "趙喜 Telegram 群", other: "趙喜群" } },
  "ko-KR": { title: "지원 그룹 참여하기", body: "공지, 앱 사용 팁, ZhaoXi 커뮤니티 Q&A를 받아보세요.", join: "참여", fallback: { zalo: "ZhaoXi Zalo 그룹", telegram: "ZhaoXi 텔레그램 그룹", other: "ZhaoXi 그룹" } },
};

const BRAND: Record<SupportGroupLink["kind"], string> = { zalo: "#0068FF", telegram: "#229ED9", other: "#6650D4" };

/** Renders nothing until the admin has enabled at least one link (or on a backend without group links). */
export function SupportGroupsCard() {
  const { locale } = useI18n();
  const t = copy[locale] ?? copy["vi-VN"];
  // Same cache as the order screen's support QR; refreshed more often here so a new group shows up quickly.
  const config = useQuery({ queryKey: ["support-config"], queryFn: getSupportConfig, staleTime: 5 * 60_000 });
  const links = config.data?.groupLinks ?? [];
  if (!links.length) return null;

  const open = (link: SupportGroupLink) => {
    // https only (validated by the backend); zalo.me / t.me hand over to the app when installed.
    void Linking.openURL(link.url).catch(() => {
      haptic.warn();
      toast(link.url, "error");
    });
  };

  return (
    <GlassCard style={{ gap: 12 }}>
      <View style={styles.head}>
        <GroupArt kind="group" size={46} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[font.h3, { fontWeight: "800" }]}>{t.title}</Text>
          <Text style={[font.small, { lineHeight: 17 }]}>{t.body}</Text>
        </View>
      </View>
      {links.map((link) => {
        const label = link.label || t.fallback[link.kind];
        return (
          <Pressable
            key={link.id}
            accessibilityRole="link"
            accessibilityLabel={`${t.join}: ${label}`}
            onPress={() => { haptic.tap(); open(link); }}
            style={({ pressed }) => [styles.button, shadow("soft"), { backgroundColor: BRAND[link.kind], opacity: pressed ? 0.86 : 1, transform: [{ scale: pressed ? 0.985 : 1 }] }]}
          >
            <View style={styles.icon}><GroupArt kind={link.kind === "other" ? "group" : link.kind} size={26} /></View>
            <Text style={styles.label} numberOfLines={1}>{label}</Text>
            <Text style={styles.join}>{t.join}</Text>
            <Ionicons name="chevron-forward" size={16} color="#FFFFFF" />
          </Pressable>
        );
      })}
    </GlassCard>
  );
}

type ArtKind = "zalo" | "telegram" | "group";
const palette: Record<ArtKind, [string, string]> = { zalo: ["#6AB6FF", "#0068FF"], telegram: ["#7AD3F7", "#229ED9"], group: ["#B9A8FF", "#6650D4"] };

/** Clay 3D pictogram (gradient body, highlight, contact shadow) on a 48×48 grid, like the support mini app's. */
function GroupArt({ kind, size }: { kind: ArtKind; size: number }) {
  const [light, dark] = palette[kind];
  const id = `support-group-${kind}`;
  const fill = `url(#${id})`;
  const shine = "rgba(255,255,255,0.55)";
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={light} />
          <Stop offset="1" stopColor={dark} />
        </LinearGradient>
        <RadialGradient id={`${id}-shadow`} cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor="#0F172A" stopOpacity={0.22} />
          <Stop offset="1" stopColor="#0F172A" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx={24} cy={43} rx={14} ry={2.6} fill={`url(#${id}-shadow)`} />
      {kind === "zalo" ? (
        <>
          <Path d="M9 14a7 7 0 0 1 7-7h16a7 7 0 0 1 7 7v12a7 7 0 0 1-7 7H20l-7 5v-5.6A7 7 0 0 1 9 26Z" fill={fill} />
          <Path d="M17 16h8l-8 9h8" stroke="#FFFFFF" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <Circle cx={31} cy={20.5} r={3.2} stroke="#FFFFFF" strokeWidth={2.4} fill="none" />
          <Path d="M13 12h6" stroke={shine} strokeWidth={2} strokeLinecap="round" />
        </>
      ) : kind === "telegram" ? (
        <>
          <Circle cx={24} cy={22} r={16} fill={fill} />
          <Path d="M14.5 21.5 33 14.2c.9-.35 1.7.45 1.45 1.35l-4.3 16.1c-.25.95-1.35 1.3-2.1.7l-5.2-4.1-2.7 2.6c-.45.45-1.2.2-1.3-.45l-.9-5.6-3.6-1.25c-.95-.33-.97-1.67-.15-2.05Z" fill="#FFFFFF" />
          <Path d="m20.4 26.2 9.6-8.3" stroke="#BFE7F8" strokeWidth={1.6} strokeLinecap="round" />
          <Path d="M14 15a12 12 0 0 1 6-5" stroke={shine} strokeWidth={2} strokeLinecap="round" fill="none" />
        </>
      ) : (
        <>
          <Circle cx={30.5} cy={16} r={6} fill={fill} opacity={0.75} />
          <Path d="M21 36c1-6.5 5-9.5 9.5-9.5S39 29.5 40 36Z" fill={fill} opacity={0.75} />
          <Circle cx={19} cy={17} r={7} fill={fill} />
          <Path d="M7 38c1.2-7.5 6-11 12-11s10.8 3.5 12 11Z" fill={fill} />
          <Ellipse cx={16.5} cy={14.5} rx={2.6} ry={1.8} fill={shine} />
        </>
      )}
    </Svg>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  button: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 18, paddingVertical: 10, paddingLeft: 10, paddingRight: 14 },
  icon: { width: 34, height: 34, borderRadius: 17, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  label: { flex: 1, color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  join: { color: "rgba(255,255,255,0.9)", fontSize: 13, fontWeight: "700" },
});
