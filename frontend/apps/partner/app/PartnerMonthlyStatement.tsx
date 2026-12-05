"use client";
import { useEffect, useState, type ReactNode } from "react";
import { useZhaoXiLocale, type ZhaoXiLocale } from "@zhaoxi/i18n";
import { Art3D, ServiceArt3D } from "@zhaoxi/ui";

// The store's own monthly revenue, commission and payout status, read-only. Figures are computed
// by the backend from orders and payments; only the platform admin records payouts.

type Channel = "payos" | "wechat_pay" | "cash" | "store_qr";
type Totals = { orderCount: number; customerPaid: number; storeRevenue: number; commission: number; partnerShare: number; heldByPlatform: number; heldByPartner: number; netToPartner: number; direction: "platform_to_partner" | "partner_to_platform" | "none"; amountDue: number; excludedCount: number };
type Line = { requestId: string; requestCode: string; title: string; completedAt: string; channel: Channel; customerPaid: number; storeRevenue: number; commission: number; netToPartner: number };
type Payout = { status: "paid" | "unpaid"; paidOn: string | null; note: string | null; changedSinceMarked: boolean };
type Statement = { month: string; closed: boolean; totals: Totals; lines: Line[]; payout: Payout; commissionPolicy: Policy; currentCommissionPolicy: Policy };
type Policy = { enabled: boolean; mode: string; percentageBps: number; fixedPerOrder: number };

const COPY = {
  "vi-VN": {
    title: "Doanh thu theo tháng", sub: "Số liệu do ZhaoXi tính từ đơn hoàn thành và giao dịch thanh toán. Chỉ xem, không chỉnh sửa được.", month: "Tháng", csv: "Xuất CSV",
    revenue: "Doanh thu (khách trả)", payos: "PayOS QR", wechat_pay: "WeChat Pay", cash: "Tiền mặt", store_qr: "QR cửa hàng", heldAdmin: "Khách trả qua PayOS (ZhaoXi giữ)", heldMine: "Bạn đã thu (tiền mặt / QR riêng)",
    commission: "Hoa hồng ZhaoXi", receive: "ZhaoXi trả cho bạn", pay: "Bạn nộp cho ZhaoXi", none: "Không phát sinh", paid: "Đã thanh toán", unpaid: "Chưa thanh toán", open: "Tháng đang chạy, số liệu còn thay đổi",
    paidOn: "Ngày chuyển", note: "Ghi chú", changed: "Có đơn thay đổi sau khi thanh toán, ZhaoXi sẽ đối soát lại.", code: "Mã đơn", completed: "Hoàn thành", method: "Thanh toán", net: "Ròng",
    empty: "Chưa có đơn hoàn thành trong tháng này.", error: "Không tải được số liệu.", policy: "Phí nền tảng", feeNow: "Phí nền tảng hiện tại: {fee}. Do ZhaoXi đặt, áp dụng cho đơn hoàn thành từ lúc đổi; tháng này vẫn tính {month}.", policyOff: "Không thu hoa hồng", perOrder: "/đơn", orders: "đơn",
  },
  "en-US": {
    title: "Monthly revenue", sub: "Computed by ZhaoXi from completed orders and payments. Read-only.", month: "Month", csv: "Export CSV",
    revenue: "Revenue (customer paid)", payos: "PayOS QR", wechat_pay: "WeChat Pay", cash: "Cash", store_qr: "Store QR", heldAdmin: "Paid via PayOS (held by ZhaoXi)", heldMine: "Collected by you (cash / own QR)",
    commission: "ZhaoXi commission", receive: "ZhaoXi pays you", pay: "You pay ZhaoXi", none: "Nothing due", paid: "Settled", unpaid: "Not settled", open: "Month in progress, figures may change",
    paidOn: "Transfer date", note: "Note", changed: "Orders changed after settlement; ZhaoXi will reconcile.", code: "Order", completed: "Completed", method: "Payment", net: "Net",
    empty: "No completed orders this month.", error: "Could not load figures.", policy: "Platform fee", feeNow: "Current platform fee: {fee}. Set by ZhaoXi, applies to orders completed after the change; this month still uses {month}.", policyOff: "No commission", perOrder: "/order", orders: "orders",
  },
  "zh-CN": {
    title: "月度营收", sub: "由 ZhaoXi 根据已完成订单和支付记录计算，仅供查看。", month: "月份", csv: "导出 CSV",
    revenue: "营收（顾客实付）", payos: "PayOS 扫码", wechat_pay: "微信支付", cash: "现金", store_qr: "商家收款码", heldAdmin: "PayOS 收款（ZhaoXi 代收）", heldMine: "您已自收（现金/自有收款码）",
    commission: "ZhaoXi 佣金", receive: "ZhaoXi 应付您", pay: "您应付 ZhaoXi", none: "无应付", paid: "已结清", unpaid: "未结清", open: "本月进行中，数据可能变化",
    paidOn: "转账日期", note: "备注", changed: "结清后有订单变动，ZhaoXi 将重新对账。", code: "订单号", completed: "完成时间", method: "支付方式", net: "净额",
    empty: "本月暂无已完成订单。", error: "无法加载数据。", policy: "平台费", feeNow: "当前平台费：{fee}。由 ZhaoXi 设定，从变更起对完成的订单生效；本月仍按 {month} 计算。", policyOff: "不收佣金", perOrder: "/单", orders: "单",
  },
  "zh-TW": {
    title: "月度營收", sub: "由 ZhaoXi 根據已完成訂單與支付紀錄計算，僅供查看。", month: "月份", csv: "匯出 CSV",
    revenue: "營收（顧客實付）", payos: "PayOS 掃碼", wechat_pay: "微信支付", cash: "現金", store_qr: "商家收款碼", heldAdmin: "PayOS 收款（ZhaoXi 代收）", heldMine: "您已自收（現金/自有收款碼）",
    commission: "ZhaoXi 佣金", receive: "ZhaoXi 應付您", pay: "您應付 ZhaoXi", none: "無應付", paid: "已結清", unpaid: "未結清", open: "本月進行中，資料可能變化",
    paidOn: "轉帳日期", note: "備註", changed: "結清後有訂單變動，ZhaoXi 將重新對帳。", code: "訂單號", completed: "完成時間", method: "支付方式", net: "淨額",
    empty: "本月尚無已完成訂單。", error: "無法載入資料。", policy: "平台費", feeNow: "目前平台費：{fee}。由 ZhaoXi 設定，從變更起對完成的訂單生效；本月仍按 {month} 計算。", policyOff: "不收佣金", perOrder: "/單", orders: "單",
  },
} satisfies Record<ZhaoXiLocale, Record<string, string>>;
type Copy = (typeof COPY)["vi-VN"];

