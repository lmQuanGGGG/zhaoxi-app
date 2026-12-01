export const SUPPORTED_LOCALES = ["zh-CN", "zh-TW", "vi-VN", "en-US"] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: SupportedLocale = "zh-CN";

/**
 * Client locales the backend has no interface copy for, served as the closest
 * supported one. The apps ship Korean; backend messages, saved preferences and
 * order locales stay in these four languages, so Korean users get English there.
 * Catalog names are the exception: see `CONTENT_LOCALES`.
 */
const LOCALE_FALLBACKS: Record<string, SupportedLocale> = { ko: "en-US" };

/** Maps a not-yet-supported client locale (e.g. "ko-KR") to its fallback and returns anything else unchanged. */
export function withLocaleFallback(value: string): string {
  return LOCALE_FALLBACKS[value.toLowerCase().split(/[-_]/)[0]] ?? value;
}

export function normalizeLocale(value?: string | null): SupportedLocale {
  if (!value) return DEFAULT_LOCALE;
  const exact = SUPPORTED_LOCALES.find((locale) => locale.toLowerCase() === value.toLowerCase());
  if (exact) return exact;
  const lower = value.toLowerCase();
  if (lower.startsWith("zh-tw") || lower.startsWith("zh-hk") || lower.startsWith("zh-hant")) return "zh-TW";
  if (lower.startsWith("zh")) return "zh-CN";
  if (lower.startsWith("vi")) return "vi-VN";
  if (lower.startsWith("en")) return "en-US";
  const fallback = LOCALE_FALLBACKS[lower.split(/[-_]/)[0]];
  return fallback ?? DEFAULT_LOCALE;
}

export function localeFromRequest(request: Request): SupportedLocale {
  const url = new URL(request.url);
  const queryLocale = url.searchParams.get("locale");
  if (queryLocale) return normalizeLocale(queryLocale);
  return normalizeLocale(request.headers.get("accept-language")?.split(",")[0]);
}

/**
 * Locales the service catalog (service and service-group names, summaries and
 * descriptions) can be read in. Korean exists only as catalog content, so it is
 * kept apart from `SupportedLocale`: every `Record<SupportedLocale, …>` copy
 * table and every column that stores a locale keeps its four languages.
 */
export const CONTENT_LOCALES = [...SUPPORTED_LOCALES, "ko-KR"] as const;
export type ContentLocale = (typeof CONTENT_LOCALES)[number];

/** `normalizeLocale`, except that a Korean client keeps Korean. */
export function normalizeContentLocale(value?: string | null): ContentLocale {
  if (value && value.toLowerCase().split(/[-_]/)[0] === "ko") return "ko-KR";
  return normalizeLocale(value);
}

/** The supported locale whose row stands in when a catalog row has no translation in `locale`. */
export function contentLocaleFallback(locale: string): SupportedLocale {
  return normalizeLocale(locale);
}

/** True for a locale that only the catalog knows ("ko-KR"); its queries need the row-by-row fallback. */
export function isContentOnlyLocale(locale: string): boolean {
  return (CONTENT_LOCALES as readonly string[]).includes(locale) && !(SUPPORTED_LOCALES as readonly string[]).includes(locale);
}

/** `localeFromRequest` for catalog reads: `?locale=ko-KR` (or a Korean Accept-Language) asks for Korean names. */
export function contentLocaleFromRequest(request: Request): ContentLocale {
  const queryLocale = new URL(request.url).searchParams.get("locale");
  if (queryLocale) return normalizeContentLocale(queryLocale);
  return normalizeContentLocale(request.headers.get("accept-language")?.split(",")[0]);
}
