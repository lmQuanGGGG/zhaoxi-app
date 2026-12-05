"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useZhaoXiLocale, type ZhaoXiLocale } from "@zhaoxi/i18n";
import { EmptyState, ErrorState, SkeletonRows } from "./_components/ui";
import { PanelHead, SectionTitle, Stat } from "./_components/panel-kit";
import styles from "./partnerRevenue.module.css";

// Monthly revenue of every store, who holds the customers' money (PayOS → platform account;
// cash / the store's own QR → the store), the commission, and the net to transfer either way.
// Figures are computed by the backend from orders and payments; this panel only reads them and
// records "paid on <date>, <note>" for a closed month.

type Channel = "payos" | "wechat_pay" | "cash" | "store_qr";
type ChannelTotals = { orders: number; customerPaid: number; storeRevenue: number; commission: number; partnerShare: number };
type Totals = {
  orderCount: number; customerPaid: number; storeRevenue: number; deliveryToStore: number; commission: number; partnerShare: number;
  heldByPlatform: number; heldByPartner: number; netToPartner: number; direction: "platform_to_partner" | "partner_to_platform" | "none";
  amountDue: number; byChannel: Record<Channel, ChannelTotals>; excludedCount: number;
};
type Payout = { status: "paid" | "unpaid"; paidOn: string | null; note: string | null; markedAt: string | null; recordedNetToPartner: number | null; changedSinceMarked: boolean };
type Organization = { id: string; code: string; name: string; type: string; status: string };
type SummaryRow = { organization: Organization; totals: Totals; payout: Payout };
type MonthSummary = {
  month: string; closed: boolean; rows: SummaryRow[];
  totals: { stores: number; orderCount: number; customerPaid: number; storeRevenue: number; commission: number; heldByPlatform: number; heldByPartner: number; platformOwesOpen: number; partnersOweOpen: number; paidStores: number };
};
type Line = { requestId: string; requestCode: string; title: string; completedAt: string; channel: Channel; holder: "platform" | "partner"; customerPaid: number; storeRevenue: number; deliveryToStore: number; commission: number; partnerShare: number; netToPartner: number; collectedAmount: number | null };
type Excluded = { requestId: string; requestCode: string; completedAt: string; channel: Channel; reason: "payment_not_received" | "refunded"; customerPaid: number };
type Policy = { source: string; mode: string; percentageBps: number; fixedPerOrder: number; enabled: boolean };
type StoreMonth = { month: string; closed: boolean; organization: Organization; commissionPolicy: Policy; totals: Totals; lines: Line[]; excluded: Excluded[]; payout: Payout };
type Envelope<T> = { ok: true; data: T } | { ok: false; error?: { code?: string } };

