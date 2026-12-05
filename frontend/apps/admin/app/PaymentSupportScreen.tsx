"use client";
import { useCallback, useMemo, useState } from "react";
import { useZhaoXiLocale, type ZhaoXiLocale } from "@zhaoxi/i18n";
import { useClientSWR } from "./_lib/client-cache";
import { formatMoney, formatTime } from "./_lib/admin-copy";
import {
  Badge,
  Button,
  CellTitle,
  DataTable,
  DetailList,
  Drawer,
  DrawerSection,
  Field,
  FilterBar,
  InlineStatus,
  KpiRow,
  Notice,
  Page,
  PageHeader,
  RefreshButton,
  Segmented,
  matchesQuery,
  type BadgeTone,
  type Column,
} from "./_components/panel-kit";

/*
 * "Sự cố thanh toán": payments whose status disagrees with the provider, failed payment operations and
 * customers' payment complaints, as three tabs. The old per-partner support analytics block is gone:
 * the same figures live on the partner quality screen.
 */

type Recon = { requestId: string; organizationId: string; intentId: string; currentStatus: string; providerStatus: string; matched: boolean; amount: number; provider: string; lastEventAt: string };
type ReconData = { reconciliation: Recon[]; summary: { mismatches: number; paidAmount: number } };
type ExceptionRow = { requestId: string; organizationId: string; exception: { type: string; error?: string; createdAt?: string } };
type Ticket = { requestId: string; organizationId: string; overdue: boolean; ticket: { stage: string; category: string; message: string; createdAt: string; slaDueAt?: string } };
type Org = { organization: { id: string; name: string } };
type Data = { recon: ReconData; exceptions: ExceptionRow[]; tickets: Ticket[]; orgs: Map<string, string> };
type Tab = "recon" | "exceptions" | "tickets";
type Selected = { kind: "exception"; row: ExceptionRow } | { kind: "ticket"; row: Ticket } | null;

const CLOSED = new Set(["resolved", "closed"]);

