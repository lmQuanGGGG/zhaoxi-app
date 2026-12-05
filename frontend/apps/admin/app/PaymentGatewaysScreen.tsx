"use client";
import { useMemo, useState } from "react";
import { useZhaoXiLocale, type ZhaoXiLocale } from "@zhaoxi/i18n";
import { useClientSWR } from "./_lib/client-cache";
import { formatNumber, formatTime } from "./_lib/admin-copy";
import { Badge, CellTitle, DataTable, FilterBar, KpiRow, Page, PageHeader, RefreshButton, Segmented, matchesQuery, type BadgeTone, type Column } from "./_components/panel-kit";

/*
 * "Cổng thanh toán": each partner's own gateway (customers pay partners directly), the live health of
 * those connections and the gateway types ZhaoXi supports, as three tabs instead of three stacked blocks.
 */

type Gateway = { organization: { id: string; name: string }; config?: { enabled?: boolean; provider?: string; merchantId?: string } | null; readiness?: { ready: boolean; issues: string[] } };
type Runtime = { organization: { id: string; name: string }; provider: { id: string; name: string }; role: string; health: { state: string; consecutiveFailures: number; totalSuccess: number; openUntil?: string | null; lastError?: string | null } };
type Provider = { id: string; name: string; enabled: boolean; beta?: boolean; capabilities?: Record<string, boolean> };
type Data = { gateways: Gateway[]; runtime: Runtime[]; providers: Provider[] };
type Tab = "partners" | "connections" | "providers";

