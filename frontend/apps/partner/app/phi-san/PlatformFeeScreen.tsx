"use client";

/*
 * "Phí sàn" of the current store: trial dates, status, and the PayOS VietQR to pay the fee right on the page
 * (never PayOS's hosted page). The money goes to ZhaoXi's PayOS account; the PayOS webhook records the payment,
 * and this screen polls every 4 s while the QR is open, so nothing is confirmed by hand.
 */

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useSearchParams } from "next/navigation";
import { useZhaoXiSession } from "@zhaoxi/auth";
import { useZhaoXiAppLocale } from "@zhaoxi/i18n";
import { Art3D } from "@zhaoxi/ui";
import { formatFee, formatFeeDate, platformFeeCopy, type PlatformFeeLocale, type PlatformFeePayment, type PlatformFeeState, type PlatformFeeStatus } from "@zhaoxi/store-signup/platform-fee";

type Envelope<T> = { ok?: boolean; data?: T; error?: { code?: string } };

const POLL_MS = 4000;

const card: CSSProperties = { display: "grid", gap: 14, padding: 20, borderRadius: "var(--zx-r-lg, 22px)", background: "var(--zx-surface, #fff)", boxShadow: "var(--zx-shadow-card, 0 10px 30px rgba(0,50,58,.08))" };
const row: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "10px 12px", borderRadius: 14, background: "#f3f7f7", fontSize: 14 };
const primary: CSSProperties = { display: "grid", placeItems: "center", minHeight: 48, padding: "0 20px", borderRadius: 16, border: 0, background: "#00323A", color: "#fff", fontWeight: 800, fontSize: 15, cursor: "pointer", textDecoration: "none", boxShadow: "0 8px 20px rgba(0,50,58,.22)" };
const ghost: CSSProperties = { ...primary, background: "#e8f1f2", color: "#00323A", boxShadow: "none", minHeight: 34, padding: "0 12px", fontSize: 13 };

const CHIP: Record<PlatformFeeStatus, { bg: string; fg: string; art: "gift" | "hourglass" | "attention" | "check" | "medal" }> = {
  trial: { bg: "#e3f4f5", fg: "#00323A", art: "gift" },
  due_soon: { bg: "#fff3da", fg: "#9a5b00", art: "hourglass" },
  overdue: { bg: "#fde9e9", fg: "#b42318", art: "attention" },
  paid: { bg: "#e2f6e9", fg: "#0f7a3d", art: "check" },
  exempt: { bg: "#eef2f4", fg: "#5b6b70", art: "medal" },
};