const vi = {
  title: "Sự cố thanh toán",
  purpose: "Khách trả tiền thẳng cho đối tác. Ở đây là các giao dịch lệch trạng thái, lỗi khi xử lý thanh toán và khiếu nại thanh toán của khách.",
  mismatch: "Giao dịch lệch trạng thái",
  failures: "Lỗi thanh toán chưa xử lý",
  overdue: "Khiếu nại quá hạn",
  paid: "Khách đã trả qua đối tác",
  tabRecon: "Cần đối soát",
  tabExceptions: "Lỗi thanh toán",
  tabTickets: "Khiếu nại",
  search: "Tìm đối tác hoặc nội dung",
  partner: "Đối tác",
  ours: "Trạng thái trên ZhaoXi",
  theirs: "Trạng thái bên cổng",
  amount: "Số tiền",
  when: "Lúc",
  repair: "Cập nhật theo cổng",
  allMatched: "Mọi giao dịch đều khớp với cổng thanh toán.",
  problem: "Sự cố",
  noExceptions: "Không có lỗi thanh toán nào chờ xử lý.",
  category: "Loại khiếu nại",
  stage: "Tình trạng",
  due: "Hạn xử lý",
  noTickets: "Không có khiếu nại thanh toán nào đang mở.",
  showClosed: "Gồm cả đã xong",
  note: "Ghi chú",
  resolve: "Đánh dấu đã xử lý",
  escalate: "Chuyển cấp xử lý",
  technical: "Chi tiết kỹ thuật (để gửi kỹ thuật viên)",
  message: "Khách viết",
  done: "Đã cập nhật",
  failed: "Không thực hiện được, thử lại sau.",
  pay: { not_started: "Chưa thanh toán", pending: "Đang chờ", paid: "Đã trả", failed: "Thất bại", cancelled: "Đã hủy", refunded: "Đã hoàn tiền" } as Record<string, string>,
  op: { create: "Lỗi khi tạo thanh toán", query: "Lỗi khi tra cứu thanh toán", close: "Lỗi khi đóng thanh toán", refund: "Lỗi khi hoàn tiền" } as Record<string, string>,
  opOther: "Lỗi xử lý thanh toán",
  stages: { open: "Mới", partner_review: "Đối tác đang xem", awaiting_refund: "Chờ hoàn tiền", escalated: "Đã chuyển cấp", resolved: "Đã xử lý", closed: "Đã đóng" } as Record<string, string>,
  categories: { payment_failed: "Thanh toán không thành công", double_charge: "Bị trừ tiền hai lần", wrong_amount: "Sai số tiền", refund: "Cần hoàn tiền", not_received: "Đối tác chưa nhận được tiền" } as Record<string, string>,
  categoryOther: "Vấn đề thanh toán khác",
};
type Copy = typeof vi;
const zhCN: Copy = {
  title: "支付问题", purpose: "客户直接付款给合作伙伴。这里是状态不一致的交易、支付处理失败和客户的支付投诉。",
  mismatch: "状态不一致的交易", failures: "未处理的支付错误", overdue: "逾期投诉", paid: "客户已付给合作伙伴",
  tabRecon: "待对账", tabExceptions: "支付错误", tabTickets: "投诉", search: "搜索合作伙伴或内容",
  partner: "合作伙伴", ours: "ZhaoXi 状态", theirs: "支付渠道状态", amount: "金额", when: "时间", repair: "按渠道状态更新", allMatched: "所有交易都与支付渠道一致。",
  problem: "问题", noExceptions: "没有待处理的支付错误。", category: "投诉类型", stage: "进度", due: "处理期限", noTickets: "没有进行中的支付投诉。", showClosed: "包含已完成",
  note: "备注", resolve: "标记已处理", escalate: "升级处理", technical: "技术详情（可转给技术人员）", message: "客户留言", done: "已更新", failed: "操作失败，请稍后重试。",
  pay: { not_started: "未付款", pending: "等待中", paid: "已付款", failed: "失败", cancelled: "已取消", refunded: "已退款" },
  op: { create: "创建支付失败", query: "查询支付失败", close: "关闭支付失败", refund: "退款失败" }, opOther: "支付处理失败",
  stages: { open: "新", partner_review: "合作伙伴处理中", awaiting_refund: "等待退款", escalated: "已升级", resolved: "已处理", closed: "已关闭" },
  categories: { payment_failed: "付款未成功", double_charge: "重复扣款", wrong_amount: "金额错误", refund: "需要退款", not_received: "合作伙伴未收到款项" }, categoryOther: "其他支付问题",
};
const C: Record<ZhaoXiLocale, Copy> = {
  "vi-VN": vi,
  "zh-CN": zhCN,
  "zh-TW": {
    ...zhCN,
    title: "支付問題", purpose: "客戶直接付款給合作夥伴。這裡是狀態不一致的交易、支付處理失敗和客戶的支付投訴。",
    mismatch: "狀態不一致的交易", failures: "未處理的支付錯誤", overdue: "逾期投訴", paid: "客戶已付給合作夥伴", tabRecon: "待對帳", tabExceptions: "支付錯誤", search: "搜尋合作夥伴或內容",
    partner: "合作夥伴", theirs: "支付管道狀態", repair: "按管道狀態更新", allMatched: "所有交易都與支付管道一致。", noExceptions: "沒有待處理的支付錯誤。", category: "投訴類型", noTickets: "沒有進行中的支付投訴。",
    note: "備註", escalate: "升級處理", technical: "技術詳情（可轉給技術人員）", message: "客戶留言", failed: "操作失敗，請稍後重試。",
    op: { create: "建立支付失敗", query: "查詢支付失敗", close: "關閉支付失敗", refund: "退款失敗" },
    stages: { open: "新", partner_review: "合作夥伴處理中", awaiting_refund: "等待退款", escalated: "已升級", resolved: "已處理", closed: "已關閉" },
    categories: { payment_failed: "付款未成功", double_charge: "重複扣款", wrong_amount: "金額錯誤", refund: "需要退款", not_received: "合作夥伴未收到款項" }, categoryOther: "其他支付問題",
  },
  "en-US": {
    title: "Payment problems", purpose: "Customers pay partners directly. These are payments whose status disagrees with the gateway, failed payment operations and customers' payment complaints.",
    mismatch: "Status mismatches", failures: "Unhandled payment errors", overdue: "Overdue complaints", paid: "Paid to partners",
    tabRecon: "To reconcile", tabExceptions: "Payment errors", tabTickets: "Complaints", search: "Search partner or text",
    partner: "Partner", ours: "Status on ZhaoXi", theirs: "Status at gateway", amount: "Amount", when: "When", repair: "Use gateway status", allMatched: "Every payment matches its gateway.",
    problem: "Problem", noExceptions: "No payment errors waiting.", category: "Complaint", stage: "Progress", due: "Due", noTickets: "No open payment complaints.", showClosed: "Include finished",
    note: "Note", resolve: "Mark handled", escalate: "Escalate", technical: "Technical details (for an engineer)", message: "Customer wrote", done: "Updated", failed: "That did not work, try again later.",
    pay: { not_started: "Not paid", pending: "Pending", paid: "Paid", failed: "Failed", cancelled: "Cancelled", refunded: "Refunded" },
    op: { create: "Could not create the payment", query: "Could not check the payment", close: "Could not close the payment", refund: "Could not refund" }, opOther: "Payment processing failed",
    stages: { open: "New", partner_review: "Partner reviewing", awaiting_refund: "Awaiting refund", escalated: "Escalated", resolved: "Handled", closed: "Closed" },
    categories: { payment_failed: "Payment did not go through", double_charge: "Charged twice", wrong_amount: "Wrong amount", refund: "Needs a refund", not_received: "Partner did not receive it" }, categoryOther: "Other payment problem",
  },
};
const PAY_TONE: Record<string, BadgeTone> = { paid: "green", pending: "amber", failed: "red", cancelled: "grey", refunded: "violet", not_started: "grey" };

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: "no-store" });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.ok) throw new Error(j?.error?.code || `HTTP_${r.status}`);
  return j.data as T;
}
async function loadAll(): Promise<Data> {
  const [recon, exceptions, tickets, orgs] = await Promise.all([
    getJson<ReconData>("/api/admin-payment-reconciliation"),
    getJson<ExceptionRow[]>("/api/admin-payment-exceptions"),
    getJson<Ticket[]>("/api/admin-payment-support"),
    getJson<Org[]>("/api/admin-partner-payment-gateways").catch(() => [] as Org[]),
  ]);
  return { recon, exceptions, tickets, orgs: new Map(orgs.map((o) => [o.organization.id, o.organization.name])) };
}