const vi = {
  title: "Cổng thanh toán",
  purpose: "Mỗi đối tác dùng cổng thanh toán riêng, tiền khách trả vào thẳng tài khoản đối tác. ZhaoXi chỉ theo dõi cổng đã sẵn sàng và kết nối có ổn định không.",
  notReady: "Đối tác chưa sẵn sàng nhận tiền",
  down: "Kết nối đang tạm ngắt",
  retrying: "Kết nối đang thử lại",
  providersOn: "Loại cổng đang bật",
  tabPartners: "Đối tác",
  tabConnections: "Kết nối",
  tabProviders: "Loại cổng",
  search: "Tìm đối tác",
  partner: "Đối tác",
  gateway: "Cổng",
  status: "Tình trạng",
  missing: "Còn thiếu",
  ready: "Sẵn sàng",
  notReadyBadge: "Chưa sẵn sàng",
  noPartners: "Chưa đối tác nào cài cổng thanh toán.",
  role: "Vai trò",
  primary: "Chính",
  fallback: "Dự phòng",
  failures: "Lỗi liên tiếp",
  success: "Lần thành công",
  until: "Ngắt đến",
  noConnections: "Chưa có kết nối nào được ghi nhận.",
  ok: "Ổn định",
  open: "Tạm ngắt",
  half: "Đang thử lại",
  type: "Loại cổng",
  features: "Hỗ trợ",
  on: "Đang bật",
  off: "Đang tắt",
  beta: "Thử nghiệm",
  noProviders: "Chưa có loại cổng nào.",
  issue: { gateway_disabled: "Đối tác đang tắt cổng", webhook_secret_not_bound: "Chưa gắn khóa thông báo", credential_secret_not_bound: "Chưa gắn khóa đăng nhập cổng" } as Record<string, string>,
  issueMissing: "Thiếu thông tin cài đặt",
  provider: { partner_checkout_link: "Link thanh toán của đối tác", partner_qr: "QR của đối tác", custom_api: "API riêng của đối tác" } as Record<string, string>,
  cap: { qr: "QR", redirect: "Chuyển trang", query: "Tra cứu", close: "Đóng đơn", refund: "Hoàn tiền", webhook: "Thông báo tự động", reconciliation: "Đối soát" } as Record<string, string>,
};
type Copy = typeof vi;
const zhCN: Copy = {
  title: "支付渠道", purpose: "每个合作伙伴使用自己的支付渠道，客户款项直接进入合作伙伴账户。ZhaoXi 只查看渠道是否就绪、连接是否稳定。",
  notReady: "未就绪的合作伙伴", down: "暂时断开的连接", retrying: "正在重试的连接", providersOn: "已启用的渠道类型",
  tabPartners: "合作伙伴", tabConnections: "连接", tabProviders: "渠道类型", search: "搜索合作伙伴", partner: "合作伙伴", gateway: "渠道", status: "状态", missing: "缺少", ready: "已就绪", notReadyBadge: "未就绪", noPartners: "还没有合作伙伴设置支付渠道。",
  role: "角色", primary: "主要", fallback: "备用", failures: "连续失败", success: "成功次数", until: "断开至", noConnections: "还没有连接记录。", ok: "稳定", open: "暂时断开", half: "正在重试",
  type: "渠道类型", features: "支持", on: "已启用", off: "已关闭", beta: "测试版", noProviders: "还没有渠道类型。",
  issue: { gateway_disabled: "合作伙伴已关闭渠道", webhook_secret_not_bound: "未绑定回调密钥", credential_secret_not_bound: "未绑定渠道登录密钥" }, issueMissing: "缺少设置信息",
  provider: { partner_checkout_link: "商家收款链接", partner_qr: "商家收款码", custom_api: "商家自定义接口" },
  cap: { qr: "二维码", redirect: "跳转付款", query: "查询", close: "关闭订单", refund: "退款", webhook: "回调通知", reconciliation: "对账" },
};
const C: Record<ZhaoXiLocale, Copy> = {
  "vi-VN": vi,
  "zh-CN": zhCN,
  "zh-TW": {
    ...zhCN,
    title: "支付管道", purpose: "每個合作夥伴使用自己的支付管道，客戶款項直接進入合作夥伴帳戶。ZhaoXi 只查看管道是否就緒、連線是否穩定。",
    notReady: "未就緒的合作夥伴", down: "暫時中斷的連線", retrying: "正在重試的連線", providersOn: "已啟用的管道類型",
    tabPartners: "合作夥伴", tabConnections: "連線", tabProviders: "管道類型", search: "搜尋合作夥伴", partner: "合作夥伴", gateway: "管道", status: "狀態", noPartners: "還沒有合作夥伴設定支付管道。",
    role: "角色", fallback: "備用", until: "中斷至", noConnections: "還沒有連線紀錄。", ok: "穩定", open: "暫時中斷", type: "管道類型", noProviders: "還沒有管道類型。",
    issue: { gateway_disabled: "合作夥伴已關閉管道", webhook_secret_not_bound: "未綁定回呼金鑰", credential_secret_not_bound: "未綁定管道登入金鑰" }, issueMissing: "缺少設定資訊",
    provider: { partner_checkout_link: "商家收款連結", partner_qr: "商家收款碼", custom_api: "商家自訂介面" },
    cap: { qr: "QR 碼", redirect: "跳轉付款", query: "查詢", close: "關閉訂單", refund: "退款", webhook: "回呼通知", reconciliation: "對帳" },
  },
  "en-US": {
    title: "Payment gateways", purpose: "Each partner uses its own gateway and customers' money goes straight to the partner. ZhaoXi only checks that gateways are ready and connections are stable.",
    notReady: "Partners not ready to take payments", down: "Connections paused", retrying: "Connections retrying", providersOn: "Gateway types on",
    tabPartners: "Partners", tabConnections: "Connections", tabProviders: "Gateway types", search: "Search partner", partner: "Partner", gateway: "Gateway", status: "Status", missing: "Missing", ready: "Ready", notReadyBadge: "Not ready", noPartners: "No partner has set up a gateway yet.",
    role: "Role", primary: "Main", fallback: "Backup", failures: "Failures in a row", success: "Successes", until: "Paused until", noConnections: "No connections recorded yet.", ok: "Stable", open: "Paused", half: "Retrying",
    type: "Gateway type", features: "Supports", on: "On", off: "Off", beta: "Beta", noProviders: "No gateway types yet.",
    issue: { gateway_disabled: "Partner turned the gateway off", webhook_secret_not_bound: "Notification key not linked", credential_secret_not_bound: "Gateway login key not linked" }, issueMissing: "Setup details missing",
    provider: { partner_checkout_link: "Partner checkout link", partner_qr: "Partner QR", custom_api: "Custom partner API" },
    cap: { qr: "QR", redirect: "Redirect", query: "Look up", close: "Close order", refund: "Refund", webhook: "Automatic notices", reconciliation: "Reconciliation" },
  },
};
const STATE_TONE: Record<string, BadgeTone> = { closed: "green", open: "red", half_open: "amber" };

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: "no-store" });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.ok) throw new Error(j?.error?.code || `HTTP_${r.status}`);
  return j.data as T;
}
async function loadAll(): Promise<Data> {
  const [gateways, runtime, providers] = await Promise.all([
    getJson<Gateway[]>("/api/admin-partner-payment-gateways"),
    getJson<{ rows: Runtime[] }>("/api/admin-payment-provider-runtime"),
    getJson<Provider[]>("/api/admin-payment-provider-health"),
  ]);
  return { gateways: gateways.filter((g) => g.config?.enabled || g.config?.merchantId), runtime: runtime.rows ?? [], providers };
}

