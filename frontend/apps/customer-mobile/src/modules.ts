import { localizeServiceModuleName, serviceModuleLabels } from "@zhaoxi/i18n";
import type { ZhaoXiLocale } from "./i18n";
import { router } from "expo-router";
import type { ApiModule } from "./api/types";

export type ServiceGroup = "life" | "food" | "housing" | "travel" | "transport" | "finance" | "community" | "support";

// Mirrors customer-service-presentation.ts in the PWA.
export const moduleCatalog: Array<{ code: string; group: ServiceGroup; description: Record<ZhaoXiLocale, string>; name?: Record<ZhaoXiLocale, string>; url?: string }> = [
  { code: "food", group: "food", description: { "vi-VN": "Món ăn và cửa hàng gần bạn", "en-US": "Food and nearby restaurants", "zh-CN": "餐饮与附近商家", "zh-TW": "餐飲與附近商家", "ko-KR": "음식 및 주변 음식점" } },
  { code: "housing", group: "housing", description: { "vi-VN": "Nhà và phòng tại Đà Nẵng", "en-US": "Homes and rooms in Da Nang", "zh-CN": "岘港住房与房源", "zh-TW": "峴港住房與房源", "ko-KR": "다낭의 집과 방" } },
  { code: "travel", group: "travel", description: { "vi-VN": "Trải nghiệm và lịch trình địa phương", "en-US": "Local experiences and itineraries", "zh-CN": "本地体验与行程", "zh-TW": "本地體驗與行程", "ko-KR": "현지 체험과 여행 일정" } },
  { code: "car-rental", group: "transport", description: { "vi-VN": "Thuê xe và di chuyển", "en-US": "Car rental and transport", "zh-CN": "租车与出行", "zh-TW": "租車與出行", "ko-KR": "렌터카 및 이동" } },
  { code: "visa", group: "travel", description: { "vi-VN": "Hộ chiếu, thị thực và giấy tờ", "en-US": "Passport, visa and documents", "zh-CN": "护照、签证与证件", "zh-TW": "護照、簽證與證件", "ko-KR": "여권, 비자, 서류" } },
  { code: "translation", group: "life", description: { "vi-VN": "Phiên dịch và hỗ trợ ngôn ngữ", "en-US": "Interpretation and language help", "zh-CN": "翻译与语言协助", "zh-TW": "翻譯與語言協助", "ko-KR": "통역 및 언어 지원" } },
  { code: "market", group: "community", description: { "vi-VN": "Hàng hóa và dịch vụ cộng đồng", "en-US": "Community goods and services", "zh-CN": "社区商品与服务", "zh-TW": "社區商品與服務", "ko-KR": "커뮤니티 상품과 서비스" } },
  { code: "community", group: "community", description: { "vi-VN": "Kết nối cộng đồng Người Hoa", "en-US": "Connect with the Chinese community", "zh-CN": "华人社区连接", "zh-TW": "華人社區連結", "ko-KR": "중국인 커뮤니티와 연결" } },
  { code: "payment", group: "finance", description: { "vi-VN": "Thanh toán dịch vụ và hỗ trợ", "en-US": "Service payment and support", "zh-CN": "服务支付与支持", "zh-TW": "服務支付與支援", "ko-KR": "서비스 결제 및 지원" } },
  // App-only entry (not a backend module): the partner streaming site, embedded in-app.
  { code: "entertainment", group: "life", url: "https://cocodrama.trieuhymedia.net", name: { "vi-VN": "Giải trí", "en-US": "Entertainment", "zh-CN": "娱乐", "zh-TW": "娛樂", "ko-KR": "엔터테인먼트" }, description: { "vi-VN": "Phim và chương trình giải trí", "en-US": "Dramas and shows to watch", "zh-CN": "剧集与娱乐节目", "zh-TW": "劇集與娛樂節目", "ko-KR": "드라마와 쇼 보기" } },
  // App-only entry: the store owner's Partner mini app, or partner sign-up for accounts without a store (app/store.tsx).
  { code: "store", group: "life", name: { "vi-VN": "Gian hàng", "en-US": "My store", "zh-CN": "我的店铺", "zh-TW": "我的店鋪", "ko-KR": "내 매장" }, description: { "vi-VN": "Quản lý hoặc đăng ký gian hàng", "en-US": "Manage or open your store", "zh-CN": "管理或开通店铺", "zh-TW": "管理或開通店鋪", "ko-KR": "매장 관리 또는 새로 열기" } },
  { code: "emergency", group: "support", description: { "vi-VN": "Y tế, công an và cứu hộ", "en-US": "Medical, police and rescue", "zh-CN": "医疗、公安与救援", "zh-TW": "醫療、公安與救援", "ko-KR": "의료, 경찰, 구조" } },
];

export type DisplayModule = { code: string; name: string; description: string; group: ServiceGroup };

export function resolveModules(apiModules: ApiModule[] | undefined, locale: ZhaoXiLocale): DisplayModule[] {
  const known = new Map(moduleCatalog.map((item) => [item.code, item]));
  const codes = apiModules?.length ? apiModules.map((item) => item.code).filter((code): code is string => Boolean(code)) : moduleCatalog.map((item) => item.code);
  if (!codes.includes("emergency")) codes.push("emergency");
  // App-only entries always show, right before emergency.
  if (!codes.includes("entertainment")) codes.splice(codes.indexOf("emergency"), 0, "entertainment");
  if (!codes.includes("store")) codes.splice(codes.indexOf("emergency"), 0, "store");
  return codes.map((code) => {
    const api = apiModules?.find((item) => item.code === code);
    const meta = known.get(code);
    return {
      code,
      // Same precedence as the PWA home grid: API name first, then local labels. The API has no
      // Korean (it answers ko-KR in English), so Korean uses the app's own labels when it has one.
      name: (locale === "ko-KR" && (meta?.name?.[locale] || serviceModuleLabels[code]?.[locale])) || api?.name || meta?.name?.[locale] || localizeServiceModuleName(locale, code),
      description: meta?.description[locale] || api?.description || "",
      group: meta?.group || "life",
    };
  });
}

/** Native route for a module tile. */
export function moduleRoute(code: string) {
  if (code === "emergency") return "/emergency" as const;
  if (code === "payment") return "/payments" as const;
  return `/services/${code}` as const;
}

/** Open a module: partner web services embed in-app, the rest go to their native route. */
export function openModule(code: string) {
  if (code === "store") return router.push("/store");
  if (moduleCatalog.find((item) => item.code === code)?.url) return router.push(`/embed/${code}`);
  return router.push(moduleRoute(code));
}
