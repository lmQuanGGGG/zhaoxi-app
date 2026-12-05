"use client";

import { apiLocale, type ZhaoXiAppLocale } from "@zhaoxi/i18n";
import { isCachedFresh, revalidateCached } from "./client-cache";
import { readSessionPoint, type SessionPoint } from "./customer-location";

/** Module listings are refetched when older than this (shown instantly from cache meanwhile). */
export const MODULE_SERVICES_TTL_MS = 5 * 60_000;

export function moduleServicesKey(moduleCode: string, locale: ZhaoXiAppLocale, point: SessionPoint | null) {
  const locationKey = point ? `${point.latitude.toFixed(4)}_${point.longitude.toFixed(4)}` : "no-location";
  return `service_browser_${moduleCode}_${locale}_${locationKey}`;
}

/** Fetch a module's nearby services; concurrent callers (prefetch + page) share one request. */
export function loadModuleServices<T>(moduleCode: string, locale: ZhaoXiAppLocale, point: SessionPoint | null): Promise<T[]> {
  return revalidateCached(moduleServicesKey(moduleCode, locale, point), async () => {
    const params = new URLSearchParams({ module: moduleCode, locale: apiLocale(locale), limit: "100" });
    if (point) {
      params.set("lat", String(point.latitude));
      params.set("lng", String(point.longitude));
    }
    const response = await fetch(`/api/customer-nearby-services?${params}`, {
      cache: "no-store",
      headers: { "cache-control": "no-cache" },
    });
    const payload = await response.json();
    return (Array.isArray(payload?.data) ? payload.data : []) as T[];
  });
}

/** Warm the listing before navigation (hover/touch on a module link). */
export function prefetchModuleServices(moduleCode: string, locale: ZhaoXiAppLocale) {
  const point = readSessionPoint();
  if (isCachedFresh(moduleServicesKey(moduleCode, locale, point), MODULE_SERVICES_TTL_MS)) return;
  void loadModuleServices(moduleCode, locale, point).catch(() => {});
}

const MODULE_ROUTE = /^\/services\/([a-z0-9_-]+)$/i;
// Localized routes rendered by ServiceBrowser (see the matching app/<route>/page.tsx).
const SERVICE_BROWSER_ROUTES: Record<string, string> = {
  "/phien-dich": "translation",
  "/cho-trung-quoc": "market",
  "/thue-xe": "car-rental",
  "/ho-chieu-thi-thuc": "visa",
  "/cong-dong": "community",
};

/** Link props that start loading a module listing as soon as the user shows intent to open it. */
export function modulePrefetchProps(href: string | undefined, locale: ZhaoXiAppLocale) {
  const moduleCode = href ? SERVICE_BROWSER_ROUTES[href] || href.match(MODULE_ROUTE)?.[1] : undefined;
  if (!moduleCode || moduleCode === "travel") return {};
  const prefetch = () => prefetchModuleServices(moduleCode, locale);
  return { onPointerEnter: prefetch, onTouchStart: prefetch, onFocus: prefetch };
}
