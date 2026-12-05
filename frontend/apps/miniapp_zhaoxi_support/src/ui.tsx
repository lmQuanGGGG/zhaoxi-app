import { BlurView } from "expo-blur";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import type { ReactNode } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import type { Topic } from "./copy";

// Visual language of the ZhaoXi app: borderless cards on a soft shadow, Liquid Glass bars
// (iOS 26, frosted blur elsewhere), clay-style 3D icons drawn in SVG (no image assets).

export const LIQUID_GLASS = Platform.OS === "ios" && isLiquidGlassAvailable();

export const shadow: ViewStyle = Platform.select({
  ios: { shadowColor: "#0F172A", shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } },
  default: { elevation: 3 },
}) as ViewStyle;

export function Glass({ style, children, tint }: { style?: StyleProp<ViewStyle>; children?: ReactNode; tint?: string }) {
  if (LIQUID_GLASS) {
    return <GlassView glassEffectStyle="regular" tintColor={tint} isInteractive colorScheme="light" style={style}>{children}</GlassView>;
  }
  return (
    <View style={[style, { overflow: "hidden" }]}>
      {Platform.OS === "ios" ? <BlurView intensity={40} tint="light" style={StyleSheet.absoluteFill} /> : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: tint || "rgba(255,255,255,0.82)" }]} />
      {children}
    </View>
  );
}

export function Card({ children, style, onPress, radius = 22 }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; radius?: number }) {
  const body = [{ backgroundColor: "#FFFFFF", borderRadius: radius, padding: 16 }, shadow, style];
  if (!onPress) return <View style={body}>{children}</View>;
  return <Pressable onPress={onPress} style={({ pressed }) => [...body, { opacity: pressed ? 0.88 : 1, transform: [{ scale: pressed ? 0.985 : 1 }] }]}>{children}</Pressable>;
}

export function PrimaryButton({ label, onPress, disabled, busy, color, icon }: { label: string; onPress: () => void; disabled?: boolean; busy?: boolean; color: string; icon?: ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [styles.primary, shadow, { backgroundColor: color, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 }]}
    >
      {busy ? <ActivityIndicator color="#fff" /> : icon}
      <Text style={styles.primaryText}>{label}</Text>
    </Pressable>
  );
}

