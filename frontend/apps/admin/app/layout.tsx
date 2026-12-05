import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./admin-theme.css";
import AppProviders from "./AppProviders";
import { SHARED_SYNC_SCRIPT } from "@zhaoxi/platform/sync";
import { RuntimeGate } from "@zhaoxi/runtime-control";


export const metadata: Metadata = {
  title: "ZhaoXi Admin",
  description: "ZhaoXi Administration Center",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f3f6f5",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: SHARED_SYNC_SCRIPT }} /></head>
      <body><AppProviders><RuntimeGate app="admin">{children}</RuntimeGate></AppProviders></body>
    </html>
  );
}