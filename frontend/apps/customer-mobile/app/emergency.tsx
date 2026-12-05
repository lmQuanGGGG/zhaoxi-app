import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { TAB_BAR_SPACE } from "../src/constants";
import { useI18n } from "../src/i18n";
import { colors, shadow } from "../src/theme";
import { GlassFill, Header, PressableScale, Screen, ZxIcon, haptic, type ZxIconName } from "../src/ui";

// Same content as the PWA emergency page (khan-cap/page.tsx).
const data = {
  "zh-CN": { title: "紧急帮助", hint: "选择需要的帮助，直接发消息给赵喜工作人员，我们会优先处理。危及生命请立即拨打下方电话。", items: [["medical", "医疗急救", "医院、急救与医疗沟通"], ["police", "报警与证件遗失", "报警、证件遗失与语言协助"], ["road", "道路救援与事故", "车辆救援、事故沟通与定位"], ["passport", "领事协助", "官方联系方式与沟通准备"]], hotline: "紧急电话" },
  "zh-TW": { title: "緊急幫助", hint: "選擇需要的幫助，直接傳訊息給趙喜工作人員，我們會優先處理。危及生命請立即撥打下方電話。", items: [["medical", "醫療急救", "醫院、急救與醫療溝通"], ["police", "報警與證件遺失", "報警、證件遺失與語言協助"], ["road", "道路救援與事故", "車輛救援、事故溝通與定位"], ["passport", "領事協助", "官方聯絡方式與溝通準備"]], hotline: "緊急電話" },
  "vi-VN": { title: "Hỗ trợ khẩn cấp", hint: "Chọn nội dung cần hỗ trợ để nhắn ngay cho nhân viên ZhaoXi, tin khẩn cấp được ưu tiên xử lý. Nguy hiểm đến tính mạng hãy gọi ngay số bên dưới.", items: [["medical", "Cấp cứu y tế", "Bệnh viện, cấp cứu và hỗ trợ giao tiếp y tế"], ["police", "Công an & mất giấy tờ", "Trình báo, thất lạc giấy tờ và hỗ trợ ngôn ngữ"], ["road", "Cứu hộ xe & tai nạn", "Cứu hộ phương tiện, tai nạn và xác định vị trí"], ["passport", "Hỗ trợ lãnh sự", "Thông tin liên hệ chính thức và chuẩn bị trao đổi"]], hotline: "Gọi khẩn cấp" },
  "en-US": { title: "Emergency help", hint: "Choose what you need to message ZhaoXi staff right away; emergency chats are handled first. If a life is at risk, call the numbers below now.", items: [["medical", "Medical emergency", "Hospital, emergency and medical communication"], ["police", "Police & lost documents", "Police reports, lost documents and language help"], ["road", "Roadside rescue & accidents", "Vehicle rescue, accident communication and location"], ["passport", "Consular assistance", "Official contacts and communication preparation"]], hotline: "Emergency calls" },
  "ko-KR": { title: "긴급 지원", hint: "필요한 도움을 선택하면 ZhaoXi 직원에게 바로 메시지를 보낼 수 있으며, 긴급 문의가 먼저 처리돼요. 생명이 위급하면 아래 번호로 바로 전화하세요.", items: [["medical", "의료 응급", "병원, 응급실, 의료 통역"], ["police", "경찰 · 분실물", "경찰 신고, 서류 분실, 통역 지원"], ["road", "도로 구조 · 사고", "차량 구조, 사고 대응 통역, 위치 안내"], ["passport", "영사 지원", "공식 연락처 안내 및 소통 준비"]], hotline: "긴급 전화" },
} as const;

const hotlines = [["113", "police"], ["114", "emergency"], ["115", "medical"]] as const;

export default function EmergencyScreen() {
  const { locale } = useI18n();
  const c = data[locale];
  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE }}>
        <Header title={c.title} subtitle={c.hint} />
        <View style={{ paddingHorizontal: 14, gap: 12, paddingTop: 6 }}>
          {c.items.map(([icon, title, desc], index) => (
            <Animated.View key={icon} entering={FadeInDown.delay(Math.min(index, 6) * 20).duration(200)}>
              <PressableScale onPress={() => router.push({ pathname: "/support", params: { subject: title, topic: "emergency" } })} scaleTo={0.985} style={[styles.choice, shadow("soft")]}>
                <View style={styles.icon}>
                  <LinearGradient colors={["rgba(220,105,81,0.16)", "rgba(139,116,202,0.15)"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 10 }]} />
                  <ZxIcon name={icon as ZxIconName} size={23} color="#D47763" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{title}</Text>
                  <Text style={styles.desc}>{desc}</Text>
                </View>
                <ZxIcon name="chevron" size={20} color={colors.text} />
              </PressableScale>
            </Animated.View>
          ))}
          <View style={styles.hotlines}>
            <Text style={styles.hotlineTitle}>{c.hotline}</Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {hotlines.map(([number, icon]) => (
                <PressableScale key={number} onPress={() => { haptic.warn(); void Linking.openURL(`tel:${number}`); }} style={styles.hotline}>
                  <GlassFill radius={999} tint="rgba(239,68,68,0.12)" />
                  <ZxIcon name={icon} size={16} color="#B42318" />
                  <Text style={styles.hotlineNumber}>{number}</Text>
                </PressableScale>
              ))}
            </View>
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  choice: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.86)", ...shadow("card") },
  icon: { width: 44, height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 14, fontWeight: "600", color: colors.text },
  desc: { fontSize: 13, color: colors.textMuted, marginTop: 3, lineHeight: 19 },
  hotlines: { marginTop: 4, gap: 8 },
  hotlineTitle: { fontSize: 12, fontWeight: "700", color: colors.textSecondary },
  hotline: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 42, borderRadius: 999 },
  hotlineNumber: { fontSize: 15, fontWeight: "800", color: "#B42318" },
});
