"use client";

/*
 * Platform fee notice of the current store: a slim line during the free trial, a reminder with the pay
 * button in the last 7 days, and the "not taking orders" reason with the pay button once it is overdue.
 * Stores from before the trial (exempt) and paid stores see nothing.
 */

import { useCallback, useEffect, useState } from "react";
import { useZhaoXiSession } from "@zhaoxi/auth";
import { useZhaoXiAppLocale } from "@zhaoxi/i18n";
import { formatFee, formatFeeDate, platformFeeCopy, platformFeeNeedsBanner, type PlatformFeeState } from "@zhaoxi/store-signup/platform-fee";

type Envelope<T> = { ok?: boolean; data?: T; error?: { code?: string } };

const REFRESH_MS = 10 * 60 * 1000;

export default function PartnerPlatformFeeBanner() {
  const session = useZhaoXiSession();
  const { locale } = useZhaoXiAppLocale();
  const t = platformFeeCopy[locale] ?? platformFeeCopy["vi-VN"];
  const organizationId = session?.role === "partner" ? session.organizationId || "" : "";
  const [state, setState] = useState<PlatformFeeState | null>(null);
  const [paying, setPaying] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    if (!organizationId) { setState(null); return; }
    try {
      const response = await fetch(`/api/partner-platform-fee?organizationId=${encodeURIComponent(organizationId)}`, { cache: "no-store" });
      const body = (await response.json().catch(() => null)) as Envelope<PlatformFeeState> | null;
      setState(response.ok && body?.ok && body.data ? body.data : null);
    } catch {
      // Keep the last known state: a network blip must not hide an overdue notice.
    }
  }, [organizationId]);

  useEffect(() => {
    setMessage("");
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", onFocus); };
  }, [load]);

  async function pay() {
    setPaying(true);
    setMessage("");
    try {
      const response = await fetch("/api/partner-platform-fee/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ organizationId }) });
      const body = (await response.json().catch(() => null)) as Envelope<{ checkoutUrl?: string | null; state?: PlatformFeeState }> | null;
      if (response.ok && body?.ok) {
        if (body.data?.checkoutUrl) { window.location.href = body.data.checkoutUrl; return; }
        if (body.data?.state) setState(body.data.state);
        return;
      }
      setMessage(body?.error?.code === "PLATFORM_FEE_PAYMENT_NOT_READY" ? t.notReady : t.failed);
    } catch {
      setMessage(t.failed);
    } finally {
      setPaying(false);
    }
  }

  if (!platformFeeNeedsBanner(state)) return null;
  const amount = formatFee(state.amountDue ?? state.feeAmount, locale);
  const endsOn = formatFeeDate(state.trialEndsAt, locale);

  if (state.status === "trial") {
    return (
      <div role="status" style={{ display: "flex", alignItems: "center", gap: 8, margin: "8px 0", padding: "8px 14px", borderRadius: 999, background: "rgba(225,245,246,.85)", backdropFilter: "blur(14px)", boxShadow: "0 6px 18px rgba(0,50,58,.07)", color: "#00323A", fontSize: 13, fontWeight: 600 }}>
        <span aria-hidden>🎁</span>
        <span>{t.trial(state.daysLeft ?? 0)}</span>
        {endsOn && <span style={{ color: "#5b6b70", fontWeight: 400 }}>· {t.endsOn(endsOn)}</span>}
      </div>
    );
  }

  const overdue = state.status === "overdue";
  return (
    <section role={overdue ? "alert" : "status"} style={{ display: "grid", gap: 10, margin: "10px 0", padding: 16, borderRadius: 22, background: overdue ? "linear-gradient(145deg,#fff1f0,#ffffff)" : "linear-gradient(145deg,#fff7e6,#ffffff)", boxShadow: "0 10px 30px rgba(0,50,58,.10), 0 2px 6px rgba(0,50,58,.05)", color: "#00323A" }}>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
        <span aria-hidden style={{ fontSize: 30, lineHeight: 1, filter: "drop-shadow(0 4px 6px rgba(0,50,58,.2))" }}>{overdue ? "⏸️" : "⏳"}</span>
        <div style={{ minWidth: 0 }}>
          <b style={{ display: "block", fontSize: 16, color: overdue ? "#b42318" : "#9a5b00" }}>{overdue ? t.overdueTitle : t.dueSoonTitle(state.daysLeft ?? 0)}</b>
          <p style={{ margin: "4px 0 0", fontSize: 14, lineHeight: 1.5, color: "#3d5055" }}>{overdue ? t.overdueBody(amount) : t.dueSoonBody(amount)}</p>
          {endsOn && <small style={{ color: "#5b6b70" }}>{t.endsOn(endsOn)}</small>}
        </div>
      </div>
      <button type="button" onClick={() => void pay()} disabled={paying} style={{ justifySelf: "start", border: "none", borderRadius: 16, padding: "11px 18px", background: "#00323A", color: "#fff", fontWeight: 700, fontSize: 15, cursor: paying ? "default" : "pointer", opacity: paying ? 0.7 : 1, boxShadow: "0 8px 20px rgba(0,50,58,.25)" }}>
        {paying ? t.paying : t.pay(amount)}
      </button>
      {message && <small style={{ color: "#5b6b70", lineHeight: 1.5 }}>{message}</small>}
    </section>
  );
}
