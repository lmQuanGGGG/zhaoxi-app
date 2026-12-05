"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export const supportedLocales = ["zh-CN", "zh-TW", "vi-VN", "en-US"] as const;
export type ZhaoXiLocale = (typeof supportedLocales)[number];
export const DEFAULT_LOCALE: ZhaoXiLocale = "zh-CN";
export const LOCALE_STORAGE_KEY = "zhaoxi-locale";
export const LOCALE_COOKIE_KEY = "zhaoxi_locale";

/**
 * Locales of the native customer app. It ships Korean on top of the four web
 * locales; the web channels (customer PWA, partner, admin) stay on
 * `supportedLocales` until their copy is translated too. Shared lookups below
 * accept the wider type so the app gets Korean seed labels and statuses.
 */
export const appLocales = [...supportedLocales, "ko-KR"] as const;
export type ZhaoXiAppLocale = (typeof appLocales)[number];

export function normalizeAppLocale(value?: string | null): ZhaoXiAppLocale {
  return appLocales.includes(value as ZhaoXiAppLocale) ? (value as ZhaoXiAppLocale) : DEFAULT_LOCALE;
}

export const localeNames: Record<ZhaoXiLocale, string> = {
  "zh-CN": "简体中文",
  "zh-TW": "繁體中文",
  "vi-VN": "Tiếng Việt",
  "en-US": "English",
};

/** Language picker labels for the channels that also ship Korean. */
export const appLocaleNames: Record<ZhaoXiAppLocale, string> = { ...localeNames, "ko-KR": "한국어" };

/**
 * Locale to send to the backend wherever it stores the value or answers with its own copy.
 * Backend messages, `languages` rows and the `preferred_locale` / `service_requests.locale`
 * foreign keys only know the four web locales, so a Korean interface asks for English there.
 * Catalog reads use `catalogLocale` instead.
 */
export function apiLocale(locale: ZhaoXiAppLocale): ZhaoXiLocale {
  return locale === "ko-KR" ? "en-US" : locale;
}

/**
 * Locale for catalog reads: service, service-group and store names in lists, details, orders,
 * search and inboxes. The backend answers ko-KR with Korean names and falls back to English, row by
 * row, where a service has none, so these requests send the interface language itself. Anything the
 * backend stores (orders, inquiries, sign-in, profile) keeps `apiLocale`.
 */
export function catalogLocale(locale: ZhaoXiAppLocale): ZhaoXiAppLocale {
  return locale;
}


/**
 * Sign-in errors by backend error code. The backend words these in Vietnamese only, so the
 * web and the customer app show their own text for the codes they know and keep the backend
 * message for anything else.
 */
