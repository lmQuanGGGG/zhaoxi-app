import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { useI18n } from "../i18n";
import { useLocationState } from "../location";
import { colors, shadow } from "../theme";
import { PressableScale, ZxIcon } from "../ui";

const locationCopy = {
  "vi-VN": { title: "Vị trí hiện tại", hint: "ZhaoXi sẽ ưu tiên dịch vụ gần bạn", choose: "Chọn vị trí" },
  "en-US": { title: "Current location", hint: "ZhaoXi will prioritise services near you", choose: "Choose location" },
  "zh-CN": { title: "当前位置", hint: "赵喜将优先推荐您附近的服务", choose: "选择位置" },
  "zh-TW": { title: "目前位置", hint: "趙喜將優先推薦您附近的服務", choose: "選擇位置" },
  "ko-KR": { title: "현재 위치", hint: "ZhaoXi가 가까운 서비스를 먼저 보여드려요", choose: "위치 선택" },
} as const;

/** PWA `CustomerLocationBar banner`. */
export function LocationBanner() {
  const { locale, t } = useI18n();
  const location = useLocationState();
  const c = locationCopy[locale];
  return (
    <View style={[styles.locBanner, shadow("card")]}>
      <LinearGradient colors={["#F7FBFA", "#DDF4F0"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 18 }]} />
      <PressableScale onPress={() => router.push("/location")} scaleTo={0.99} style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.locTitle}>{c.title}</Text>
        <Text style={styles.locBody} numberOfLines={1}>{location.status === "locating" ? t.home.locating : location.label || c.hint}</Text>
      </PressableScale>
      <PressableScale onPress={() => router.push("/location")} style={styles.locChoose}>
        <ZxIcon name="map" size={15} color="#047857" />
        <Text style={styles.locChooseText}>{c.choose}</Text>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  locBanner: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 60, paddingVertical: 10, paddingLeft: 14, paddingRight: 10, borderRadius: 18 },
  locTitle: { fontSize: 11, fontWeight: "700", color: "#067647" },
  locBody: { fontSize: 13, fontWeight: "600", color: colors.ink, marginTop: 2 },
  locChoose: { height: 40, paddingHorizontal: 14, borderRadius: 999, flexDirection: "row", gap: 6, backgroundColor: "rgba(236,253,245,0.9)", alignItems: "center", justifyContent: "center", shadowColor: "#047857", shadowOpacity: 0.13, shadowRadius: 7, shadowOffset: { width: 0, height: 5 } },
  locChooseText: { color: "#047857", fontSize: 14, fontWeight: "700" },
});