export default function PaymentSupportScreen() {
  const { locale } = useZhaoXiLocale();
  const t = C[locale] ?? vi;
  const data = useClientSWR<Data>("admin-payment-support-screen", loadAll, { ttlMs: 20000 });
  const [tab, setTab] = useState<Tab>("recon");
  const [query, setQuery] = useState("");
  const [showClosed, setShowClosed] = useState(false);
  const [selected, setSelected] = useState<Selected>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const orgName = useCallback((id: string) => data.data?.orgs.get(id) ?? "—", [data.data]);
  const switchTab = (next: Tab) => { setTab(next); setQuery(""); };

  const mismatches = useMemo(() => (data.data?.recon.reconciliation ?? []).filter((r) => !r.matched && matchesQuery(query, orgName(r.organizationId))), [data.data, query, orgName]);
  const exceptions = useMemo(() => (data.data?.exceptions ?? []).filter((r) => matchesQuery(query, orgName(r.organizationId))), [data.data, query, orgName]);
  const allTickets = useMemo(() => data.data?.tickets ?? [], [data.data]);
  const tickets = useMemo(() => allTickets.filter((r) => (showClosed || !CLOSED.has(r.ticket.stage)) && matchesQuery(query, orgName(r.organizationId), r.ticket.message)), [allTickets, showClosed, query, orgName]);
  const overdue = allTickets.filter((r) => r.overdue).length;

  async function repair(r: Recon) {
    setBusy(r.requestId);
    try {
      await fetch(`/api/admin-payment-reconciliation/${r.requestId}`, { method: "POST" });
      await data.revalidate();
    } finally {
      setBusy(null);
    }
  }
  const pay = (s: string) => <Badge tone={PAY_TONE[s] ?? "grey"}>{t.pay[s] ?? t.pay.pending}</Badge>;
  const opLabel = (type: string) => t.op[type.replace(/_failed$/, "")] ?? t.opOther;
  const category = (c: string) => t.categories[c] ?? t.categoryOther;

  const reconColumns: Column<Recon>[] = [
    { key: "partner", header: t.partner, label: t.partner, primary: true, sortValue: (r) => orgName(r.organizationId), render: (r) => <b>{orgName(r.organizationId)}</b> },
    { key: "ours", header: t.ours, label: t.ours, render: (r) => pay(r.currentStatus) },
    { key: "theirs", header: t.theirs, label: t.theirs, render: (r) => pay(r.providerStatus) },
    { key: "amount", header: t.amount, label: t.amount, align: "end", sortValue: (r) => r.amount, render: (r) => formatMoney(Number(r.amount) || 0, locale) },
    { key: "when", header: t.when, label: t.when, align: "end", hideOnPhone: true, sortValue: (r) => r.lastEventAt, render: (r) => <span className="zx-muted zx-num">{formatTime(r.lastEventAt, locale)}</span> },
  ];
  const exceptionColumns: Column<ExceptionRow>[] = [
    { key: "partner", header: t.partner, label: t.partner, primary: true, sortValue: (r) => orgName(r.organizationId), render: (r) => <CellTitle title={orgName(r.organizationId)} sub={opLabel(r.exception.type)} /> },
    { key: "when", header: t.when, label: t.when, align: "end", sortValue: (r) => r.exception.createdAt ?? "", render: (r) => <span className="zx-muted zx-num">{r.exception.createdAt ? formatTime(r.exception.createdAt, locale) : "—"}</span> },
  ];
  const ticketColumns: Column<Ticket>[] = [
    { key: "category", header: t.category, label: t.category, primary: true, sortValue: (r) => category(r.ticket.category), render: (r) => <CellTitle title={category(r.ticket.category)} sub={r.ticket.message} /> },
    { key: "partner", header: t.partner, label: t.partner, sortValue: (r) => orgName(r.organizationId), render: (r) => orgName(r.organizationId) },
    { key: "stage", header: t.stage, label: t.stage, sortValue: (r) => r.ticket.stage, render: (r) => <Badge tone={CLOSED.has(r.ticket.stage) ? "green" : r.overdue ? "red" : "amber"}>{t.stages[r.ticket.stage] ?? t.stages.open}</Badge> },
    { key: "due", header: t.due, label: t.due, align: "end", sortValue: (r) => r.ticket.slaDueAt ?? "", render: (r) => <span className="zx-num" style={{ color: r.overdue ? "var(--zx-danger, #b42318)" : undefined }}>{r.ticket.slaDueAt ? formatTime(r.ticket.slaDueAt, locale) : "—"}</span> },
  ];

  const tabs = <Segmented variant="underline" label={t.title} value={tab} onChange={switchTab} options={[{ value: "recon", label: t.tabRecon, count: data.data?.recon.summary.mismatches || undefined }, { value: "exceptions", label: t.tabExceptions, count: data.data?.exceptions.length || undefined }, { value: "tickets", label: t.tabTickets, count: allTickets.filter((r) => !CLOSED.has(r.ticket.stage)).length || undefined }]} />;
  const common = { loading: data.loading, error: Boolean(data.error), onRetry: () => void data.revalidate(), filtered: Boolean(query) };

  return (
    <Page>
      <PageHeader icon={{ service: "payment" }} title={t.title} purpose={t.purpose} aside={<RefreshButton onClick={() => void data.revalidate()} busy={data.loading} />} />
      <KpiRow
        items={[
          { icon: "attention", label: t.mismatch, value: data.data?.recon.summary.mismatches ?? 0, alert: Boolean(data.data?.recon.summary.mismatches), onClick: () => switchTab("recon"), active: tab === "recon" },
          { icon: "emergency", label: t.failures, value: data.data?.exceptions.length ?? 0, alert: Boolean(data.data?.exceptions.length), onClick: () => switchTab("exceptions"), active: tab === "exceptions" },
          { icon: "hourglass", label: t.overdue, value: overdue, alert: overdue > 0, onClick: () => switchTab("tickets"), active: tab === "tickets" },
          { icon: "wallet", label: t.paid, value: formatMoney(data.data?.recon.summary.paidAmount ?? 0, locale) },
        ]}
      />
      {tab === "recon" && (
        <>
          <FilterBar tabs={tabs} query={query} onQuery={setQuery} placeholder={t.search} count={mismatches.length} onClear={query ? () => setQuery("") : undefined} />
          <DataTable {...common} rows={mismatches} columns={reconColumns} rowKey={(r) => r.intentId} initialSort={{ key: "when", dir: "desc" }} emptyMessage={t.allMatched} emptyIcon="check" rowActions={(r) => <Button size="sm" tone="primary" disabled={busy === r.requestId} onClick={() => void repair(r)}>{t.repair}</Button>} />
        </>
      )}
      {tab === "exceptions" && (
        <>
          <FilterBar tabs={tabs} query={query} onQuery={setQuery} placeholder={t.search} count={exceptions.length} onClear={query ? () => setQuery("") : undefined} />
          <DataTable {...common} rows={exceptions} columns={exceptionColumns} rowKey={(r) => r.requestId} onRowClick={(r) => setSelected({ kind: "exception", row: r })} initialSort={{ key: "when", dir: "desc" }} emptyMessage={t.noExceptions} emptyIcon="check" rowTone={() => "alert"} />
        </>
      )}
      {tab === "tickets" && (
        <>
          <FilterBar tabs={tabs} query={query} onQuery={setQuery} placeholder={t.search} count={tickets.length} total={allTickets.length} onClear={query || showClosed ? () => { setQuery(""); setShowClosed(false); } : undefined}>
            <label className="zx-check"><input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> {t.showClosed}</label>
          </FilterBar>
          <DataTable {...common} rows={tickets} columns={ticketColumns} rowKey={(r) => r.requestId} onRowClick={(r) => setSelected({ kind: "ticket", row: r })} initialSort={{ key: "due", dir: "asc" }} emptyMessage={t.noTickets} emptyIcon="check" rowTone={(r) => (r.overdue ? "alert" : CLOSED.has(r.ticket.stage) ? "muted" : undefined)} />
        </>
      )}
      <ActionDrawer selected={selected} t={t} locale={locale} orgName={orgName} opLabel={opLabel} category={category} onClose={() => setSelected(null)} onChanged={() => void data.revalidate()} />
    </Page>
  );
}