const COPY = {
  "vi-VN": {
    title: "Doanh thu Partner theo tháng", sub: "Doanh thu đơn hoàn thành của từng gian hàng, tiền đang ở đâu, hoa hồng và số tiền phải trả. Tính từ đơn và giao dịch thanh toán thật.",
    month: "Tháng", csv: "Xuất CSV", revenue: "Tổng khách trả", heldAdmin: "Tiền ở admin", heldPartner: "Tiền ở Partner", commission: "Hoa hồng",
    owePartner: "Admin còn phải trả", partnerOwes: "Partner còn phải nộp", store: "Gian hàng", orders: "Đơn", payos: "PayOS QR", wechat_pay: "WeChat Pay",
    cash: "Tiền mặt", store_qr: "QR cửa hàng", selfCollected: "Tiền mặt / QR riêng", net: "Ròng", status: "Trạng thái", paid: "Đã trả", unpaid: "Chưa trả",
    changed: "Số liệu đổi sau khi trả", payPartner: "Admin trả Partner", partnerPays: "Partner nộp admin", settled: "Không phát sinh", empty: "Không có đơn hoàn thành trong tháng này.",
    loadError: "Không tải được số liệu.", retry: "Thử lại", close: "Đóng", storeRevenue: "Doanh thu gian hàng", delivery: "Phí ship về cửa hàng", share: "Phần của Partner",
    code: "Mã đơn", completed: "Hoàn thành", method: "Thanh toán", customerPaid: "Khách trả", excluded: "Đơn không tính", notReceived: "PayOS chưa nhận tiền", refunded: "Đã hoàn tiền",
    payout: "Thanh toán tháng", paidOn: "Ngày chuyển", note: "Ghi chú", notePlaceholder: "Mã giao dịch, ngân hàng…", markPaid: "Đánh dấu đã trả", unmark: "Bỏ đánh dấu",
    openMonth: "Tháng chưa kết thúc, chưa thể đánh dấu đã trả.", paidAt: "Ghi nhận lúc", recorded: "Số đã ghi khi trả", policy: "Chính sách hoa hồng", policyOff: "Không thu hoa hồng",
    perOrder: "/đơn", stores: "gian hàng", paidStores: "đã trả", collected: "PayOS báo nhận", saveError: "Không lưu được. Kiểm tra ngày chuyển.", saving: "Đang lưu…",
    rule: "Đơn PayOS: tiền về tài khoản admin, admin trả Partner phần của họ (doanh thu + phí ship − hoa hồng). Đơn tiền mặt/QR riêng: Partner đã giữ tiền, nộp lại hoa hồng.",
  },
  "en-US": {
    title: "Partner revenue by month", sub: "Completed-order revenue of each store, where the money is, commission and the amount to settle. Computed from real orders and payments.",
    month: "Month", csv: "Export CSV", revenue: "Customer paid", heldAdmin: "Held by admin", heldPartner: "Held by partner", commission: "Commission",
    owePartner: "Admin still owes", partnerOwes: "Partners still owe", store: "Store", orders: "Orders", payos: "PayOS QR", wechat_pay: "WeChat Pay",
    cash: "Cash", store_qr: "Store QR", selfCollected: "Cash / own QR", net: "Net", status: "Status", paid: "Paid", unpaid: "Unpaid",
    changed: "Changed after payout", payPartner: "Admin pays partner", partnerPays: "Partner pays admin", settled: "Nothing due", empty: "No completed orders this month.",
    loadError: "Could not load figures.", retry: "Retry", close: "Close", storeRevenue: "Store revenue", delivery: "Delivery to store", share: "Partner share",
    code: "Order", completed: "Completed", method: "Payment", customerPaid: "Customer paid", excluded: "Not counted", notReceived: "PayOS not received", refunded: "Refunded",
    payout: "Monthly payout", paidOn: "Transfer date", note: "Note", notePlaceholder: "Transaction ref, bank…", markPaid: "Mark as paid", unmark: "Undo",
    openMonth: "The month is not over yet; it cannot be marked paid.", paidAt: "Recorded at", recorded: "Amount recorded", policy: "Commission policy", policyOff: "No commission",
    perOrder: "/order", stores: "stores", paidStores: "paid", collected: "PayOS received", saveError: "Could not save. Check the transfer date.", saving: "Saving…",
    rule: "PayOS orders: money lands on the admin account, admin pays the partner its share (revenue + delivery − commission). Cash / own QR: the partner kept the money and pays the commission.",
  },
  "zh-CN": {
    title: "商家月度营收", sub: "各商家已完成订单营收、资金所在、佣金及应结算金额，基于真实订单与支付数据。",
    month: "月份", csv: "导出 CSV", revenue: "顾客实付", heldAdmin: "平台账户", heldPartner: "商家自收", commission: "佣金",
    owePartner: "平台待付", partnerOwes: "商家待缴", store: "商家", orders: "订单", payos: "PayOS 扫码", wechat_pay: "微信支付",
    cash: "现金", store_qr: "商家收款码", selfCollected: "现金/自有收款码", net: "净额", status: "状态", paid: "已结清", unpaid: "未结清",
    changed: "结清后数据有变", payPartner: "平台付商家", partnerPays: "商家付平台", settled: "无应付", empty: "本月无已完成订单。",
    loadError: "无法加载数据。", retry: "重试", close: "关闭", storeRevenue: "商家营收", delivery: "归商家的配送费", share: "商家所得",
    code: "订单号", completed: "完成时间", method: "支付方式", customerPaid: "顾客实付", excluded: "未计入订单", notReceived: "PayOS 未到账", refunded: "已退款",
    payout: "月度结算", paidOn: "转账日期", note: "备注", notePlaceholder: "交易号、银行…", markPaid: "标记已结清", unmark: "撤销",
    openMonth: "本月尚未结束，暂不能标记结清。", paidAt: "记录时间", recorded: "结清时金额", policy: "佣金政策", policyOff: "不收佣金",
    perOrder: "/单", stores: "家商家", paidStores: "已结清", collected: "PayOS 到账", saveError: "保存失败，请检查转账日期。", saving: "保存中…",
    rule: "PayOS 订单：款项进入平台账户，平台支付商家所得（营收+配送费−佣金）。现金/自有收款码：商家已收款，需缴纳佣金。",
  },
  "zh-TW": {
    title: "商家月度營收", sub: "各商家已完成訂單營收、資金所在、佣金及應結算金額，基於真實訂單與支付資料。",
    month: "月份", csv: "匯出 CSV", revenue: "顧客實付", heldAdmin: "平台帳戶", heldPartner: "商家自收", commission: "佣金",
    owePartner: "平台待付", partnerOwes: "商家待繳", store: "商家", orders: "訂單", payos: "PayOS 掃碼", wechat_pay: "微信支付",
    cash: "現金", store_qr: "商家收款碼", selfCollected: "現金/自有收款碼", net: "淨額", status: "狀態", paid: "已結清", unpaid: "未結清",
    changed: "結清後資料有變", payPartner: "平台付商家", partnerPays: "商家付平台", settled: "無應付", empty: "本月無已完成訂單。",
    loadError: "無法載入資料。", retry: "重試", close: "關閉", storeRevenue: "商家營收", delivery: "歸商家的配送費", share: "商家所得",
    code: "訂單號", completed: "完成時間", method: "支付方式", customerPaid: "顧客實付", excluded: "未計入訂單", notReceived: "PayOS 未到帳", refunded: "已退款",
    payout: "月度結算", paidOn: "轉帳日期", note: "備註", notePlaceholder: "交易號、銀行…", markPaid: "標記已結清", unmark: "撤銷",
    openMonth: "本月尚未結束，暫不能標記結清。", paidAt: "記錄時間", recorded: "結清時金額", policy: "佣金政策", policyOff: "不收佣金",
    perOrder: "/單", stores: "家商家", paidStores: "已結清", collected: "PayOS 到帳", saveError: "儲存失敗，請檢查轉帳日期。", saving: "儲存中…",
    rule: "PayOS 訂單：款項進入平台帳戶，平台支付商家所得（營收+配送費−佣金）。現金/自有收款碼：商家已收款，需繳納佣金。",
  },
} satisfies Record<ZhaoXiLocale, Record<string, string>>;
type Copy = (typeof COPY)["vi-VN"];

