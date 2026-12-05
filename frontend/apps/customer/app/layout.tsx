import type { Metadata, Viewport } from "next";
import "./globals.css";
import "@zhaoxi/platform/role-sidebar.css";
import "./app-parity.css";
import AppProviders from "./AppProviders";
import { SHARED_SYNC_SCRIPT } from "@zhaoxi/platform/sync";
import { RuntimeGate } from "@zhaoxi/runtime-control";
import PullToRefresh from "./PullToRefresh";


// Sets <html lang> from the saved language before first paint, so the :lang(ko) font
// rules in globals.css apply from the start; later switches update it via saveBrowserLocale.
const LOCALE_LANG_SCRIPT = `try{var l=localStorage.getItem("zhaoxi-locale");if(/^[a-z]{2}-[A-Z]{2}$/.test(l||""))document.documentElement.lang=l}catch(e){}`;

export const metadata: Metadata = { title: "ZhaoXi", description: "ZhaoXi life services." };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: LOCALE_LANG_SCRIPT }} /><script dangerouslySetInnerHTML={{ __html: SHARED_SYNC_SCRIPT }} /></head>
      <body><AppProviders><PullToRefresh/><RuntimeGate app="customer">{children}</RuntimeGate></AppProviders></body>
    </html>
  );
}
