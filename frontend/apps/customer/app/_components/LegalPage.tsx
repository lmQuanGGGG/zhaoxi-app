"use client";
import Link from "next/link";
import { useState, useSyncExternalStore, type CSSProperties } from "react";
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

// Same look as the app's pushed screens: petrol band fading into white, glass controls, one borderless white sheet.
const HEADER_FADE = "linear-gradient(180deg,#00323A 0%,#033F47 22%,#3F8285 48%,#8EBDBC 70%,#D5E8E6 86%,#FFFFFF 100%)";
const glass: CSSProperties = { background: "rgba(255,255,255,.16)", backdropFilter: "blur(18px) saturate(160%)", WebkitBackdropFilter: "blur(18px) saturate(160%)", border: 0, boxShadow: "inset 0 1px 0 rgba(255,255,255,.28)", color: "#fff" };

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
    <main style={{ minHeight: "100dvh", background: "#fff", color: "#14251f" }}>
      <header style={{ background: HEADER_FADE, padding: "max(18px, env(safe-area-inset-top)) 16px 96px" }}>
        <div style={{ width: "min(100%,760px)", margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <Link href="/" aria-label="ZhaoXi" style={{ ...glass, width: 42, height: 42, borderRadius: 999, display: "grid", placeItems: "center", textDecoration: "none" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
          </Link>
          <label style={{ ...glass, position: "relative", borderRadius: 999, padding: "9px 34px 9px 14px", fontSize: 13, fontWeight: 700 }}>
            {LOCALE_LABELS.find(([value]) => value === active)?.[1]}
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" style={{ position: "absolute", right: 13, top: "50%", transform: "translateY(-50%)" }}><path d="M6 9l6 6 6-6" /></svg>
            <select aria-label="Language" value={active} onChange={event => { const next = event.target.value as ZhaoXiAppLocale; setChosen(next); setLocale(next); }}
              style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer", width: "100%", height: "100%" }}>
              {LOCALE_LABELS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
        <div style={{ width: "min(100%,760px)", margin: "26px auto 0", color: "#fff" }}>
          <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: ".22em", opacity: .72 }}>ZHAOXI</p>
          <h1 style={{ margin: "6px 0 4px", fontSize: 30, lineHeight: 1.2, fontWeight: 800 }}>{page.title}</h1>
          <p style={{ margin: 0, fontSize: 14, opacity: .82 }}>{copy.updated}: {LEGAL_UPDATED_AT}</p>
        </div>
      </header>
      <article style={{ width: "min(calc(100% - 32px),760px)", margin: "-64px auto 48px", padding: "26px 22px 30px", borderRadius: 28, background: "#fff", boxShadow: "0 14px 40px rgba(0,50,58,.08)", lineHeight: 1.7, fontSize: 15 }}>
        <p style={{ margin: 0, color: "#3d5149" }}>{page.intro}</p>
        {page.sections.map(section => (
          <section key={section.heading} style={{ marginTop: 26 }}>
            <h2 style={{ fontSize: 17, fontWeight: 800, margin: "0 0 8px" }}>{section.heading}</h2>
            {section.body.map(paragraph => <p key={paragraph} style={{ margin: "0 0 8px", color: "#3d5149" }}>{paragraph}</p>)}
          </section>
        ))}
        <section style={{ marginTop: 26 }}>
          <h2 style={{ fontSize: 17, fontWeight: 800, margin: "0 0 8px" }}>{copy.contactHeading}</h2>
          <p style={{ margin: 0, color: "#3d5149" }}>{copy.contactBody} <a href={`https://zalo.me/${SUPPORT_ZALO}`} style={{ color: "#033F47", fontWeight: 800 }}>Zalo {SUPPORT_ZALO}</a></p>
        </section>
        <p style={{ margin: "30px 0 0", paddingTop: 18, boxShadow: "0 -1px 0 rgba(0,50,58,.06)" }}>
          <Link href={`/${other}`} style={{ color: "#033F47", fontWeight: 800, textDecoration: "none" }}>{copy[other].title} →</Link>
        </p>
      </article>
    </main>
  );
}
