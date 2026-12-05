import type { Metadata, Viewport } from "next";
import "./globals.css";
import "@zhaoxi/platform/role-sidebar.css";
import "./partner-theme.css";
import AppProviders from "./AppProviders";
import { SHARED_SYNC_SCRIPT } from "@zhaoxi/platform/sync";
import { RuntimeGate } from "@zhaoxi/runtime-control";
import PullToRefresh from "./PullToRefresh";


export const metadata: Metadata = {
  title: "ZhaoXi Partner",
  description: "ZhaoXi Partner Center",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#00323a",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: SHARED_SYNC_SCRIPT }} /></head>
      <body><AppProviders><PullToRefresh/><RuntimeGate app="partner">{children}</RuntimeGate></AppProviders></body>
    </html>
  );
}
