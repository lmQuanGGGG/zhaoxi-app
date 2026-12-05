"use client";
import { useCallback, useMemo, useState } from "react";
import { useZhaoXiLocale, type ZhaoXiLocale } from "@zhaoxi/i18n";
import { useClientSWR } from "./_lib/client-cache";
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
  FilterSelect,
  FormGrid,
  InlineStatus,
  KpiRow,
  Page,
  PageHeader,
  RefreshButton,
  matchesQuery,
  type BadgeTone,
  type Column,
} from "./_components/panel-kit";

/*
 * "Chất lượng đối tác": what used to be four stacked blocks (quality risk, compliance cases, trust
 * score, certification badges) joined per partner into one table, with every action in the partner's
 * side panel.
 */

type Org = { id: string; name?: string | null; code?: string };
type Flag = { code: string; severity: string; value: number; threshold: number };
type QualityRow = { organization: Org; summary: { qualityScore: number }; risk: { riskLevel: string; flags: Flag[] } };
type CaseRow = { organization: Org; case: { id: string; status: string; deadlineAt: string; reason?: string; correctivePlan?: { summary?: string } | null; evidence?: unknown[] } };
type TrustRow = { organization: Org; trustScore: number; tier: string; riskLevel: string; qualityScore: number; performance: { slaMetRate: number; refundEtaMetRate: number }; compliance: { totalCases: number; recoveredCases: number } };
type BadgeRow = { organization: Org; activeBadges: Array<{ id: string; type: string }> };
type Sources = {
  quality: QualityRow[];
  cases: CaseRow[];
  trust: { summary?: { averageTrustScore: number; reviewRequired: number }; partners: TrustRow[] };
  badges: { badgeTypes: string[]; partners: BadgeRow[] };
};
type Partner = { id: string; name: string; trust?: TrustRow; quality?: QualityRow; cases: CaseRow[]; badges: BadgeRow["activeBadges"] };
type Filter = "all" | "review" | "risk" | "cases";

const CLOSED_CASE = new Set(["recovered", "closed"]);
const HIGH_RISK = new Set(["high", "critical"]);
const RISK_TONE: Record<string, BadgeTone> = { low: "green", watch: "blue", elevated: "amber", high: "red", critical: "red" };
const TIER_TONE: Record<string, BadgeTone> = { excellent: "green", trusted: "green", standard: "blue", watch: "amber", restricted_review: "red" };