const authErrorMessages: Record<ZhaoXiAppLocale, Record<string, string>> = {
  "vi-VN": {
    USERNAME_INVALID: "Tên đăng nhập gồm 3–64 ký tự: chữ cái, số, dấu chấm, @, gạch dưới hoặc gạch ngang.",
    PASSWORD_TOO_SHORT: "Mật khẩu phải có ít nhất 6 ký tự.",
    USERNAME_EXISTS: "Tên đăng nhập này đã được sử dụng. Vui lòng chọn tên khác hoặc chuyển sang Đăng nhập.",
    ACCOUNT_DISABLED: "Tài khoản hiện đang bị khóa.",
    PASSWORD_INCORRECT: "Mật khẩu không chính xác.",
    ACCOUNT_NOT_FOUND: "Tên đăng nhập không tồn tại. Vui lòng chuyển sang Đăng ký.",
    ACCOUNT_LOGIN_FAILED: "Không thể đăng nhập bằng tài khoản.",
    PIN_INVALID: "Mã PIN phải gồm đúng 6 chữ số.",
    LOGIN_INVALID: "Tên đăng nhập hoặc số điện thoại và mã PIN 6 số là bắt buộc.",
    LOGIN_FAILED: "Mã PIN hoặc thông tin đăng nhập không chính xác, hoặc tài khoản chưa thiết lập mã PIN.",
    PIN_LOCKED: "Quá nhiều lần thử sai. Vui lòng thử lại sau 15 phút.",
  },
  "en-US": {
    USERNAME_INVALID: "A username has 3–64 characters: letters, digits, dots, @, underscores or hyphens.",
    PASSWORD_TOO_SHORT: "The password must have at least 6 characters.",
    USERNAME_EXISTS: "This username is already taken. Choose another one or switch to Sign in.",
    ACCOUNT_DISABLED: "This account is currently locked.",
    PASSWORD_INCORRECT: "Incorrect password.",
    ACCOUNT_NOT_FOUND: "This username does not exist. Switch to Sign up.",
    ACCOUNT_LOGIN_FAILED: "Could not sign in with this account.",
    PIN_INVALID: "The PIN must be exactly 6 digits.",
    LOGIN_INVALID: "Enter your username or phone number and your 6-digit PIN.",
    LOGIN_FAILED: "The PIN or sign-in details are incorrect, or this account has no PIN yet.",
    PIN_LOCKED: "Too many wrong attempts. Try again in 15 minutes.",
  },
  "zh-CN": {
    USERNAME_INVALID: "用户名为 3–64 个字符：字母、数字、点、@、下划线或连字符。",
    PASSWORD_TOO_SHORT: "密码至少需要 6 个字符。",
    USERNAME_EXISTS: "该用户名已被使用，请换一个或切换到登录。",
    ACCOUNT_DISABLED: "该账号目前已被锁定。",
    PASSWORD_INCORRECT: "密码不正确。",
    ACCOUNT_NOT_FOUND: "用户名不存在，请切换到注册。",
    ACCOUNT_LOGIN_FAILED: "无法使用该账号登录。",
    PIN_INVALID: "PIN 码必须是 6 位数字。",
    LOGIN_INVALID: "请输入用户名或手机号以及 6 位 PIN 码。",
    LOGIN_FAILED: "PIN 码或登录信息不正确，或该账号尚未设置 PIN 码。",
    PIN_LOCKED: "错误次数过多，请 15 分钟后再试。",
  },
  "zh-TW": {
    USERNAME_INVALID: "使用者名稱為 3–64 個字元：字母、數字、點、@、底線或連字號。",
    PASSWORD_TOO_SHORT: "密碼至少需要 6 個字元。",
    USERNAME_EXISTS: "此使用者名稱已被使用，請換一個或切換到登入。",
    ACCOUNT_DISABLED: "此帳號目前已被鎖定。",
    PASSWORD_INCORRECT: "密碼不正確。",
    ACCOUNT_NOT_FOUND: "使用者名稱不存在，請切換到註冊。",
    ACCOUNT_LOGIN_FAILED: "無法使用此帳號登入。",
    PIN_INVALID: "PIN 碼必須是 6 位數字。",
    LOGIN_INVALID: "請輸入使用者名稱或手機號碼以及 6 位 PIN 碼。",
    LOGIN_FAILED: "PIN 碼或登入資訊不正確，或此帳號尚未設定 PIN 碼。",
    PIN_LOCKED: "錯誤次數過多，請 15 分鐘後再試。",
  },
  "ko-KR": {
    USERNAME_INVALID: "아이디는 3~64자의 영문자, 숫자, 마침표, @, 밑줄 또는 하이픈으로 입력해 주세요.",
    PASSWORD_TOO_SHORT: "비밀번호는 6자 이상이어야 합니다.",
    USERNAME_EXISTS: "이미 사용 중인 아이디입니다. 다른 아이디를 선택하거나 로그인으로 전환해 주세요.",
    ACCOUNT_DISABLED: "현재 잠긴 계정입니다.",
    PASSWORD_INCORRECT: "비밀번호가 올바르지 않습니다.",
    ACCOUNT_NOT_FOUND: "존재하지 않는 아이디입니다. 회원가입으로 전환해 주세요.",
    ACCOUNT_LOGIN_FAILED: "이 계정으로 로그인할 수 없습니다.",
    PIN_INVALID: "PIN은 숫자 6자리여야 합니다.",
    LOGIN_INVALID: "아이디 또는 전화번호와 6자리 PIN을 입력해 주세요.",
    LOGIN_FAILED: "PIN 또는 로그인 정보가 올바르지 않거나, PIN이 설정되지 않은 계정입니다.",
    PIN_LOCKED: "잘못된 시도가 너무 많습니다. 15분 후에 다시 시도해 주세요.",
  },
};
/** The interface-language text for a backend sign-in error code, or undefined for a code it does not cover. */
export function authErrorMessage(locale: ZhaoXiAppLocale, code?: string | null): string | undefined {
  return code ? authErrorMessages[locale]?.[code] : undefined;
}

