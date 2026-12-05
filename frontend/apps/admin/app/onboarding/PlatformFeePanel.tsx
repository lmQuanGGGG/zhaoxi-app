"use client";

/*
 * Platform fee of approved stores, on the store review page: every store approved since the free trial
 * started (older stores are exempt and not listed), its trial end, and whether it is in trial, due within
 * 7 days, overdue (not taking orders) or paid. Admin can extend a trial or record a fee paid by hand.
 */

import { useCallback, useEffect, useMemo, useState } from "react";

type FeeStatus = "exempt" | "trial" | "due_soon" | "overdue" | "paid";
type FeeState = { status: FeeStatus; acceptingOrders: boolean; trialEndsAt: string | null; daysLeft: number | null; paidAt: string | null; paymentRef: string | null; feeAmount: number };
type FeeStore = { id: string; name: string; code: string; type: string; status: string; fee: FeeState; reminderSentAt: string | null };
type Envelope<T> = { ok?: boolean; data?: T; error?: { code?: string; message?: string } };

const STATUS: Record<FeeStatus, { label: string; bg: string; fg: string }> = {
  trial: { label: "Dùng thử", bg: "#e6f4f5", fg: "#00323A" },
  due_soon: { label: "Sắp hết hạn", bg: "#fff4dc", fg: "#9a5b00" },
  overdue: { label: "Quá hạn · ngưng nhận đơn", bg: "#fdecec", fg: "#b42318" },
  paid: { label: "Đã thanh toán", bg: "#e3f6ea", fg: "#0f7a3d" },
  exempt: { label: "Miễn phí", bg: "#eef2f4", fg: "#5b6b70" },
};

const ERRORS: Record<string, string> = {
  PLATFORM_FEE_EXTEND_DAYS_INVALID: "Số ngày gia hạn phải từ 1 đến 366.",
  PLATFORM_FEE_ALREADY_PAID: "Gian hàng đã thanh toán phí sàn.",
  PLATFORM_FEE_EXEMPT: "Gian hàng này không tính phí sàn.",
  PLATFORM_FEE_PAYMENT_REF_REQUIRED: "Cần nhập mã/ghi chú thanh toán.",
};

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("vi-VN") : "—");
const vnd = (amount: number) => `${amount.toLocaleString("vi-VN")}đ`;
/** Overdue first, then due soon, then trial, then paid; by trial end inside each group. */
const ORDER: Record<FeeStatus, number> = { overdue: 0, due_soon: 1, trial: 2, paid: 3, exempt: 4 };

