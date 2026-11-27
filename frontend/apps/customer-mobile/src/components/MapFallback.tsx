import { StyleSheet, Text, View } from "react-native";
import type { Point } from "../api/types";
import { useI18n } from "../i18n";
import { openInMaps } from "../maps";
import { colors } from "../theme";
import { Art3D, PressableScale } from "../ui";

const copy = {
  "vi-VN": { title: "Bản đồ chưa có trên máy này", body: "Tìm địa chỉ hoặc dùng vị trí hiện tại, mọi thứ khác vẫn hoạt động.", open: "Mở trong ứng dụng bản đồ" },
  "en-US": { title: "Map not available on this phone", body: "Search an address or use your current location — everything else works.", open: "Open in maps app" },
  "zh-CN": { title: "此手机暂不支持地图", body: "可搜索地址或使用当前位置，其他功能不受影响。", open: "在地图应用中打开" },
  "zh-TW": { title: "此手機暫不支援地圖", body: "可搜尋地址或使用目前位置，其他功能不受影響。", open: "在地圖應用中開啟" },
} as const;

/** Stand-in for a native map where the build cannot draw one (Android without a Google Maps key). */
export function MapFallback({ point, label, height = 140, showHint = true }: { point?: Point | null; label?: string | null; height?: number; showHint?: boolean }) {
  const { locale } = useI18n();
  const c = copy[locale];
  return (
    <View style={[styles.wrap, { minHeight: height }]}>
      <Art3D kind="pin" size={34} />
      <Text style={styles.title}>{c.title}</Text>
      {showHint ? <Text style={styles.body}>{c.body}</Text> : null}
      {point ? (
        <PressableScale onPress={() => void openInMaps(point, label)} style={styles.open}>
          <Text style={styles.openText}>{c.open}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: 18, backgroundColor: "#F3EFEA", alignItems: "center", justifyContent: "center", gap: 6, padding: 16 },
  title: { fontSize: 14, fontWeight: "800", color: colors.text, textAlign: "center" },
  body: { fontSize: 12, color: colors.slate, textAlign: "center", lineHeight: 17 },
  open: { marginTop: 4, paddingHorizontal: 14, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: colors.white },
  openText: { fontSize: 13, fontWeight: "700", color: colors.header },
});