const vnd = (x: number) => `${Math.round(x || 0).toLocaleString("vi-VN")} ₫`;
const day = (iso: string) => new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function thisMonth() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
}
function previousMonth() {
  const [y, m] = thisMonth().split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}
function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
}

function Direction({ totals, t }: { totals: Totals; t: Copy }) {
  if (totals.direction === "none") return <span className={styles.muted}>{t.settled}</span>;
  const toPartner = totals.direction === "platform_to_partner";
  return (
    <span className={styles.net}>
      <b className={toPartner ? styles.out : styles.in}>{vnd(totals.amountDue)}</b>
      <small>{toPartner ? t.payPartner : t.partnerPays}</small>
    </span>
  );
}

function PayoutStatus({ payout, t }: { payout: Payout; t: Copy }) {
  if (payout.status !== "paid") return <span className="zx-admin-status zx-admin-status--new">{t.unpaid}</span>;
  return (
    <span className={styles.statusCell}>
      <span className="zx-admin-status zx-admin-status--completed">{t.paid}{payout.paidOn ? ` ${payout.paidOn.slice(8, 10)}/${payout.paidOn.slice(5, 7)}` : ""}</span>
      {payout.changedSinceMarked && <span className="zx-admin-status zx-admin-status--rejected">{t.changed}</span>}
    </span>
  );
}