const vi = {
  title: "Chất lượng đối tác",
  purpose: "Điểm tin cậy, cảnh báo chất lượng, hồ sơ khắc phục và huy hiệu của từng đối tác. Chỉ là gợi ý cho quản trị viên, không tự động phạt đối tác.",
  review: "Cần xem xét",
  risky: "Rủi ro cao",
  openCases: "Hồ sơ khắc phục đang mở",
  average: "Điểm tin cậy trung bình",
  search: "Tìm đối tác",
  filter: "Lọc đối tác",
  all: "Mọi đối tác",
  partner: "Đối tác",
  trust: "Điểm tin cậy",
  tierCol: "Xếp hạng",
  riskCol: "Mức rủi ro",
  sla: "Đúng hạn hỗ trợ",
  refund: "Hoàn tiền đúng hạn",
  cases: "Hồ sơ",
  recovered: "Đã khắc phục",
  quality: "Điểm chất lượng",
  empty: "Chưa có đối tác nào có dữ liệu chất lượng.",
  warnings: "Cảnh báo",
  noWarnings: "Không có cảnh báo.",
  threshold: "ngưỡng {v}",
  intervene: "Can thiệp",
  note: "Ghi chú cho lần can thiệp",
  caseTitle: "Hồ sơ khắc phục",
  noCases: "Không có hồ sơ nào.",
  deadline: "Hạn",
  plan: "Kế hoạch của đối tác",
  evidence: "{n} bằng chứng",
  decisionNote: "Ghi chú quyết định",
  badgesTitle: "Huy hiệu",
  noBadges: "Chưa có huy hiệu.",
  revoke: "Thu hồi",
  revokeReason: "Lý do thu hồi huy hiệu:",
  issue: "Cấp huy hiệu",
  badgeType: "Loại huy hiệu",
  reason: "Lý do",
  evidenceRef: "Tài liệu chứng minh",
  expiry: "Hết hạn",
  done: "Đã cập nhật",
  failed: "Không thực hiện được, thử lại sau.",
  risk: { low: "Thấp", watch: "Theo dõi", elevated: "Tăng", high: "Cao", critical: "Nghiêm trọng" } as Record<string, string>,
  tier: { excellent: "Xuất sắc", trusted: "Tin cậy", standard: "Tiêu chuẩn", watch: "Cần theo dõi", restricted_review: "Hạn chế, chờ xét" } as Record<string, string>,
  caseStatus: { action_required: "Chờ đối tác khắc phục", plan_submitted: "Đối tác đã gửi kế hoạch", plan_approved: "Đã duyệt kế hoạch", changes_required: "Yêu cầu sửa kế hoạch", monitoring: "Đang theo dõi", recovered: "Đã khắc phục", closed: "Đã đóng" } as Record<string, string>,
  flag: { SLA_PERFORMANCE_LOW: "Hỗ trợ khách hay trễ hạn", REFUND_ETA_PERFORMANCE_LOW: "Hoàn tiền hay trễ hạn", ESCALATION_RATE_HIGH: "Nhiều yêu cầu phải chuyển cấp", PAYMENT_EXCEPTION_RATE_HIGH: "Nhiều sự cố thanh toán", OPEN_SLA_OVERDUE_HIGH: "Nhiều yêu cầu đang quá hạn" } as Record<string, string>,
  flagOther: "Chỉ số vượt ngưỡng",
  actions: { review: "Đã xem xét", warning: "Gửi cảnh báo", corrective_plan: "Yêu cầu kế hoạch khắc phục", monitor: "Theo dõi thêm", resolve: "Đã ổn" } as Record<string, string>,
  decisions: { approve: "Duyệt kế hoạch", changes_required: "Yêu cầu sửa", monitor: "Theo dõi", recover: "Xác nhận đã khắc phục", close: "Đóng hồ sơ" } as Record<string, string>,
  badge: { verified_partner: "Đối tác đã xác minh", high_service_quality: "Dịch vụ chất lượng cao", reliable_support: "Hỗ trợ đáng tin cậy", quality_recovered: "Đã cải thiện chất lượng" } as Record<string, string>,
};
type Copy = typeof vi;
const zhCN: Copy = {
  title: "合作伙伴质量", purpose: "每个合作伙伴的信任分、质量预警、整改案例和徽章。仅供管理员参考，不会自动处罚合作伙伴。",
  review: "需复核", risky: "高风险", openCases: "进行中的整改", average: "平均信任分", search: "搜索合作伙伴", filter: "筛选合作伙伴", all: "全部合作伙伴",
  partner: "合作伙伴", trust: "信任分", tierCol: "等级", riskCol: "风险", sla: "支持准时率", refund: "退款准时率", cases: "案例", recovered: "已整改", quality: "质量分", empty: "还没有合作伙伴质量数据。",
  warnings: "预警", noWarnings: "没有预警。", threshold: "阈值 {v}", intervene: "干预", note: "本次干预备注", caseTitle: "整改案例", noCases: "没有案例。", deadline: "截止", plan: "合作伙伴的整改计划", evidence: "{n} 份证据", decisionNote: "决定备注",
  badgesTitle: "徽章", noBadges: "还没有徽章。", revoke: "撤销", revokeReason: "撤销徽章的原因：", issue: "颁发徽章", badgeType: "徽章类型", reason: "原因", evidenceRef: "证明材料", expiry: "到期", done: "已更新", failed: "操作失败，请稍后重试。",
  risk: { low: "低", watch: "观察", elevated: "升高", high: "高", critical: "严重" },
  tier: { excellent: "优秀", trusted: "可信", standard: "标准", watch: "需观察", restricted_review: "受限待审" },
  caseStatus: { action_required: "待合作伙伴整改", plan_submitted: "已提交计划", plan_approved: "计划已批准", changes_required: "需修改计划", monitoring: "观察中", recovered: "已整改", closed: "已关闭" },
  flag: { SLA_PERFORMANCE_LOW: "客服经常超时", REFUND_ETA_PERFORMANCE_LOW: "退款经常超时", ESCALATION_RATE_HIGH: "升级工单较多", PAYMENT_EXCEPTION_RATE_HIGH: "支付异常较多", OPEN_SLA_OVERDUE_HIGH: "逾期工单较多" },
  flagOther: "指标超出阈值",
  actions: { review: "已复核", warning: "发出警告", corrective_plan: "要求整改计划", monitor: "继续观察", resolve: "已恢复正常" },
  decisions: { approve: "批准计划", changes_required: "要求修改", monitor: "观察", recover: "确认已整改", close: "关闭案例" },
  badge: { verified_partner: "认证商家", high_service_quality: "服务优质", reliable_support: "支持可靠", quality_recovered: "质量已恢复" },
};
const C: Record<ZhaoXiLocale, Copy> = {
  "vi-VN": vi,
  "zh-CN": zhCN,
  "zh-TW": {
    ...zhCN,
    title: "合作夥伴品質", purpose: "每個合作夥伴的信任分、品質預警、改善案例和徽章。僅供管理員參考，不會自動處罰合作夥伴。",
    review: "需複核", openCases: "進行中的改善", search: "搜尋合作夥伴", filter: "篩選合作夥伴", all: "全部合作夥伴", partner: "合作夥伴", tierCol: "等級", sla: "支援準時率", refund: "退款準時率", recovered: "已改善", quality: "品質分", empty: "還沒有合作夥伴品質資料。",
    warnings: "預警", noWarnings: "沒有預警。", threshold: "門檻 {v}", intervene: "介入", note: "本次介入備註", caseTitle: "改善案例", noCases: "沒有案例。", plan: "合作夥伴的改善計畫", evidence: "{n} 份證據", decisionNote: "決定備註",
    badgesTitle: "徽章", noBadges: "還沒有徽章。", revoke: "撤銷", revokeReason: "撤銷徽章的原因：", issue: "頒發徽章", badgeType: "徽章類型", evidenceRef: "證明資料", done: "已更新", failed: "操作失敗，請稍後重試。",
    tier: { excellent: "優秀", trusted: "可信", standard: "標準", watch: "需觀察", restricted_review: "受限待審" },
    caseStatus: { action_required: "待合作夥伴改善", plan_submitted: "已提交計畫", plan_approved: "計畫已核准", changes_required: "需修改計畫", monitoring: "觀察中", recovered: "已改善", closed: "已關閉" },
    flag: { SLA_PERFORMANCE_LOW: "客服經常逾時", REFUND_ETA_PERFORMANCE_LOW: "退款經常逾時", ESCALATION_RATE_HIGH: "升級工單較多", PAYMENT_EXCEPTION_RATE_HIGH: "支付異常較多", OPEN_SLA_OVERDUE_HIGH: "逾期工單較多" },
    flagOther: "指標超出門檻",
    actions: { review: "已複核", warning: "發出警告", corrective_plan: "要求改善計畫", monitor: "繼續觀察", resolve: "已恢復正常" },
    decisions: { approve: "核准計畫", changes_required: "要求修改", monitor: "觀察", recover: "確認已改善", close: "關閉案例" },
    badge: { verified_partner: "認證商家", high_service_quality: "服務優質", reliable_support: "支援可靠", quality_recovered: "品質已恢復" },
  },
  "en-US": {
    title: "Partner quality", purpose: "Each partner's trust score, quality warnings, corrective cases and badges. Advice for admins only; nothing penalises a partner automatically.",
    review: "Needs review", risky: "High risk", openCases: "Open corrective cases", average: "Average trust score", search: "Search partner", filter: "Filter partners", all: "All partners",
    partner: "Partner", trust: "Trust score", tierCol: "Tier", riskCol: "Risk", sla: "Support on time", refund: "Refunds on time", cases: "Cases", recovered: "Recovered", quality: "Quality score", empty: "No partner quality data yet.",
    warnings: "Warnings", noWarnings: "No warnings.", threshold: "limit {v}", intervene: "Intervene", note: "Note for this intervention", caseTitle: "Corrective cases", noCases: "No cases.", deadline: "Due", plan: "Partner's plan", evidence: "{n} pieces of evidence", decisionNote: "Decision note",
    badgesTitle: "Badges", noBadges: "No badges yet.", revoke: "Revoke", revokeReason: "Reason for revoking the badge:", issue: "Award badge", badgeType: "Badge", reason: "Reason", evidenceRef: "Supporting document", expiry: "Expires", done: "Updated", failed: "That did not work, try again later.",
    risk: { low: "Low", watch: "Watch", elevated: "Elevated", high: "High", critical: "Critical" },
    tier: { excellent: "Excellent", trusted: "Trusted", standard: "Standard", watch: "Watch", restricted_review: "Restricted, under review" },
    caseStatus: { action_required: "Waiting for partner", plan_submitted: "Plan submitted", plan_approved: "Plan approved", changes_required: "Plan needs changes", monitoring: "Monitoring", recovered: "Recovered", closed: "Closed" },
    flag: { SLA_PERFORMANCE_LOW: "Support often late", REFUND_ETA_PERFORMANCE_LOW: "Refunds often late", ESCALATION_RATE_HIGH: "Many escalated requests", PAYMENT_EXCEPTION_RATE_HIGH: "Many payment problems", OPEN_SLA_OVERDUE_HIGH: "Many overdue requests" },
    flagOther: "A measure is over its limit",
    actions: { review: "Reviewed", warning: "Send warning", corrective_plan: "Ask for a corrective plan", monitor: "Keep watching", resolve: "Back to normal" },
    decisions: { approve: "Approve plan", changes_required: "Ask for changes", monitor: "Monitor", recover: "Confirm recovered", close: "Close case" },
    badge: { verified_partner: "Verified partner", high_service_quality: "High service quality", reliable_support: "Reliable support", quality_recovered: "Quality recovered" },
  },
};
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));

