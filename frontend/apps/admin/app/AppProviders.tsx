"use client";
import { useEffect, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useZhaoXiSession } from "@zhaoxi/auth";
import { ZhaoXiFoundationApp } from "@zhaoxi/platform";

// Support agents (accounts an admin promoted) sign in here too, but only work the support desk:
// every other admin page sends them to /support-chat. Their API calls are refused by the backend anyway.
const AGENT_PATHS = ["/support-chat", "/auth/"];

function SupportAgentScope({ children }: { children: ReactNode }) {
  const session = useZhaoXiSession();
  const pathname = usePathname() || "/";
  const outside = session?.role === "support_agent" && !AGENT_PATHS.some((p) => pathname.startsWith(p));
  useEffect(() => {
    if (outside) window.location.replace("/support-chat");
  }, [outside]);
  return outside ? null : <>{children}</>;
}

export default function AppProviders({ children }: { children: ReactNode }) {
  return <ZhaoXiFoundationApp role="admin"><SupportAgentScope>{children}</SupportAgentScope></ZhaoXiFoundationApp>;
}
