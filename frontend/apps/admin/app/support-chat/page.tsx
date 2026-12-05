"use client";
import Link from "next/link";
import SupportChatDesk from "../SupportChatDesk";

// Standalone support chat desk: where staff browser notifications land (/support-chat?thread=<id>).
export default function SupportChatPage() {
  return (
    <main style={{ maxWidth: 1280, margin: "0 auto", padding: 18, minHeight: "100dvh" }}>
      <div style={{ marginBottom: 12 }}><Link href="/" style={{ textDecoration: "none", color: "#64748b" }}>← ZhaoXi Admin</Link></div>
      <SupportChatDesk />
    </main>
  );
}