export default function PaymentGatewaysScreen() {
  const { locale } = useZhaoXiLocale();
  const t = C[locale] ?? vi;
  const data = useClientSWR<Data>("admin-payment-gateways-screen", loadAll, { ttlMs: 15000 });
  const [tab, setTab] = useState<Tab>("partners");
  const [query, setQuery] = useState("");
  const switchTab = (next: Tab) => { setTab(next); setQuery(""); };
  const providerName = (id?: string, fallback?: string) => (id ? t.provider[id] : undefined) ?? fallback ?? "—";
  const issueText = (i: string) => t.issue[i] ?? (i.endsWith("_missing") ? t.issueMissing : t.issueMissing);
  const stateText = (s: string) => (s === "closed" ? t.ok : s === "open" ? t.open : t.half);

  const d = data.data;
  const gateways = useMemo(() => (d?.gateways ?? []).filter((g) => matchesQuery(query, g.organization.name)), [d, query]);
  const runtime = useMemo(() => (d?.runtime ?? []).filter((r) => matchesQuery(query, r.organization.name)), [d, query]);
  const allProviders = d?.providers ?? [];
  const providers = allProviders.filter((p) => matchesQuery(query, providerName(p.id, p.name)));
  const notReady = (d?.gateways ?? []).filter((g) => !g.readiness?.ready).length;
  const down = (d?.runtime ?? []).filter((r) => r.health.state === "open").length;
  const retrying = (d?.runtime ?? []).filter((r) => r.health.state === "half_open").length;

  const gatewayColumns: Column<Gateway>[] = [
    { key: "partner", header: t.partner, label: t.partner, primary: true, sortValue: (g) => g.organization.name, render: (g) => <CellTitle title={g.organization.name} sub={providerName(g.config?.provider)} /> },
    { key: "status", header: t.status, label: t.status, sortValue: (g) => (g.readiness?.ready ? 1 : 0), render: (g) => <Badge tone={g.readiness?.ready ? "green" : "red"}>{g.readiness?.ready ? t.ready : t.notReadyBadge}</Badge> },
    { key: "missing", header: t.missing, label: t.missing, render: (g) => (g.readiness?.ready ? <span className="zx-muted">—</span> : [...new Set((g.readiness?.issues ?? []).map(issueText))].join(" · ")) },
  ];
  const runtimeColumns: Column<Runtime>[] = [
    { key: "partner", header: t.partner, label: t.partner, primary: true, sortValue: (r) => r.organization.name, render: (r) => <CellTitle title={r.organization.name} sub={`${providerName(r.provider.id, r.provider.name)} · ${r.role === "primary" ? t.primary : t.fallback}`} /> },
    { key: "state", header: t.status, label: t.status, sortValue: (r) => ["closed", "half_open", "open"].indexOf(r.health.state), render: (r) => <span title={r.health.lastError ?? undefined}><Badge tone={STATE_TONE[r.health.state] ?? "amber"}>{stateText(r.health.state)}</Badge></span> },
    { key: "fail", header: t.failures, label: t.failures, align: "end", sortValue: (r) => r.health.consecutiveFailures, render: (r) => formatNumber(r.health.consecutiveFailures, locale) },
    { key: "success", header: t.success, label: t.success, align: "end", hideOnPhone: true, sortValue: (r) => r.health.totalSuccess, render: (r) => formatNumber(r.health.totalSuccess, locale) },
    { key: "until", header: t.until, label: t.until, align: "end", sortValue: (r) => r.health.openUntil ?? "", render: (r) => (r.health.openUntil ? <span className="zx-num">{formatTime(r.health.openUntil, locale)}</span> : <span className="zx-muted">—</span>) },
  ];
  const providerColumns: Column<Provider>[] = [
    { key: "name", header: t.type, label: t.type, primary: true, sortValue: (p) => providerName(p.id, p.name), render: (p) => <b>{providerName(p.id, p.name)}</b> },
    { key: "status", header: t.status, label: t.status, render: (p) => <span style={{ display: "inline-flex", gap: 4 }}><Badge tone={p.enabled ? "green" : "grey"}>{p.enabled ? t.on : t.off}</Badge>{p.beta && <Badge tone="violet">{t.beta}</Badge>}</span> },
    { key: "features", header: t.features, label: t.features, render: (p) => Object.entries(p.capabilities ?? {}).filter(([, v]) => v).map(([k]) => t.cap[k]).filter(Boolean).join(" · ") || <span className="zx-muted">—</span> },
  ];

  const tabs = <Segmented variant="underline" label={t.title} value={tab} onChange={switchTab} options={[{ value: "partners", label: t.tabPartners, count: notReady || undefined }, { value: "connections", label: t.tabConnections, count: down + retrying || undefined }, { value: "providers", label: t.tabProviders }]} />;
  const common = { loading: data.loading, error: Boolean(data.error), onRetry: () => void data.revalidate(), filtered: Boolean(query) };

  return (
    <Page>
      <PageHeader icon="security" title={t.title} purpose={t.purpose} aside={<RefreshButton onClick={() => void data.revalidate()} busy={data.loading} />} />
      <KpiRow
        items={[
          { icon: "attention", label: t.notReady, value: notReady, alert: notReady > 0, onClick: () => switchTab("partners"), active: tab === "partners" },
          { icon: "emergency", label: t.down, value: down, alert: down > 0, onClick: () => switchTab("connections"), active: tab === "connections" },
          { icon: "hourglass", label: t.retrying, value: retrying, onClick: () => switchTab("connections") },
          { icon: "puzzle", label: t.providersOn, value: `${allProviders.filter((p) => p.enabled).length}/${allProviders.length}`, onClick: () => switchTab("providers"), active: tab === "providers" },
        ]}
      />
      {tab === "partners" && (
        <>
          <FilterBar tabs={tabs} query={query} onQuery={setQuery} placeholder={t.search} count={gateways.length} onClear={query ? () => setQuery("") : undefined} />
          <DataTable {...common} rows={gateways} columns={gatewayColumns} rowKey={(g) => g.organization.id} initialSort={{ key: "status", dir: "asc" }} emptyMessage={t.noPartners} emptyIcon="card" rowTone={(g) => (g.readiness?.ready ? undefined : "alert")} />
        </>
      )}
      {tab === "connections" && (
        <>
          <FilterBar tabs={tabs} query={query} onQuery={setQuery} placeholder={t.search} count={runtime.length} onClear={query ? () => setQuery("") : undefined} />
          <DataTable {...common} rows={runtime} columns={runtimeColumns} rowKey={(r) => `${r.organization.id}-${r.provider.id}-${r.role}`} initialSort={{ key: "state", dir: "desc" }} emptyMessage={t.noConnections} emptyIcon="bolt" rowTone={(r) => (r.health.state === "open" ? "alert" : undefined)} />
        </>
      )}
      {tab === "providers" && (
        <>
          <FilterBar tabs={tabs} query={query} onQuery={setQuery} placeholder={t.search} count={providers.length} onClear={query ? () => setQuery("") : undefined} />
          <DataTable {...common} rows={providers} columns={providerColumns} rowKey={(p) => p.id} emptyMessage={t.noProviders} emptyIcon="puzzle" />
        </>
      )}
    </Page>
  );
}