export const organizationLabels: Record<string, Record<ZhaoXiAppLocale, string>> = {
  "ZX-FOOD-001": { "zh-CN": "川渝老火锅", "zh-TW": "川渝老火鍋", "vi-VN": "Quán Lẩu Tứ Xuyên", "en-US": "Sichuan Hotpot", "ko-KR": "쓰촨 훠궈" },
  "ZX-LIFE-001": { "zh-CN": "赵喜生活服务中心", "zh-TW": "趙喜生活服務中心", "vi-VN": "Trung tâm dịch vụ ZhaoXi", "en-US": "ZhaoXi Life Service Center", "ko-KR": "ZhaoXi 생활 서비스 센터" },
  "ZX-TRAVEL-001": { "zh-CN": "岘港华旅", "zh-TW": "峴港華旅", "vi-VN": "Du lịch Hoa Việt Đà Nẵng", "en-US": "Da Nang Chinese Travel", "ko-KR": "다낭 중화 여행" },
  "ZX-HOME-001": { "zh-CN": "安居岘港", "zh-TW": "安居峴港", "vi-VN": "An Cư Đà Nẵng", "en-US": "Da Nang Housing", "ko-KR": "다낭 하우징" },
};

export function localizeOrganizationName(locale: ZhaoXiAppLocale, code?: string | null, fallback?: string | null, metadata?: Record<string, unknown> | null) {
  const localized = metadata?.localizedNames;
  const seedLabels = code ? Object.values(organizationLabels[code] || {}) : [];
  if (localized && typeof localized === "object") {
    const value = (localized as Record<string, unknown>)[locale];
    const localizedName = typeof value === "string" ? value.trim() : "";
    // Do not let an old seeded/demo translation overwrite a merchant's real,
    // saved brand name after they change their store profile.
    if (localizedName && !(fallback && !seedLabels.includes(fallback.trim()) && seedLabels.includes(localizedName))) return localizedName;
  }
  // A merchant's saved name always wins. Demo labels are only a fallback for
  // seed records that do not yet have a real store name.
  if (fallback && fallback.trim() !== "川渝老火锅" && fallback.trim() !== "川渝老火鍋") return fallback.trim();
  if (code && organizationLabels[code]) return organizationLabels[code][locale];
  if (fallback && (fallback.trim() === "川渝老火锅" || fallback.trim() === "川渝老火鍋")) {
    return organizationLabels["ZX-FOOD-001"][locale];
  }
  return fallback || code || "ZhaoXi";
}

export const serviceNameLabels: Record<string, Record<ZhaoXiAppLocale, string>> = {
  "a1-藤椒鸡块": { "zh-CN": "A1 - 藤椒鸡块", "zh-TW": "A1 - 藤椒雞塊", "vi-VN": "A1 - Gà giòn tiêu Tứ Xuyên", "en-US": "A1 - Sichuan Pepper Chicken Bites", "ko-KR": "A1 - 쓰촨 산초 치킨 너겟" },
  "a2-避风塘蟹堡": { "zh-CN": "A2 - 避风塘蟹堡", "zh-TW": "A2 - 避風塘蟹堡", "vi-VN": "A2 - Burger cua lột Hong Kong", "en-US": "A2 - Typhoon Shelter Crab Burger", "ko-KR": "A2 - 홍콩식 마늘 크랩 버거" },
  "a3-孜然鸭肉堡": { "zh-CN": "A3 - 孜然鸭肉堡", "zh-TW": "A3 - 孜然鴨肉堡", "vi-VN": "A3 - Burger vịt nướng thì là", "en-US": "A3 - Cumin Roast Duck Burger", "ko-KR": "A3 - 쯔란 오리구이 버거" },
  "a4-板烧凤梨堡": { "zh-CN": "A4 - 板烧凤梨堡", "zh-TW": "A4 - 板燒鳳梨堡", "vi-VN": "A4 - Burger gà nướng dứa", "en-US": "A4 - Grilled Pineapple Chicken Burger", "ko-KR": "A4 - 파인애플 치킨구이 버거" },
  "a5-香辣鸡腿堡": { "zh-CN": "A5 - 香辣鸡腿堡", "zh-TW": "A5 - 香辣雞腿堡", "vi-VN": "A5 - Burger đùi gà cay", "en-US": "A5 - Spicy Chicken Leg Burger", "ko-KR": "A5 - 매콤 치킨 다리살 버거" },
  "a6-双拼鸡虾堡": { "zh-CN": "A6 - 双拼鸡虾堡", "zh-TW": "A6 - 雙拼雞蝦堡", "vi-VN": "A6 - Burger đôi gà & tôm", "en-US": "A6 - Double Chicken & Shrimp Burger", "ko-KR": "A6 - 치킨 & 새우 더블 버거" },
  "a7-鳕鱼堡": { "zh-CN": "A7 - 鳕鱼堡", "zh-TW": "A7 - 鱈魚堡", "vi-VN": "A7 - Burger cá tuyết chiên giòn", "en-US": "A7 - Crispy Cod Fish Burger", "ko-KR": "A7 - 바삭한 대구살 버거" },
  "a8-奥尔良鸡腿堡": { "zh-CN": "A8 - 奥尔良鸡腿堡", "zh-TW": "A8 - 奧爾良雞腿堡", "vi-VN": "A8 - Burger gà New Orleans", "en-US": "A8 - Orleans Chicken Leg Burger", "ko-KR": "A8 - 오를레앙 치킨 다리살 버거" },
  "a9-培根煎蛋堡": { "zh-CN": "A9 - 培根煎蛋堡", "zh-TW": "A9 - 培根煎蛋堡", "vi-VN": "A9 - Burger thịt xông khói trứng", "en-US": "A9 - Bacon & Egg Burger", "ko-KR": "A9 - 베이컨 에그 버거" },
  "a10-老北京鸡肉卷": { "zh-CN": "A10 - 老北京鸡肉卷", "zh-TW": "A10 - 老北京雞肉卷", "vi-VN": "A10 - Cuộn gà Bắc Kinh truyền thống", "en-US": "A10 - Beijing Chicken Wrap", "ko-KR": "A10 - 베이징 치킨 랩" },
  "a11-墨西哥鸡肉卷": { "zh-CN": "A11 - 墨西哥鸡肉卷", "zh-TW": "A11 - 墨西哥雞肉卷", "vi-VN": "A11 - Cuộn gà kiểu Mexico", "en-US": "A11 - Mexican Chicken Wrap", "ko-KR": "A11 - 멕시칸 치킨 랩" },
};