async function getJson<T>(url: string, fallback: T): Promise<T> {
  const r = await fetch(url, { cache: "no-store" });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.ok) throw new Error(j?.error?.code || `HTTP_${r.status}`);
  return (j.data ?? fallback) as T;
}
async function loadSources(): Promise<Sources> {
  const [quality, cases, trust, badges] = await Promise.all([
    getJson<{ partners: QualityRow[] }>("/api/admin-partner-quality", { partners: [] }),
    getJson<CaseRow[]>("/api/admin-compliance-cases", []),
    getJson<Sources["trust"]>("/api/admin-partner-trust", { partners: [] }),
    getJson<Sources["badges"]>("/api/admin-partner-certifications", { badgeTypes: [], partners: [] }),
  ]);
  return { quality: quality.partners ?? [], cases, trust, badges };
}

function joinPartners(s: Sources): Partner[] {
  const map = new Map<string, Partner>();
  const get = (o: Org) => {
    let p = map.get(o.id);
    if (!p) map.set(o.id, (p = { id: o.id, name: o.name || "—", cases: [], badges: [] }));
    if (o.name && p.name === "—") p.name = o.name;
    return p;
  };
  for (const x of s.trust.partners ?? []) get(x.organization).trust = x;
  for (const x of s.quality) get(x.organization).quality = x;
  for (const x of s.cases) get(x.organization).cases.push(x);
  for (const x of s.badges.partners ?? []) get(x.organization).badges = x.activeBadges ?? [];
  return [...map.values()];
}
/** No quality or trust data yet means no risk reading, not "low". */
const riskOf = (p: Partner): string | null => p.quality?.risk.riskLevel ?? p.trust?.riskLevel ?? null;
const RISK_ORDER = ["low", "watch", "elevated", "high", "critical"];
const openCases = (p: Partner) => p.cases.filter((c) => !CLOSED_CASE.has(c.case.status)).length;
const needsReview = (p: Partner) => p.trust?.tier === "restricted_review" || HIGH_RISK.has(riskOf(p) ?? "") || (p.quality?.risk.flags ?? []).some((f) => f.severity === "critical");