export default function PlatformFeePanel() {
  const [stores, setStores] = useState<FeeStore[] | null>(null);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin-platform-fees", { cache: "no-store" });
      const body = (await response.json().catch(() => null)) as Envelope<FeeStore[]> | null;
      if (response.ok && body?.ok && Array.isArray(body.data)) setStores(body.data);
      else setMessage("Chưa tải được danh sách phí sàn.");
    } catch {
      setMessage("Chưa tải được danh sách phí sàn.");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const sorted = useMemo(() => [...(stores ?? [])].sort((a, b) => ORDER[a.fee.status] - ORDER[b.fee.status] || String(a.fee.trialEndsAt).localeCompare(String(b.fee.trialEndsAt))), [stores]);
  const dueSoon = sorted.filter((store) => store.fee.status === "due_soon").length;
  const overdue = sorted.filter((store) => store.fee.status === "overdue").length;

  async function act(store: FeeStore, body: { action: "extend"; days: number } | { action: "mark_paid"; paymentRef: string }) {
    setBusy(store.id);
    setMessage("");
    try {
      const response = await fetch(`/api/admin-platform-fees/${encodeURIComponent(store.id)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const result = (await response.json().catch(() => null)) as Envelope<unknown> | null;
      if (!response.ok || !result?.ok) {
        const code = result?.error?.code || "";
        setMessage(ERRORS[code] || `Không thực hiện được (${code || response.status}).`);
        return;
      }
      setMessage(body.action === "extend" ? `Đã gia hạn ${body.days} ngày cho ${store.name}.` : `Đã ghi nhận ${store.name} đã thanh toán phí sàn.`);
      await load();
    } finally {
      setBusy("");
    }
  }

  function extend(store: FeeStore) {
    const answer = prompt(`Gia hạn dùng thử cho "${store.name}" thêm bao nhiêu ngày? (1–366)`, "30");
    if (answer === null) return;
    void act(store, { action: "extend", days: Number(answer.trim()) });
  }

  function markPaid(store: FeeStore) {
    const ref = prompt(`Ghi nhận "${store.name}" đã thanh toán ${vnd(store.fee.feeAmount)} ngoài app.\nMã giao dịch / ghi chú (bắt buộc):`);
    if (ref === null) return;
    void act(store, { action: "mark_paid", paymentRef: ref.trim() });
  }

  return (
    <section style={{ marginTop: 24, display: "grid", gap: 10 }}>
      <div>
        <h2 style={{ margin: "0 0 4px", fontSize: 20 }}>Phí sàn gian hàng</h2>
        <p style={{ margin: 0, color: "#64748b", fontSize: 14, lineHeight: 1.5 }}>Gian hàng mới được dùng thử 2 tháng sau khi duyệt, rồi đóng phí sàn 1.000.000đ. Hệ thống nhắc đối tác 7 ngày trước hạn; quá hạn chưa đóng thì gian hàng ngưng nhận đơn (dữ liệu vẫn giữ). Gian hàng duyệt trước khi có phí sàn không nằm trong danh sách.</p>
      </div>
      {(dueSoon > 0 || overdue > 0) && (
        <div role="status" style={{ padding: 12, borderRadius: 16, background: overdue ? "#fff1f0" : "#fff7e6", color: overdue ? "#b42318" : "#9a5b00", fontWeight: 600, boxShadow: "0 6px 18px rgba(0,50,58,.06)" }}>
          {overdue > 0 && `${overdue} gian hàng quá hạn, đang ngưng nhận đơn. `}
          {dueSoon > 0 && `${dueSoon} gian hàng hết hạn dùng thử trong 7 ngày tới.`}
        </div>
      )}
      {message && <div role="status" style={{ padding: 10, borderRadius: 12, background: "#eef6f7", color: "#00323A", fontSize: 14 }}>{message}</div>}
      {stores === null && !message && <small style={{ color: "#64748b" }}>Đang tải…</small>}
      {stores && sorted.length === 0 && <small style={{ color: "#64748b" }}>Chưa có gian hàng nào trong thời gian dùng thử.</small>}
      {sorted.map((store) => {
        const chip = STATUS[store.fee.status];
        const canChange = store.fee.status !== "paid" && store.fee.status !== "exempt";
        return (
          <article key={store.id} style={{ background: "white", padding: 14, borderRadius: 16, boxShadow: "0 6px 18px rgba(0,50,58,.06)", display: "grid", gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
              <b>{store.name}</b>
              <span style={{ padding: "3px 10px", borderRadius: 999, fontSize: 12, fontWeight: 700, background: chip.bg, color: chip.fg, whiteSpace: "nowrap" }}>{chip.label}</span>
            </div>
            <small style={{ color: "#64748b", lineHeight: 1.5 }}>
              {store.code} · Hết hạn dùng thử: {date(store.fee.trialEndsAt)}
              {store.fee.daysLeft !== null && store.fee.status !== "paid" && (store.fee.daysLeft >= 0 ? ` · còn ${store.fee.daysLeft} ngày` : ` · quá ${-store.fee.daysLeft} ngày`)}
              {store.reminderSentAt && ` · đã nhắc ${date(store.reminderSentAt)}`}
              {store.fee.paidAt && ` · đã trả ${date(store.fee.paidAt)}${store.fee.paymentRef ? ` (${store.fee.paymentRef})` : ""}`}
            </small>
            {canChange && (
              <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                <button type="button" disabled={busy === store.id} onClick={() => extend(store)} style={{ borderRadius: 10, padding: "8px 12px", border: 0, background: "#e8f1f2", color: "#00323A", fontWeight: 600 }}>Gia hạn</button>
                <button type="button" disabled={busy === store.id} onClick={() => markPaid(store)} style={{ borderRadius: 10, padding: "8px 12px", border: 0, background: "#00323A", color: "white", fontWeight: 600 }}>Ghi nhận đã thanh toán</button>
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}