function clock(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export default function PlatformFeeScreen() {
  const session = useZhaoXiSession();
  const { locale } = useZhaoXiAppLocale();
  const lang = locale as PlatformFeeLocale;
  const t = platformFeeCopy[lang] ?? platformFeeCopy["vi-VN"];
  const organizationId = session?.role === "partner" ? session.organizationId || "" : "";
  const wantsPay = useSearchParams().get("pay") === "1";

  const [payment, setPayment] = useState<PlatformFeePayment | null>(null);
  const [fee, setFee] = useState<PlatformFeeState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [copied, setCopied] = useState("");
  const autoOpened = useRef(false);

  const request = useCallback(async (method: "GET" | "POST") => {
    const url = method === "GET" ? `/api/partner-platform-fee/checkout?organizationId=${encodeURIComponent(organizationId)}` : "/api/partner-platform-fee/checkout";
    const response = await fetch(url, { method, cache: "no-store", headers: { "content-type": "application/json" }, body: method === "POST" ? JSON.stringify({ organizationId }) : undefined });
    const body = (await response.json().catch(() => null)) as Envelope<PlatformFeePayment> | null;
    if (!response.ok || !body?.ok || !body.data) throw new Error(body?.error?.code || `HTTP_${response.status}`);
    return body.data;
  }, [organizationId]);

  const load = useCallback(async () => {
    if (!organizationId) return;
    try {
      const next = await request("GET");
      setPayment(next);
      setFee(next.fee);
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "LOAD_FAILED");
    }
  }, [organizationId, request]);

  const pay = useCallback(async () => {
    setBusy(true);
    setError("");
    setPaying(true);
    try {
      const next = await request("POST");
      setPayment(next);
      setFee(next.fee);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "PAYOS_FAILED");
    } finally {
      setBusy(false);
    }
  }, [request]);

  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(first);
  }, [load]);

  // Opened from the banner's pay button (/phi-san?pay=1): show the QR straight away.
  useEffect(() => {
    if (!wantsPay || autoOpened.current || !fee) return;
    if (fee.status === "paid" || fee.status === "exempt") { autoOpened.current = true; return; }
    const start = window.setTimeout(() => { autoOpened.current = true; void pay(); }, 0);
    return () => window.clearTimeout(start);
  }, [wantsPay, fee, pay]);

  const checkout = payment?.checkout ?? null;
  const qrOpen = paying && checkout?.status === "pending";
  useEffect(() => {
    if (!qrOpen) return;
    const poll = window.setInterval(() => void load(), POLL_MS);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { window.clearInterval(poll); window.clearInterval(tick); };
  }, [qrOpen, load]);

  const copyText = (label: string, value: string) => {
    void navigator.clipboard?.writeText(value).then(() => { setCopied(label); window.setTimeout(() => setCopied(""), 1500); });
  };

  const status = fee?.status;
  const chip = status ? CHIP[status] : null;
  const amount = formatFee(fee?.amountDue ?? fee?.feeAmount ?? 1_000_000, lang);
  const errorText = error === "PLATFORM_FEE_PAYMENT_NOT_READY" ? t.notReady : error ? `${t.failed} (${error})` : "";

  return (
    <main className="zx-native-workspace" style={{ maxWidth: 760, margin: "0 auto", padding: 18, display: "grid", gap: 16 }}>
      <header className="zx-page-head">
        <span className="zx-eyebrow">ZhaoXi Partner</span>
        <h1>{t.screen.title}</h1>
        <p>{t.screen.lede}</p>
      </header>

      <section style={card} aria-live="polite">
        {!fee && <span style={{ color: "#5b6b70" }}>{errorText || "…"}</span>}
        {fee && chip && status && (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <span style={{ display: "grid", placeItems: "center", width: 56, height: 56, borderRadius: 18, background: chip.bg }}><Art3D kind={chip.art} size={36} /></span>
              <div style={{ display: "grid", gap: 4, minWidth: 0 }}>
                <span style={{ justifySelf: "start", padding: "3px 10px", borderRadius: 999, fontSize: 12, fontWeight: 800, background: chip.bg, color: chip.fg }}>{t.screen.status[status]}</span>
                <b style={{ fontSize: 18, color: "#00323A" }}>
                  {status === "trial" ? t.trial(fee.daysLeft ?? 0) : status === "due_soon" ? t.dueSoonTitle(fee.daysLeft ?? 0) : status === "overdue" ? t.overdueTitle : status === "paid" ? t.screen.paidBody : t.screen.exemptBody}
                </b>
              </div>
            </div>
            {status !== "exempt" && (
              <div style={{ display: "grid", gap: 8 }}>
                {fee.trialStartedAt && <div style={row}><span style={{ color: "#5b6b70" }}>{t.screen.trialStarted}</span><b>{formatFeeDate(fee.trialStartedAt, lang)}</b></div>}
                {fee.trialEndsAt && <div style={row}><span style={{ color: "#5b6b70" }}>{t.screen.trialEnds}</span><b>{formatFeeDate(fee.trialEndsAt, lang)}</b></div>}
                <div style={row}><span style={{ color: "#5b6b70" }}>{t.screen.feeLabel}</span><b>{status === "paid" ? t.screen.paidOn(formatFeeDate(fee.paidAt, lang)) : amount}</b></div>
              </div>
            )}
            {(status === "due_soon" || status === "overdue") && <p style={{ margin: 0, color: "#3d5055", lineHeight: 1.5 }}>{status === "overdue" ? t.overdueBody(amount) : t.dueSoonBody(amount)}</p>}
            {status === "trial" && <p style={{ margin: 0, color: "#3d5055", lineHeight: 1.5 }}>{t.screen.trialBody(amount)}</p>}
            {status !== "paid" && status !== "exempt" && !qrOpen && (
              <button type="button" style={{ ...primary, opacity: busy ? 0.7 : 1 }} disabled={busy} onClick={() => void pay()}>{busy ? t.paying : t.pay(amount)}</button>
            )}
            {errorText && fee && <small role="alert" style={{ color: error === "PLATFORM_FEE_PAYMENT_NOT_READY" ? "#5b6b70" : "#b42318", lineHeight: 1.5 }}>{errorText}</small>}
          </>
        )}
      </section>

      {paying && fee && fee.status === "paid" && (
        <section style={{ ...card, textAlign: "center", background: "#effaf3" }} role="status"><b style={{ color: "#0f7a3d" }}>✓ {t.qr.paid}</b></section>
      )}

      {paying && fee && fee.status !== "paid" && (
        <QrPanel checkout={checkout} now={now} busy={busy} t={t} lang={lang} copied={copied} onCopy={copyText} onRenew={() => void pay()} />
      )}
    </main>
  );
}