export default function PartnerTrustScreen() {
  const { locale } = useZhaoXiLocale();
  const t = C[locale] ?? vi;
  const data = useClientSWR<Sources>("admin-partner-trust-screen", loadSources, { ttlMs: 30000 });
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<string | null>(null);
  const partners = useMemo(() => (data.data ? joinPartners(data.data) : []), [data.data]);
  const counts = useMemo(() => ({ review: partners.filter(needsReview).length, risk: partners.filter((p) => HIGH_RISK.has(riskOf(p) ?? "")).length, cases: partners.reduce((n, p) => n + openCases(p), 0) }), [partners]);
  const toggle = (f: Filter) => setFilter((cur) => (cur === f ? "all" : f));
  const rows = useMemo(
    () => partners.filter((p) => {
      if (filter === "review" && !needsReview(p)) return false;
      if (filter === "risk" && !HIGH_RISK.has(riskOf(p) ?? "")) return false;
      if (filter === "cases" && openCases(p) === 0) return false;
      return matchesQuery(query, p.name);
    }),
    [partners, filter, query],
  );
  const pct = (v?: number) => (v == null ? <span className="zx-muted">—</span> : `${v}%`);
  const columns: Column<Partner>[] = [
    { key: "name", header: t.partner, label: t.partner, primary: true, sortValue: (p) => p.name, render: (p) => <CellTitle title={p.name} sub={p.badges.length ? p.badges.map((b) => t.badge[b.type] ?? b.type).join(" · ") : undefined} /> },
    { key: "trust", header: t.trust, label: t.trust, align: "end", sortValue: (p) => p.trust?.trustScore ?? null, render: (p) => (p.trust ? <b>{p.trust.trustScore}</b> : <span className="zx-muted">—</span>) },
    { key: "tier", header: t.tierCol, label: t.tierCol, sortValue: (p) => p.trust?.trustScore ?? null, render: (p) => (p.trust ? <Badge tone={TIER_TONE[p.trust.tier] ?? "grey"}>{t.tier[p.trust.tier] ?? t.tier.standard}</Badge> : <span className="zx-muted">—</span>) },
    { key: "risk", header: t.riskCol, label: t.riskCol, sortValue: (p) => (riskOf(p) ? RISK_ORDER.indexOf(riskOf(p)!) : null), render: (p) => { const r = riskOf(p); return r ? <Badge tone={RISK_TONE[r] ?? "grey"}>{t.risk[r] ?? t.risk.watch}</Badge> : <span className="zx-muted">—</span>; } },
    { key: "sla", header: t.sla, label: t.sla, align: "end", hideOnPhone: true, sortValue: (p) => p.trust?.performance.slaMetRate ?? null, render: (p) => pct(p.trust?.performance.slaMetRate) },
    { key: "cases", header: t.cases, label: t.cases, align: "end", sortValue: (p) => openCases(p), render: (p) => (openCases(p) ? <Badge tone="amber">{openCases(p)}</Badge> : <span className="zx-muted">0</span>) },
  ];
  const current = partners.find((p) => p.id === selected) ?? null;

  return (
    <Page>
      <PageHeader icon="security" title={t.title} purpose={t.purpose} aside={<RefreshButton onClick={() => void data.revalidate()} busy={data.loading} />} />
      <KpiRow
        items={[
          { icon: "attention", label: t.review, value: counts.review, alert: counts.review > 0, onClick: () => toggle("review"), active: filter === "review" },
          { icon: "emergency", label: t.risky, value: counts.risk, alert: counts.risk > 0, onClick: () => toggle("risk"), active: filter === "risk" },
          { icon: "clipboard", label: t.openCases, value: counts.cases, onClick: () => toggle("cases"), active: filter === "cases" },
          { icon: "medal", label: t.average, value: data.data?.trust.partners?.length ? data.data.trust.summary?.averageTrustScore ?? "—" : "—" },
        ]}
      />
      <FilterBar query={query} onQuery={setQuery} placeholder={t.search} count={rows.length} total={partners.length} onClear={query || filter !== "all" ? () => { setQuery(""); setFilter("all"); } : undefined}>
        <FilterSelect label={t.filter} value={filter} onChange={setFilter} options={[{ value: "all", label: t.all }, { value: "review", label: t.review }, { value: "risk", label: t.risky }, { value: "cases", label: t.openCases }]} />
      </FilterBar>
      <DataTable rows={rows} columns={columns} rowKey={(p) => p.id} onRowClick={(p) => setSelected(p.id)} selectedKey={selected} initialSort={{ key: "risk", dir: "desc" }} loading={data.loading} error={Boolean(data.error)} onRetry={() => void data.revalidate()} emptyMessage={t.empty} emptyIcon="security" filtered={Boolean(query) || filter !== "all"} rowTone={(p) => (needsReview(p) ? "alert" : undefined)} />
      <PartnerDrawer partner={current} badgeTypes={data.data?.badges.badgeTypes ?? []} t={t} locale={locale} onClose={() => setSelected(null)} onChanged={() => void data.revalidate()} pct={pct} />
    </Page>
  );
}

