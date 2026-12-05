"use client";
import Link from "next/link";
import { useZhaoXiSession } from "@zhaoxi/auth";
import SupportChatDesk from "../SupportChatDesk";

// Standalone support chat desk: where staff browser notifications land (/support-chat?thread=<id>),
// and the only page support agents work on.
export default function SupportChatPage() {
  const session = useZhaoXiSession();
  return (
    <main style={{ maxWidth: 1280, margin: "0 auto", padding: 18, minHeight: "100dvh" }}>
      {session?.role !== "support_agent" && <div style={{ marginBottom: 12 }}><Link href="/" style={{ textDecoration: "none", color: "#64748b" }}>← ZhaoXi Admin</Link></div>}
      <SupportChatDesk />
    </main>
  );
}