function ActionDrawer({ selected, t, locale, orgName, opLabel, category, onClose, onChanged }: { selected: Selected; t: Copy; locale: ZhaoXiLocale; orgName: (id: string) => string; opLabel: (type: string) => string; category: (c: string) => string; onClose: () => void; onChanged: () => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<boolean | null>(null);
  async function submit() {
    if (!selected) return;
    setBusy(true);
    setResult(null);
    try {
      const url = selected.kind === "exception" ? `/api/admin-payment-exceptions/${selected.row.requestId}` : `/api/admin-payment-support/${selected.row.requestId}`;
      const r = await fetch(url, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ note }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || j?.ok === false) throw new Error();
      setResult(true);
      setNote("");
      onChanged();
    } catch {
      setResult(false);
    } finally {
      setBusy(false);
    }
  }
  const close = () => { setNote(""); setResult(null); onClose(); };
  const ticket = selected?.kind === "ticket" ? selected.row : null;
  const exception = selected?.kind === "exception" ? selected.row : null;
  const canAct = Boolean(exception) || (ticket != null && !CLOSED.has(ticket.ticket.stage) && ticket.ticket.stage !== "escalated");

  return (
    <Drawer
      open={Boolean(selected)}
      onClose={close}
      title={exception ? opLabel(exception.exception.type) : ticket ? category(ticket.ticket.category) : ""}
      subtitle={selected ? orgName(selected.row.organizationId) : undefined}
      badge={ticket ? <Badge tone={ticket.overdue ? "red" : "amber"}>{t.stages[ticket.ticket.stage] ?? t.stages.open}</Badge> : undefined}
      footer={canAct && (
        <>
          {result !== null && <InlineStatus tone={result ? "ok" : "error"}>{result ? t.done : t.failed}</InlineStatus>}
          <span className="zx-grow" />
          <Button tone={exception ? "primary" : "warning"} disabled={busy} onClick={() => void submit()}>{exception ? t.resolve : t.escalate}</Button>
        </>
      )}
    >
      {ticket && (
        <DrawerSection title={t.message}>
          <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{ticket.ticket.message}</p>
          <DetailList items={[[t.when, formatTime(ticket.ticket.createdAt, locale)], ticket.ticket.slaDueAt ? [t.due, formatTime(ticket.ticket.slaDueAt, locale)] : null]} />
        </DrawerSection>
      )}
      {exception && (
        <DrawerSection title={t.problem}>
          <DetailList items={[[t.when, exception.exception.createdAt ? formatTime(exception.exception.createdAt, locale) : "—"]]} />
          {exception.exception.error && <Notice tone="amber"><small>{t.technical}: {exception.exception.error}</small></Notice>}
        </DrawerSection>
      )}
      {canAct && <Field label={t.note}><textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>}
    </Drawer>
  );
}
