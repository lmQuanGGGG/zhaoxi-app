"use client";
import type { ReactNode } from "react";
import { ZhaoXiFoundationApp } from "@zhaoxi/platform";
import CustomerOrderAlerts from "./CustomerOrderAlerts";
import SavedSearchAlerts from "./SavedSearchAlerts";
import ServiceWorkerRegistration from "./ServiceWorkerRegistration";
export default function AppProviders({ children }: { children: ReactNode }) { return <ZhaoXiFoundationApp role="customer" alerts={<><CustomerOrderAlerts/><SavedSearchAlerts/><ServiceWorkerRegistration/></>}>{children}</ZhaoXiFoundationApp>; }