export function localizeServiceName(locale: ZhaoXiAppLocale, name?: string | null, code?: string | null): string {
  if (!name) return code || "";
  const key = name.toLowerCase().replace(/[\s–—-]+/g, "-");
  if (serviceNameLabels[key]?.[locale]) {
    return serviceNameLabels[key][locale];
  }
  const cleanKey = name.toLowerCase().replace(/[\s–—-]+/g, "");
  for (const [k, v] of Object.entries(serviceNameLabels)) {
    if (k.replace(/-/g, "") === cleanKey) {
      return v[locale];
    }
  }
  return name;
}


export const serviceModuleLabels: Record<string, Record<ZhaoXiAppLocale, string>> = {
  food:{"zh-CN":"外卖订餐","zh-TW":"外賣訂餐","vi-VN":"Đặt món","en-US":"Food delivery","ko-KR":"음식 배달"},
  housing:{"zh-CN":"岘港租房","zh-TW":"峴港租房","vi-VN":"Thuê nhà","en-US":"Housing","ko-KR":"집 임대"},
  visa:{"zh-CN":"护照签证","zh-TW":"護照簽證","vi-VN":"Hộ chiếu – thị thực","en-US":"Passport & visa","ko-KR":"여권·비자"},
  "car-rental":{"zh-CN":"租车服务","zh-TW":"租車服務","vi-VN":"Thuê xe","en-US":"Car rental","ko-KR":"렌터카"},
  translation:{"zh-CN":"翻译服务","zh-TW":"翻譯服務","vi-VN":"Phiên dịch","en-US":"Translation","ko-KR":"통역·번역"},
  travel:{"zh-CN":"旅游服务","zh-TW":"旅遊服務","vi-VN":"Du lịch","en-US":"Travel","ko-KR":"여행"},
  payment:{"zh-CN":"支付服务","zh-TW":"支付服務","vi-VN":"Thanh toán","en-US":"Payments","ko-KR":"결제"},
  community:{"zh-CN":"华人社区","zh-TW":"華人社區","vi-VN":"Cộng đồng","en-US":"Community","ko-KR":"커뮤니티"},
  market:{"zh-CN":"华人商城","zh-TW":"華人商城","vi-VN":"Chợ Người Hoa","en-US":"Community market","ko-KR":"커뮤니티 마켓"},
  emergency:{"zh-CN":"紧急帮助","zh-TW":"緊急幫助","vi-VN":"Hỗ trợ khẩn cấp","en-US":"Emergency help","ko-KR":"긴급 지원"},
};
export function localizeServiceModuleName(locale: ZhaoXiAppLocale, code?: string | null, fallback?: string | null) {
  return (code && serviceModuleLabels[code]?.[locale]) || fallback || code || "ZhaoXi";
}

export function normalizeLocale(value?: string | null): ZhaoXiLocale {
  return supportedLocales.includes(value as ZhaoXiLocale) ? (value as ZhaoXiLocale) : DEFAULT_LOCALE;
}

