"use client";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { ZhaoXiFoundationApp } from "@zhaoxi/platform";
import { ZhaoXiI18nProvider, appLocales } from "@zhaoxi/i18n";
import CustomerOrderAlerts from "./CustomerOrderAlerts";
import SavedSearchAlerts from "./SavedSearchAlerts";
import ServiceWorkerRegistration from "./ServiceWorkerRegistration";

/** Pages anyone must be able to read without the language step or signing in (Google OAuth review, App Store, Google Play). */
const PUBLIC_PAGES = new Set(["/privacy", "/terms"]);

export default function AppProviders({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (PUBLIC_PAGES.has(pathname)) return <ZhaoXiI18nProvider locales={appLocales}>{children}</ZhaoXiI18nProvider>;
  return <ZhaoXiFoundationApp role="customer" locales={appLocales} alerts={<><CustomerOrderAlerts/><SavedSearchAlerts/><ServiceWorkerRegistration/></>}>{children}</ZhaoXiFoundationApp>;
}