export function Pill({ label, active, onPress, color, art }: { label: string; active: boolean; onPress: () => void; color: string; art?: ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityState={{ selected: active }} style={({ pressed }) => [styles.pill, shadow, { backgroundColor: active ? color : "#FFFFFF", opacity: pressed ? 0.85 : 1 }]}>
      {art}
      <Text style={[styles.pillText, { color: active ? "#FFFFFF" : "#1F2937" }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

export function Badge({ count, color = "#EF4444" }: { count: number; color?: string }) {
  if (!count) return null;
  return (
    <View style={[styles.badge, { backgroundColor: color }]}>
      <Text style={styles.badgeText}>{count > 99 ? "99+" : count}</Text>
    </View>
  );
}

export type ArtKind = Topic | "chat" | "zalo" | "telegram" | "group";

const palette: Record<ArtKind, [string, string, string]> = {
  emergency: ["#FF7A6B", "#D7262B", "#FFECEA"],
  order: ["#FFB866", "#F08A3C", "#FFF4E6"],
  payment: ["#FFD366", "#E59410", "#FFF8E6"],
  delivery: ["#7CC8FF", "#1C8CD1", "#EAF7FE"],
  account: ["#B9A8FF", "#6650D4", "#F2EFFE"],
  app: ["#FF9C9C", "#D83A3A", "#FFEFEF"],
  other: ["#8EE3C0", "#0FAF7A", "#E8FAF2"],
  chat: ["#6FE0B0", "#0B8F55", "#E8FAF2"],
  zalo: ["#6AB6FF", "#0068FF", "#E6F1FF"],
  telegram: ["#7AD3F7", "#229ED9", "#E7F6FD"],
  group: ["#B9A8FF", "#6650D4", "#F2EFFE"],
};

/** Clay 3D icon on a 48×48 grid: gradient body, highlight and contact shadow. */
export function Art3D({ kind, size = 44 }: { kind: ArtKind; size?: number }) {
  const [light, dark] = palette[kind];
  const id = `g-${kind}`;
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
      {glyph(kind, `url(#${id})`)}
    </Svg>
  );
}

function glyph(kind: ArtKind, fill: string) {
  const shine = "rgba(255,255,255,0.55)";
  switch (kind) {
    case "order":
      return (
        <>
          <Path d="M12 15h24l-2.5 22a3 3 0 0 1-3 2.6H17.5a3 3 0 0 1-3-2.6Z" fill={fill} />
          <Path d="M18 16v-3a6 6 0 0 1 12 0v3" stroke="#B4561D" strokeWidth={2.6} fill="none" strokeLinecap="round" />
          <Path d="M15.5 19h4l-1 14" stroke={shine} strokeWidth={2} strokeLinecap="round" fill="none" />
        </>
      );
    case "payment":
      return (
        <>
          <Rect x={8} y={13} width={32} height={22} rx={5} fill={fill} />
          <Rect x={8} y={18} width={32} height={4.5} fill="#9A5D07" opacity={0.55} />
          <Rect x={13} y={27} width={10} height={3.4} rx={1.7} fill={shine} />
          <Path d="M12 15.5h12" stroke={shine} strokeWidth={1.8} strokeLinecap="round" />
        </>
      );
    case "delivery":
      return (
        <>
          <Path d="M7 17h20v15H7z" fill={fill} />
          <Path d="M27 21h7l5 6v5H27z" fill={fill} />
          <Circle cx={14} cy={34} r={4} fill="#1E3A5F" />
          <Circle cx={33} cy={34} r={4} fill="#1E3A5F" />
          <Circle cx={14} cy={34} r={1.5} fill="#E2E8F0" />
          <Circle cx={33} cy={34} r={1.5} fill="#E2E8F0" />
          <Path d="M10 20h12" stroke={shine} strokeWidth={2} strokeLinecap="round" />
        </>
      );
    case "account":
      return (
        <>
          <Circle cx={24} cy={17} r={8} fill={fill} />
          <Path d="M10 38c1.5-8 7-12 14-12s12.5 4 14 12Z" fill={fill} />
          <Ellipse cx={21} cy={14} rx={3} ry={2} fill={shine} />
        </>
      );
    case "emergency":
      // Siren: dome, light band and base.
      return (
        <>
          <Path d="M13 33V24a11 11 0 0 1 22 0v9Z" fill={fill} />
          <Rect x={9} y={33} width={30} height={6} rx={3} fill="#8F1D1D" />
          <Path d="M24 18v8" stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" />
          <Circle cx={24} cy={30} r={1.8} fill="#FFFFFF" />
          <Path d="M17 21a8 8 0 0 1 4-4" stroke={shine} strokeWidth={2} strokeLinecap="round" fill="none" />
          <Path d="M8 14l3 2.5M40 14l-3 2.5M24 6v3.5" stroke="#D7262B" strokeWidth={2.4} strokeLinecap="round" />
        </>
      );
    case "app":
      return (
        <>
          <Rect x={14} y={6} width={20} height={34} rx={5} fill={fill} />
          <Rect x={17} y={10} width={14} height={22} rx={2.5} fill="#FFF5F5" />
          <Path d="M24 15v8" stroke="#D83A3A" strokeWidth={2.6} strokeLinecap="round" />
          <Circle cx={24} cy={27} r={1.6} fill="#D83A3A" />
          <Circle cx={24} cy={36} r={1.6} fill={shine} />
        </>
      );
    case "zalo":
      return (
        <>
          <Path d="M9 14a7 7 0 0 1 7-7h16a7 7 0 0 1 7 7v12a7 7 0 0 1-7 7H20l-7 5v-5.6A7 7 0 0 1 9 26Z" fill={fill} />
          <Path d="M17 16h8l-8 9h8" stroke="#FFFFFF" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <Circle cx={31} cy={20.5} r={3.2} stroke="#FFFFFF" strokeWidth={2.4} fill="none" />
          <Path d="M13 12h6" stroke={shine} strokeWidth={2} strokeLinecap="round" />
        </>
      );
    case "telegram":
      // Round badge with a paper plane.
      return (
        <>
          <Circle cx={24} cy={22} r={16} fill={fill} />
          <Path d="M14.5 21.5 33 14.2c.9-.35 1.7.45 1.45 1.35l-4.3 16.1c-.25.95-1.35 1.3-2.1.7l-5.2-4.1-2.7 2.6c-.45.45-1.2.2-1.3-.45l-.9-5.6-3.6-1.25c-.95-.33-.97-1.67-.15-2.05Z" fill="#FFFFFF" />
          <Path d="m20.4 26.2 9.6-8.3" stroke="#BFE7F8" strokeWidth={1.6} strokeLinecap="round" />
          <Path d="M14 15a12 12 0 0 1 6-5" stroke={shine} strokeWidth={2} strokeLinecap="round" fill="none" />
        </>
      );
    case "group":
      // Two people side by side.
      return (
        <>
          <Circle cx={30.5} cy={16} r={6} fill={fill} opacity={0.75} />
          <Path d="M21 36c1-6.5 5-9.5 9.5-9.5S39 29.5 40 36Z" fill={fill} opacity={0.75} />
          <Circle cx={19} cy={17} r={7} fill={fill} />
          <Path d="M7 38c1.2-7.5 6-11 12-11s10.8 3.5 12 11Z" fill={fill} />
          <Ellipse cx={16.5} cy={14.5} rx={2.6} ry={1.8} fill={shine} />
        </>
      );
    case "chat":
    case "other":
    default:
      return (
        <>
          <Path d="M8 15a7 7 0 0 1 7-7h18a7 7 0 0 1 7 7v11a7 7 0 0 1-7 7H21l-8 6v-6.3A7 7 0 0 1 8 26Z" fill={fill} />
          <Circle cx={17} cy={21} r={2.4} fill="#FFFFFF" />
          <Circle cx={24} cy={21} r={2.4} fill="#FFFFFF" />
          <Circle cx={31} cy={21} r={2.4} fill="#FFFFFF" />
          <Path d="M13 12h7" stroke={shine} strokeWidth={2} strokeLinecap="round" />
        </>
      );
  }
}

export const styles = StyleSheet.create({
  primary: { minHeight: 52, borderRadius: 26, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 22 },
  primaryText: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  pill: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 8, paddingLeft: 8, paddingRight: 14, borderRadius: 999 },
  pillText: { fontSize: 14, fontWeight: "700", maxWidth: 160 },
  badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
  badgeText: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
});
