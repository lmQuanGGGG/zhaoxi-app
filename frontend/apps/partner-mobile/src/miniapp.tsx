import AsyncStorage from "@react-native-async-storage/async-storage";
import type { MiniAppLocale, MiniAppProps } from "@zhaoxi/miniapp-sdk";
import { useEffect, useMemo, useState } from "react";
import { configureApi } from "./api";
import type { Language } from "./i18n";
import { PartnerApp, type PartnerHost } from "./PartnerApp";

/**
 * Entry mini app `zhaoxi.partner` (build ở frontend/apps/miniapp_zhaoxi_partner). Host ZhaoXi render
 * component này với `{ context, bridge }`; Partner nhận ngôn ngữ, backend, người dùng, tham số mở và lệnh
 * đóng từ host, còn phiên partner lấy bằng mã đổi vai trò (`bridge.createRoleHandoff`).
 */
const LANGUAGE: Record<MiniAppLocale, Language> = { "vi-VN": "vi", "en-US": "en", "zh-CN": "zh", "zh-TW": "zh", "ko-KR": "ko" };
const CAPSULE_GAP = 10;

/** Nơi host ZhaoXi lưu ngôn ngữ người dùng đã chọn (`customer-mobile/src/i18n`, AsyncStorage dùng chung với host). */
const HOST_LOCALE_KEY = "zhaoxi.locale.v1";
/** Đọc không xong trong chừng này thì thôi chờ, hiện theo `context.locale`: không bao giờ để mini app trắng màn. */
const HOST_LOCALE_WAIT_MS = 600;

/**
 * Host ZhaoXi ≤ 1.0.1 đổi tiếng Hàn thành `en-US` trước khi đưa cho mini app (hợp đồng lúc đó chưa có ko-KR), nên
 * `en-US` có thể là tiếng Hàn. Hỏi lại đúng nguồn host dùng: ngôn ngữ đã lưu, chưa lưu thì ngôn ngữ của máy.
 * Host mới đưa thẳng `ko-KR`; ở đó `en-US` là người dùng chọn tiếng Anh thật và khoá đã lưu cũng nói vậy.
 */
async function hostShowsKorean(): Promise<boolean> {
  try {
    const stored = await AsyncStorage.getItem(HOST_LOCALE_KEY);
    if (stored) return stored === "ko-KR";
    return /^ko\b/i.test(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    return false;
  }
}

export default function PartnerMiniApp({ context, bridge }: MiniAppProps) {
  const userId = context.user && !context.user.isGuest ? context.user.id : null;
  const { screen, order, org } = context.launch;
  const capsuleInset = context.capsule.width + context.capsule.right + CAPSULE_GAP;
  // `null`: đang hỏi host cũ có phải tiếng Hàn không (vài mili giây), chưa vẽ để khỏi nháy tiếng Anh rồi đổi.
  const maybeKorean = context.locale === "en-US";
  const [korean, setKorean] = useState<boolean | null>(maybeKorean ? null : false);
  useEffect(() => {
    if (!maybeKorean) {
      setKorean(false);
      return;
    }
    let alive = true;
    const giveUp = setTimeout(() => alive && setKorean((current) => current ?? false), HOST_LOCALE_WAIT_MS);
    void hostShowsKorean().then((value) => alive && setKorean(value));
    return () => {
      alive = false;
      clearTimeout(giveUp);
    };
  }, [maybeKorean]);
  // Gọi khi render (trước mọi effect của con): API của Partner trỏ đúng backend host đang dùng và xin nội dung
  // (tên dịch vụ trong đơn) đúng thứ tiếng host đang hiển thị, kể cả tiếng Hàn mà host cũ báo là en-US.
  configureApi({ apiUrl: context.host.apiUrl, deviceName: "ZhaoXi Partner (mini app)", contentLocale: korean ? "ko-KR" : context.locale });
  const host = useMemo<PartnerHost>(() => ({
    // A locale Partner has no copy for (a language the host adds later) reads English, not Vietnamese.
    language: korean ? "ko" : LANGUAGE[context.locale] ?? "en",
    capsuleInset,
    launch: { screen: screen === "messages" ? "messages" : screen === "orders" ? "orders" : undefined, order: order || undefined, organizationId: org || undefined },
    userId,
    // Host cũ chưa có createRoleHandoff: Partner chỉ còn đăng nhập tay.
    createHandoff: typeof bridge.createRoleHandoff === "function" ? async () => (await bridge.createRoleHandoff("partner")).code : null,
    close: bridge.close,
    toast: (message: string) => bridge.toast(message, "success"),
    // Host cũ chưa có getPushToken: Partner tự lấy token qua expo-notifications (shared module) như bản 1.0.0.
    getPushToken: typeof bridge.getPushToken === "function" ? () => bridge.getPushToken() : null,
  }), [context.locale, korean, capsuleInset, screen, order, org, userId, bridge]);
  if (korean === null) return null;
  return <PartnerApp host={host}/>;
}