const vnd = (x: number) => `${Math.round(x || 0).toLocaleString("vi-VN")} ₫`;
const when = (iso: string) => new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const thisMonth = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);

export default function PartnerMonthlyStatement({ organizationId }: { organizationId: string }) {
  const { locale } = useZhaoXiLocale();
  const t: Copy = COPY[locale] || COPY["vi-VN"];
  const [month, setMonth] = useState(thisMonth);
  const [data, setData] = useState<Statement | null>(null);
  const [failedQuery, setFailedQuery] = useState<string | null>(null);
  const query = `organizationId=${encodeURIComponent(organizationId)}&month=${month}`;

  useEffect(() => {
    let live = true;
    fetch(`/api/partner-revenue-statements?${query}`, { cache: "no-store" })
      .then((r) => r.json().catch(() => null))
      .then((j: { ok?: boolean; data?: Statement } | null) => { if (!live) return; if (j?.ok && j.data) setData(j.data); else setFailedQuery(query); })
      .catch(() => { if (live) setFailedQuery(query); });
    return () => { live = false; };
  }, [query]);

  const s = data?.month === month ? data : null;
  const fee = (p: Policy) => p.enabled ? [p.mode !== "fixed_per_order" ? `${(p.percentageBps / 100).toLocaleString("vi-VN")}%` : "", p.mode !== "percentage" && p.fixedPerOrder ? `${vnd(p.fixedPerOrder)}${t.perOrder}` : ""].filter(Boolean).join(" + ") || "0%" : t.policyOff;
  const monthFee = s ? fee(s.commissionPolicy) : "";
  const currentFee = s ? fee(s.currentCommissionPolicy) : "";
  return (
    <section style={{ display: "grid", gap: 12, margin: "6px 0 22px" }}>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h2 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}><Art3D kind="receipt" size={26} />{t.title}</h2>
          <p style={{ margin: "4px 0 0", color: "var(--zx-muted)", fontSize: 13 }}>{t.sub}</p>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 8 }}>
          <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--zx-muted)" }}>
            {t.month}
            <input type="month" value={month} max={thisMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} style={field} />
          </label>
          <a className="zx-btn zx-btn--glass" href={`/api/partner-revenue-statements?${query}&format=csv`}>{t.csv}</a>
        </div>
      </div>
      {failedQuery === query && !s && <p style={{ color: "var(--zx-danger)" }}>{t.error}</p>}
      {s && (
        <>
          <div style={grid}>
            <Tile icon={<Art3D kind="chart" size={24} />} label={t.revenue} value={vnd(s.totals.customerPaid)} note={`${s.totals.orderCount} ${t.orders}`} />
            <Tile icon={<ServiceArt3D code="payment" size={24} />} label={t.heldAdmin} value={vnd(s.totals.heldByPlatform)} />
            <Tile icon={<Art3D kind="store" size={24} />} label={t.heldMine} value={vnd(s.totals.heldByPartner)} />
            <Tile icon={<Art3D kind="coupons" size={24} />} label={t.commission} value={vnd(s.totals.commission)} note={`${t.policy} ${monthFee}`} />
            <Tile icon={<Art3D kind="wallet" size={24} />} label={s.totals.direction === "partner_to_platform" ? t.pay : s.totals.direction === "none" ? t.none : t.receive} value={vnd(s.totals.amountDue)} strong />
          </div>
          {currentFee !== monthFee && <p style={{ margin: 0, color: "var(--zx-muted)", fontSize: 13 }}>{t.feeNow.replace("{fee}", currentFee).replace("{month}", monthFee)}</p>}
          <div style={{ ...card, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <Art3D kind={s.payout.status === "paid" ? "check" : "hourglass"} size={28} />
            <div style={{ display: "grid", gap: 2 }}>
              <b>{!s.closed ? t.open : s.payout.status === "paid" ? t.paid : t.unpaid}</b>
              {s.payout.status === "paid" && <small style={{ color: "var(--zx-muted)" }}>{t.paidOn}: {s.payout.paidOn}{s.payout.note ? ` · ${t.note}: ${s.payout.note}` : ""}</small>}
              {s.payout.changedSinceMarked && <small style={{ color: "var(--zx-warning)" }}>{t.changed}</small>}
            </div>
          </div>
          {s.lines.length ? (
            <div className="zx-table-wrap">
              <table className="zx-table">
                <thead><tr><th>{t.code}</th><th>{t.completed}</th><th>{t.method}</th><th>{t.revenue}</th><th>{t.commission}</th><th>{t.net}</th></tr></thead>
                <tbody>
                  {s.lines.map((l) => (
                    <tr key={l.requestId}>
                      <td data-label={t.code}><b>{l.requestCode}</b></td>
                      <td data-label={t.completed}>{when(l.completedAt)}</td>
                      <td data-label={t.method}>{t[l.channel]}</td>
                      <td data-label={t.revenue}>{vnd(l.customerPaid)}</td>
                      <td data-label={t.commission}>{vnd(l.commission)}</td>
                      <td data-label={t.net} style={{ fontWeight: 700, color: l.netToPartner >= 0 ? "var(--zx-green-strong)" : "var(--zx-warning)" }}>{l.netToPartner >= 0 ? "+" : "−"}{vnd(Math.abs(l.netToPartner))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <small style={{ color: "var(--zx-muted)" }}>{t.empty}</small>}
        </>
      )}
    </section>
  );
}

function Tile({ icon, label, value, note, strong = false }: { icon: ReactNode; label: string; value: string; note?: string; strong?: boolean }) {
  return (
    <div style={{ ...card, display: "flex", gap: 10, alignItems: "flex-start" }}>
      {icon}
      <div style={{ display: "grid", gap: 3, minWidth: 0 }}>
        <small style={{ color: "var(--zx-muted)" }}>{label}</small>
        <b style={{ fontSize: strong ? 19 : 16, color: strong ? "var(--zx-green-strong)" : undefined }}>{value}</b>
        {note && <small style={{ color: "var(--zx-subtle)" }}>{note}</small>}
      </div>
    </div>
  );
}

const grid = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 10 } as const;
const card = { padding: 16, border: 0, borderRadius: "var(--zx-r-lg)", background: "var(--zx-surface)", boxShadow: "var(--zx-shadow-card)" } as const;
const field = { minHeight: 40, padding: "0 12px", border: 0, borderRadius: 12, background: "var(--zx-surface)", boxShadow: "var(--zx-shadow-card)", font: "inherit", color: "var(--zx-ink)" } as const;