export function readBrowserLocale(): ZhaoXiLocale {
  if (typeof window === "undefined") return DEFAULT_LOCALE;
  return normalizeLocale(window.localStorage.getItem(LOCALE_STORAGE_KEY));
}

export function saveBrowserLocale(locale: ZhaoXiAppLocale) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  document.cookie = `${LOCALE_COOKIE_KEY}=${encodeURIComponent(locale)}; Max-Age=31536000; Path=/; SameSite=Lax`;
  document.documentElement.lang = locale;
  window.dispatchEvent(new CustomEvent("zhaoxi:locale", { detail: locale }));
}

export function pickText<T>(locale: ZhaoXiLocale, values: Record<ZhaoXiLocale, T>): T {
  return values[locale] ?? values[DEFAULT_LOCALE];
}

export const statusLabels: Record<ZhaoXiAppLocale, Record<string, string>> = {
  "zh-CN": { new:"新请求", reviewing:"审核中", assigned:"等待商家接单", accepted:"商家已接单", in_progress:"处理中", waiting_customer:"等待客户", completed:"已完成", cancelled:"已取消", rejected:"商家已拒绝" },
  "zh-TW": { new:"新請求", reviewing:"審核中", assigned:"等待商家接單", accepted:"商家已接單", in_progress:"處理中", waiting_customer:"等待客戶", completed:"已完成", cancelled:"已取消", rejected:"商家已拒絕" },
  "vi-VN": { new:"Yêu cầu mới", reviewing:"Đang xem xét", assigned:"Chờ đối tác tiếp nhận", accepted:"Đối tác đã nhận", in_progress:"Đang xử lý", waiting_customer:"Chờ khách hàng", completed:"Hoàn thành", cancelled:"Đã hủy", rejected:"Đối tác từ chối" },
  "en-US": { new:"New request", reviewing:"Under review", assigned:"Waiting for partner", accepted:"Accepted by partner", in_progress:"In progress", waiting_customer:"Waiting for customer", completed:"Completed", cancelled:"Cancelled", rejected:"Rejected by partner" },
  "ko-KR": { new:"새 요청", reviewing:"검토 중", assigned:"파트너 수락 대기", accepted:"파트너 수락 완료", in_progress:"처리 중", waiting_customer:"고객 확인 대기", completed:"완료", cancelled:"취소됨", rejected:"파트너 거절" },
};

type I18nContextValue = {
  locale: ZhaoXiAppLocale;
  /** Locales this channel offers; drives every language picker under the provider. */
  locales: readonly ZhaoXiAppLocale[];
  setLocale: (locale: ZhaoXiAppLocale) => void;
};

const I18nContext = createContext<I18nContextValue>({ locale: DEFAULT_LOCALE, locales: supportedLocales, setLocale: () => undefined });

/**
 * `locales` is the set a channel has translated. Partner and admin keep the
 * default four; the customer web passes `appLocales` to add Korean. A stored
 * value outside the set falls back to the default locale.
 */
export function ZhaoXiI18nProvider({ children, locales = supportedLocales }: { children: ReactNode; locales?: readonly ZhaoXiAppLocale[] }) {
  const [locale, setLocaleState] = useState<ZhaoXiAppLocale>(DEFAULT_LOCALE);
  useEffect(() => {
    const pick = (value?: string | null): ZhaoXiAppLocale => (locales.includes(value as ZhaoXiAppLocale) ? (value as ZhaoXiAppLocale) : DEFAULT_LOCALE);
    setLocaleState(pick(window.localStorage.getItem(LOCALE_STORAGE_KEY)));
    const sync = (event: Event) => setLocaleState(pick((event as CustomEvent<string>).detail || window.localStorage.getItem(LOCALE_STORAGE_KEY)));
    window.addEventListener("zhaoxi:locale", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("zhaoxi:locale", sync);
      window.removeEventListener("storage", sync);
    };
  }, [locales]);
  const value = useMemo(() => ({ locale, locales, setLocale: (next: ZhaoXiAppLocale) => { saveBrowserLocale(next); setLocaleState(next); } }), [locale, locales]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/**
 * Four-locale view of the current language, for code that has no Korean copy
 * (partner, admin, untranslated shared widgets). Under a provider that offers
 * Korean it reports English rather than an unknown key.
 */
export function useZhaoXiLocale(): { locale: ZhaoXiLocale; setLocale: (locale: ZhaoXiLocale) => void } {
  const value = useContext(I18nContext);
  return { locale: apiLocale(value.locale), setLocale: value.setLocale };
}

/** Full view, Korean included, plus the locales the channel offers. */
export function useZhaoXiAppLocale() {
  return useContext(I18nContext);
}
