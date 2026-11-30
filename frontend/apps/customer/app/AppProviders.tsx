"use client";
import type { ReactNode } from "react";
import { ZhaoXiFoundationApp } from "@zhaoxi/platform";
import { appLocales } from "@zhaoxi/i18n";
import CustomerOrderAlerts from "./CustomerOrderAlerts";
import SavedSearchAlerts from "./SavedSearchAlerts";
export default function AppProviders({ children }: { children: ReactNode }) { return <ZhaoXiFoundationApp role="customer" locales={appLocales} alerts={<><CustomerOrderAlerts/><SavedSearchAlerts/></>}>{children}</ZhaoXiFoundationApp>; }