function PartnerDrawer({ partner: p, badgeTypes, t, locale, onClose, onChanged, pct }: { partner: Partner | null; badgeTypes: string[]; t: Copy; locale: ZhaoXiLocale; onClose: () => void; onChanged: () => void; pct: (v?: number) => React.ReactNode }) {
  const [note, setNote] = useState("");
  const [badge, setBadge] = useState({ type: "", reason: "", evidence: "", expiry: "" });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<boolean | null>(null);
  const send = useCallback(async (url: string, method: string, body: unknown) => {
    setBusy(true);
    setResult(null);
    try {
      const r = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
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
  }, [onChanged]);
  const close = () => { setNote(""); setResult(null); setBadge({ type: "", reason: "", evidence: "", expiry: "" }); onClose(); };
  const risk = p ? riskOf(p) : null;

  return (
    <Drawer
      open={Boolean(p)}
      wide
      onClose={close}
      title={p?.name ?? ""}
      badge={risk ? <Badge tone={RISK_TONE[risk] ?? "grey"}>{t.risk[risk] ?? t.risk.watch}</Badge> : undefined}
      subtitle={p?.trust ? `${t.trust}: ${p.trust.trustScore} · ${t.tier[p.trust.tier] ?? ""}` : undefined}
      footer={result !== null ? <InlineStatus tone={result ? "ok" : "error"}>{result ? t.done : t.failed}</InlineStatus> : undefined}
    >
      {p && (
        <>
          {p.trust && (
            <DrawerSection title={t.trust}>
              <DetailList items={[[t.quality, p.trust.qualityScore], [t.sla, pct(p.trust.performance.slaMetRate)], [t.refund, pct(p.trust.performance.refundEtaMetRate)], [t.cases, p.trust.compliance.totalCases], [t.recovered, p.trust.compliance.recoveredCases]]} />
            </DrawerSection>
          )}
          <DrawerSection title={t.warnings}>
            {(p.quality?.risk.flags ?? []).length === 0 ? (
              <p className="zx-muted" style={{ margin: 0 }}>{t.noWarnings}</p>
            ) : (
              <ul className="zx-rows">
                {p.quality!.risk.flags.map((f) => (
                  <li key={f.code}>
                    <span>{t.flag[f.code] ?? t.flagOther}</span>
                    <Badge tone={f.severity === "critical" ? "red" : f.severity === "high" ? "amber" : "grey"}>{f.value} · {fill(t.threshold, { v: f.threshold })}</Badge>
                  </li>
                ))}
              </ul>
            )}
            {p.quality && (
              <>
                <Field label={t.note}><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {Object.entries(t.actions).map(([a, label]) => (
                    <Button key={a} size="sm" tone={a === "warning" ? "warning" : "secondary"} disabled={busy} onClick={() => void send(`/api/admin-partner-quality/${p.id}/interventions`, "POST", { action: a, note })}>{label}</Button>
                  ))}
                </div>
              </>
            )}
          </DrawerSection>
          <DrawerSection title={t.caseTitle}>
            {p.cases.length === 0 ? (
              <p className="zx-muted" style={{ margin: 0 }}>{t.noCases}</p>
            ) : p.cases.map(({ case: c }) => (
              <div key={c.id} style={{ display: "grid", gap: 8, paddingBottom: 12 }}>
                <DetailList
                  items={[
                    [t.cases, <Badge key="s" tone={CLOSED_CASE.has(c.status) ? "green" : "amber"}>{t.caseStatus[c.status] ?? t.caseStatus.monitoring}</Badge>],
                    [t.deadline, new Date(c.deadlineAt).toLocaleString(locale, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })],
                    c.reason ? [t.reason, c.reason] : null,
                    c.correctivePlan?.summary ? [t.plan, c.correctivePlan.summary] : null,
                    (c.evidence ?? []).length ? [t.evidenceRef, fill(t.evidence, { n: (c.evidence ?? []).length })] : null,
                  ]}
                />
                {!CLOSED_CASE.has(c.status) && (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {Object.entries(t.decisions).map(([d, label]) => (
                      <Button key={d} size="sm" tone={d === "approve" || d === "recover" ? "primary" : "secondary"} disabled={busy} onClick={() => void send(`/api/admin-compliance-cases/${p.id}/${c.id}`, "PATCH", { decision: d, note })}>{label}</Button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </DrawerSection>
          <DrawerSection title={t.badgesTitle}>
            {p.badges.length === 0 ? (
              <p className="zx-muted" style={{ margin: 0 }}>{t.noBadges}</p>
            ) : (
              <ul className="zx-rows">
                {p.badges.map((b) => (
                  <li key={b.id}>
                    <span>{t.badge[b.type] ?? b.type}</span>
                    <Button size="sm" tone="quiet" disabled={busy} onClick={() => { const reason = window.prompt(t.revokeReason) || ""; if (reason) void send(`/api/admin-partner-certifications/${p.id}/${b.id}`, "DELETE", { reason }); }}>{t.revoke}</Button>
                  </li>
                ))}
              </ul>
            )}
            <FormGrid>
              <Field label={t.badgeType}>
                <select value={badge.type || badgeTypes[0] || ""} onChange={(e) => setBadge({ ...badge, type: e.target.value })}>
                  {badgeTypes.map((b) => <option key={b} value={b}>{t.badge[b] ?? b}</option>)}
                </select>
              </Field>
              <Field label={t.expiry}><input type="date" value={badge.expiry} onChange={(e) => setBadge({ ...badge, expiry: e.target.value })} /></Field>
              <Field label={t.reason} wide><input value={badge.reason} onChange={(e) => setBadge({ ...badge, reason: e.target.value })} /></Field>
              <Field label={t.evidenceRef} wide><input value={badge.evidence} onChange={(e) => setBadge({ ...badge, evidence: e.target.value })} /></Field>
            </FormGrid>
            <div><Button tone="primary" disabled={busy || !badge.reason.trim()} onClick={() => void send("/api/admin-partner-certifications", "POST", { organizationId: p.id, type: badge.type || badgeTypes[0] || "verified_partner", reason: badge.reason, evidenceReference: badge.evidence, expiresAt: badge.expiry || null })}>{t.issue}</Button></div>
          </DrawerSection>
        </>
      )}
    </Drawer>
  );
}