function QrPanel({ checkout, now, busy, t, lang, copied, onCopy, onRenew }: {
  checkout: PlatformFeePayment["checkout"]; now: number; busy: boolean; t: (typeof platformFeeCopy)[PlatformFeeLocale]; lang: PlatformFeeLocale;
  copied: string; onCopy: (label: string, value: string) => void; onRenew: () => void;
}) {
  if (!checkout || checkout.status === "creating") return <section style={{ ...card, textAlign: "center" }}><span>{busy ? t.qr.creating : t.qr.creating}</span></section>;
  if (checkout.status !== "pending" || !checkout.qrDataUrl) {
    return (
      <section style={{ ...card, textAlign: "center" }}>
        <span style={{ color: "#b42318" }}>{t.qr.expired}</span>
        <button type="button" style={primary} disabled={busy} onClick={onRenew}>{t.qr.newQr}</button>
      </section>
    );
  }
  const left = new Date(checkout.expiresAt).getTime() - now;
  const amount = formatFee(Math.round(checkout.amount), lang);
  const rows: { label: string; value: string; copy?: string }[] = [
    ...(checkout.bankName ? [{ label: t.qr.bank, value: checkout.bankName }] : []),
    ...(checkout.accountName ? [{ label: t.qr.accountName, value: checkout.accountName }] : []),
    ...(checkout.accountNumber ? [{ label: t.qr.accountNumber, value: checkout.accountNumber, copy: checkout.accountNumber }] : []),
    { label: t.qr.amount, value: amount, copy: String(Math.round(checkout.amount)) },
    { label: t.qr.content, value: checkout.description, copy: checkout.description },
  ];
  return (
    <section style={{ ...card, textAlign: "center" }} aria-label={t.qr.title}>
      <b style={{ fontSize: 17, color: "#00323A" }}>{t.qr.title}</b>
      <strong style={{ fontSize: 26, color: "#00323A" }}>{amount}</strong>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={checkout.qrDataUrl} alt="VietQR" width={240} height={240} style={{ width: 240, height: 240, margin: "0 auto", borderRadius: 16, background: "#fff", padding: 10, boxSizing: "content-box", boxShadow: "0 8px 24px rgba(0,50,58,.10)" }} />
      <span style={{ fontWeight: 700, color: left > 60_000 ? "#0f7a3d" : "#b42318" }}>{left > 0 ? `${t.qr.expires} ${clock(left)}` : t.qr.checking}</span>
      <a style={primary} href={checkout.qrDataUrl} download={`zhaoxi-phi-san-${checkout.orderCode}.png`}>{t.qr.save}</a>
      <div style={{ display: "grid", gap: 6, textAlign: "left" }}>
        {rows.map((item) => (
          <div key={item.label} style={row}>
            <span style={{ display: "grid", minWidth: 0 }}>
              <small style={{ color: "#5b6b70" }}>{item.label}</small>
              <b style={{ overflowWrap: "anywhere", letterSpacing: item.label === t.qr.content ? 1 : 0 }}>{item.value}</b>
            </span>
            {item.copy ? <button type="button" style={ghost} onClick={() => onCopy(item.label, item.copy!)}>{copied === item.label ? t.qr.copied : t.qr.copy}</button> : null}
          </div>
        ))}
      </div>
      <p style={{ margin: 0, fontSize: 12.5, color: "#5b6b70", lineHeight: 1.5 }}>{t.qr.hint}</p>
      <small style={{ color: "#5b6b70" }}>{t.qr.waiting}</small>
    </section>
  );
}