async function readJson<T>(response: Response): Promise<Envelope<T>> {
  return (await response.json().catch(() => ({ ok: false }))) as Envelope<T>;
}

export default function PartnerRevenuePanel() {
  const { locale } = useZhaoXiLocale();
  const t: Copy = COPY[locale] || COPY["vi-VN"];
  const [month, setMonth] = useState(previousMonth);
  const [data, setData] = useState<MonthSummary | null>(null);
  const [failedMonth, setFailedMonth] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch(`/api/admin-partner-statements?month=${month}`, { cache: "no-store" })
      .then((r) => readJson<MonthSummary>(r))
      .then((json) => { if (!live) return; if (json.ok) { setData(json.data); setFailedMonth(null); } else setFailedMonth(month); })
      .catch(() => { if (live) setFailedMonth(month); });
    return () => { live = false; };
  }, [month, reloads]);
  const reload = () => { setFailedMonth(null); setReloads((n) => n + 1); };
  const state: "loading" | "ready" | "error" = failedMonth === month ? "error" : data?.month === month ? "ready" : "loading";

  const s = data?.month === month ? data.totals : null;
  return (
    <section className="zx-native-workspace zx-native-complete">
      <PanelHead icon="receipt" title={t.title} sub={t.sub} actions={
        <div className={styles.toolbar}>
          <label className={styles.monthField}>
            <span>{t.month}</span>
            <input type="month" value={month} max={thisMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} />
          </label>
          <a className="zx-admin-action zx-admin-action--quiet" href={`/api/admin-partner-statements?month=${month}&format=csv`}>{t.csv}</a>
        </div>
      } />
      <p className={styles.rule}>{t.rule}</p>
      {s && (
        <div className={styles.kpis}>
          <Stat icon="chart" label={t.revenue} value={vnd(s.customerPaid)} note={`${s.orderCount} ${t.orders.toLowerCase()} · ${s.stores} ${t.stores}`} />
          <Stat icon={{ service: "payment" }} label={t.heldAdmin} value={vnd(s.heldByPlatform)} note={t.payos} />
          <Stat icon="store" label={t.heldPartner} value={vnd(s.heldByPartner)} note={t.selfCollected} />
          <Stat icon="coupons" label={t.commission} value={vnd(s.commission)} />
          <Stat icon="wallet" label={t.owePartner} value={vnd(s.platformOwesOpen)} note={`${s.paidStores}/${s.stores} ${t.paidStores}`} />
          <Stat icon="hourglass" label={t.partnerOwes} value={vnd(s.partnersOweOpen)} />
        </div>
      )}
      <div className={`zx-admin-card ${styles.tableCard}`}>
        {state === "loading" && !s && <SkeletonRows rows={4} height={52} />}
        {state === "error" && <ErrorState message={t.loadError} retryLabel={t.retry} onRetry={reload} />}
        {state === "ready" && data && !data.rows.length && <EmptyState message={t.empty} icon="receipt" />}
        {data && data.month === month && data.rows.length > 0 && (
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr><th>{t.store}</th><th>{t.orders}</th><th>{t.revenue}</th><th>{t.payos}</th><th>{t.selfCollected}</th><th>{t.commission}</th><th>{t.net}</th><th>{t.status}</th></tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.organization.id} onClick={() => setOpenId(r.organization.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setOpenId(r.organization.id)}>
                    <td><b>{r.organization.name}</b><small>{r.organization.code}</small></td>
                    <td>{r.totals.orderCount}</td>
                    <td>{vnd(r.totals.customerPaid)}</td>
                    <td>{vnd(r.totals.heldByPlatform)}</td>
                    <td>{vnd(r.totals.heldByPartner)}</td>
                    <td>{vnd(r.totals.commission)}</td>
                    <td><Direction totals={r.totals} t={t} /></td>
                    <td><PayoutStatus payout={r.payout} t={t} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {openId && <StoreSheet organizationId={openId} month={month} t={t} onClose={() => setOpenId(null)} onChanged={reload} />}
    </section>
  );
}

function StoreSheet({ organizationId, month, t, onClose, onChanged }: { organizationId: string; month: string; t: Copy; onClose: () => void; onChanged: () => void }) {
  const [data, setData] = useState<StoreMonth | null>(null);
  const [error, setError] = useState(false);
  const [paidOn, setPaidOn] = useState(today);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState("");
  const base = `/api/admin-partner-statements/${encodeURIComponent(organizationId)}`;

  const [reloads, setReloads] = useState(0);
  useEffect(() => {
    let live = true;
    fetch(`${base}?month=${month}`, { cache: "no-store" })
      .then((r) => readJson<StoreMonth>(r))
      .then((json) => { if (!live) return; if (json.ok) { setData(json.data); setError(false); } else setError(true); })
      .catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [base, month, reloads]);
  const load = () => { setError(false); setReloads((n) => n + 1); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function save(method: "PUT" | "DELETE", e?: FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setSaveError("");
    try {
      const json = await readJson<Payout>(await fetch(`${base}/payout`, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(method === "PUT" ? { month, paidOn, note } : { month }) }));
      if (!json.ok) { setSaveError(t.saveError); return; }
      setNote("");
      load();
      onChanged();
    } catch { setSaveError(t.saveError); } finally { setBusy(false); }
  }

  const channelName = (c: Channel) => t[c];
  const policy = data?.commissionPolicy;
  return (
    <div className={styles.backdrop} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className={styles.sheet} role="dialog" aria-modal="true" aria-label={data?.organization.name || t.store}>
        <button type="button" className={`zx-admin-icon-button ${styles.close}`} onClick={onClose} aria-label={t.close}>×</button>
        {error && <ErrorState message={t.loadError} retryLabel={t.retry} onRetry={() => void load()} />}
        {!data && !error && <SkeletonRows rows={5} height={48} />}
        {data && (
          <>
            <PanelHead icon="store" level={2} title={data.organization.name} sub={`${data.organization.code} · ${t.month} ${data.month.slice(5)}/${data.month.slice(0, 4)}`} actions={
              <a className="zx-admin-action zx-admin-action--quiet" href={`${base}?month=${month}&format=csv`}>{t.csv}</a>
            } />
            <div className={styles.kpis}>
              <Stat icon="chart" label={t.revenue} value={vnd(data.totals.customerPaid)} note={`${data.totals.orderCount} ${t.orders.toLowerCase()}`} />
              <Stat icon={{ service: "payment" }} label={t.heldAdmin} value={vnd(data.totals.heldByPlatform)} note={t.payos} />
              <Stat icon="store" label={t.heldPartner} value={vnd(data.totals.heldByPartner)} note={t.selfCollected} />
              <Stat icon="coupons" label={t.commission} value={vnd(data.totals.commission)} />
              <Stat icon="wallet" label={data.totals.direction === "partner_to_platform" ? t.partnerPays : t.payPartner} value={vnd(data.totals.amountDue)} />
            </div>
            {policy && (
              <p className={styles.rule}>
                {t.policy}: {policy.enabled ? [policy.percentageBps ? `${(policy.percentageBps / 100).toLocaleString("vi-VN")}%` : "", policy.fixedPerOrder ? `${vnd(policy.fixedPerOrder)}${t.perOrder}` : ""].filter(Boolean).join(" + ") || "0" : t.policyOff}
              </p>
            )}

            <div className={`zx-admin-card ${styles.payout}`}>
              <SectionTitle icon="check">{t.payout}</SectionTitle>
              {data.payout.status === "paid" ? (
                <div className={styles.paidBox}>
                  <PayoutStatus payout={data.payout} t={t} />
                  <dl>
                    <dt>{t.paidOn}</dt><dd>{data.payout.paidOn}</dd>
                    {data.payout.note && <><dt>{t.note}</dt><dd>{data.payout.note}</dd></>}
                    {data.payout.markedAt && <><dt>{t.paidAt}</dt><dd>{day(data.payout.markedAt)}</dd></>}
                    {data.payout.changedSinceMarked && data.payout.recordedNetToPartner !== null && <><dt>{t.recorded}</dt><dd>{vnd(Math.abs(data.payout.recordedNetToPartner))}</dd></>}
                  </dl>
                  <button type="button" className="zx-admin-action zx-admin-action--quiet" disabled={busy} onClick={() => void save("DELETE")}>{t.unmark}</button>
                </div>
              ) : !data.closed ? (
                <p className={styles.muted}>{t.openMonth}</p>
              ) : (
                <form className={styles.payForm} onSubmit={(e) => void save("PUT", e)}>
                  <label><span>{t.paidOn}</span><input type="date" required value={paidOn} max={today()} onChange={(e) => setPaidOn(e.target.value)} /></label>
                  <label className={styles.grow}><span>{t.note}</span><input value={note} maxLength={1000} placeholder={t.notePlaceholder} onChange={(e) => setNote(e.target.value)} /></label>
                  <button type="submit" className="zx-admin-action" disabled={busy || !data.totals.orderCount}>{busy ? t.saving : t.markPaid}</button>
                </form>
              )}
              {saveError && <p className={styles.error}>{saveError}</p>}
            </div>

            <div className={styles.scroll}>
              <table className={styles.table}>
                <thead>
                  <tr><th>{t.code}</th><th>{t.completed}</th><th>{t.method}</th><th>{t.customerPaid}</th><th>{t.storeRevenue}</th><th>{t.commission}</th><th>{t.net}</th></tr>
                </thead>
                <tbody>
                  {data.lines.map((l) => (
                    <tr key={l.requestId} className={styles.static}>
                      <td><b>{l.requestCode}</b><small>{l.title}</small></td>
                      <td>{day(l.completedAt)}</td>
                      <td>{channelName(l.channel)}{l.collectedAmount !== null && <small>{t.collected}: {vnd(l.collectedAmount)}</small>}</td>
                      <td>{vnd(l.customerPaid)}</td>
                      <td>{vnd(l.storeRevenue)}{l.deliveryToStore !== 0 && <small>{t.delivery}: {vnd(l.deliveryToStore)}</small>}</td>
                      <td>{vnd(l.commission)}</td>
                      <td className={l.netToPartner >= 0 ? styles.out : styles.in}>{l.netToPartner >= 0 ? "" : "−"}{vnd(Math.abs(l.netToPartner))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.excluded.length > 0 && (
              <details className={styles.excluded}>
                <summary>{t.excluded} ({data.excluded.length})</summary>
                <ul>
                  {data.excluded.map((x) => (
                    <li key={x.requestId}><b>{x.requestCode}</b> · {channelName(x.channel)} · {vnd(x.customerPaid)} · {x.reason === "refunded" ? t.refunded : t.notReceived}</li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </aside>
    </div>
  );
}
