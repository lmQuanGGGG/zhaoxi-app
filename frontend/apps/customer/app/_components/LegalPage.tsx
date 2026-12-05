"use client";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { useZhaoXiAppLocale, type ZhaoXiAppLocale } from "@zhaoxi/i18n";
import { LEGAL_COPY, LEGAL_UPDATED_AT, SUPPORT_ZALO, type LegalDoc } from "./legal-copy";

const LOCALE_LABELS: [ZhaoXiAppLocale, string][] = [["vi-VN", "Tiếng Việt"], ["en-US", "English"], ["zh-CN", "简体中文"], ["zh-TW", "繁體中文"], ["ko-KR", "한국어"]];

const noSubscription = () => () => {};
/** `?lang=` first, then the language saved by the app; null when neither names a language these pages have. */
function readInitialLocale(): ZhaoXiAppLocale | null {
  const fromUrl = new URLSearchParams(window.location.search).get("lang");
  if (fromUrl && fromUrl in LEGAL_COPY) return fromUrl as ZhaoXiAppLocale;
  try {
    const stored = window.localStorage.getItem("zhaoxi-locale");
    return stored && stored in LEGAL_COPY ? (stored as ZhaoXiAppLocale) : null;
  } catch {
    return null;
  }
}

/** Public legal pages (privacy policy, terms of use): readable without signing in, linked from login and app stores. */
export default function LegalPage({ doc }: { doc: LegalDoc }) {
  const { setLocale } = useZhaoXiAppLocale();
  // Visitors who never picked a language (reviewers, store links) read Vietnamese; `?lang=en-US` picks one explicitly.
  const initial = useSyncExternalStore(noSubscription, readInitialLocale, () => null);
  const [chosen, setChosen] = useState<ZhaoXiAppLocale | null>(null);
  const active = chosen ?? initial ?? "vi-VN";
  const copy = LEGAL_COPY[active] ?? LEGAL_COPY["vi-VN"];
  const page = copy[doc];
  const other: LegalDoc = doc === "privacy" ? "terms" : "privacy";
  return (
    <main style={{ minHeight: "100dvh", background: "linear-gradient(180deg,#eef7f2 0%,#f7faf8 240px)", padding: "28px 16px 56px" }}>
      <article style={{ width: "min(100%,760px)", margin: "0 auto", padding: "28px 24px", borderRadius: 24, background: "#fff", boxShadow: "0 18px 48px rgba(15,60,40,.08)", color: "#1f2a24", lineHeight: 1.65 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, justifyContent: "space-between" }}>
          <Link href="/" style={{ color: "#0b8f55", fontWeight: 700, textDecoration: "none", fontSize: 14 }}>← ZhaoXi</Link>
          <nav style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {LOCALE_LABELS.map(([value, label]) => (
              <button key={value} type="button" onClick={() => { setChosen(value); setLocale(value); }}
                style={{ border: 0, borderRadius: 999, padding: "5px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer", background: value === active ? "#0b8f55" : "#eef5f1", color: value === active ? "#fff" : "#1f2a24" }}>{label}</button>
            ))}
          </nav>
        </div>
        <h1 style={{ margin: "14px 0 4px", fontSize: 28, lineHeight: 1.25 }}>{page.title}</h1>
        <p style={{ margin: 0, color: "#64748b", fontSize: 14 }}>{copy.updated}: {LEGAL_UPDATED_AT}</p>
        <p style={{ marginTop: 18 }}>{page.intro}</p>
        {page.sections.map(section => (
          <section key={section.heading} style={{ marginTop: 22 }}>
            <h2 style={{ fontSize: 18, margin: "0 0 6px" }}>{section.heading}</h2>
            {section.body.map(paragraph => <p key={paragraph} style={{ margin: "0 0 8px" }}>{paragraph}</p>)}
          </section>
        ))}
        <section style={{ marginTop: 22 }}>
          <h2 style={{ fontSize: 18, margin: "0 0 6px" }}>{copy.contactHeading}</h2>
          <p style={{ margin: 0 }}>{copy.contactBody} <a href={`https://zalo.me/${SUPPORT_ZALO}`} style={{ color: "#0b8f55", fontWeight: 700 }}>Zalo {SUPPORT_ZALO}</a></p>
        </section>
        <p style={{ marginTop: 28, fontSize: 14 }}><Link href={`/${other}`} style={{ color: "#0b8f55", fontWeight: 700 }}>{copy[other].title}</Link></p>
      </article>
    </main>
  );
}
