"use client";
import { useCallback, useMemo, useState } from "react";
import { useZhaoXiLocale, type ZhaoXiLocale } from "@zhaoxi/i18n";
import { useClientSWR } from "./_lib/client-cache";
import { formatMoney, formatNumber } from "./_lib/admin-copy";
import TravelPlatformFeePanel, { useTravelFees } from "./TravelPlatformFeePanel";
import {
  Badge,
  Button,
  CellTitle,
  DataTable,
  DetailList,
  Drawer,
  DrawerSection,
  FilterBar,
  FilterSelect,
  InlineStatus,
  KpiRow,
  Page,
  PageHeader,
  PeriodSwitch,
  RefreshButton,
  Segmented,
  matchesQuery,
  type BadgeTone,
  type Column,
  type Period,
} from "./_components/panel-kit";

/*
 * The "Du lịch" screen: experience moderation and partner performance as two tabs, with the platform
 * fee (formerly a block stacked above everything) moved into a side panel opened from the header.
 */

type Pkg = { id: string; name: string; pricingMode: string; groupPrice: number; adultPrice: number; childPrice: number; adminVerified?: boolean; adminHidden?: boolean };
type Stage = "requested" | "confirmed" | "completed" | "cancelled" | "rejected";
type Experience = {
  id: string;
  code: string;
  name: string | null;
  organizationName: string | null;
  isEnabled: boolean;
  qualityScore: number;
  qualityIssues: string[];
  moderationStatus: string;
  adminVerified: boolean;
  adminHidden: boolean;
  packages: Pkg[];
  bookingCount: number;
  funnel: Record<Stage, number>;
  quotedValue: number;
  completedValue: number;
};
type Partner = { organizationId: string; organizationName: string; experiences: number; published: number; bookings: number; confirmedValue: number; conversionRate: number; averageQuality: number };
type Data = { summary: { requested: number; bookings: number }; partners: Partner[]; experiences: Experience[] };
type Tab = "experiences" | "partners";
type Filter = "all" | "unreviewed" | "verified" | "hidden" | "low" | "booked";
type ExpAction = "review" | "verify" | "unverify" | "hide" | "restore";

const vi = {
  title: "Du lịch",
  purpose: "Duyệt trải nghiệm và gói giá, theo dõi booking và phí nền tảng của đối tác du lịch.",
  fees: "Phí nền tảng",
  tabExperiences: "Trải nghiệm",
  tabPartners: "Đối tác",
  needsReview: "Trải nghiệm chờ duyệt",
  lowQuality: "Chất lượng thấp",
  lowNote: "Dưới 80 điểm",
  requested: "Booking chờ xác nhận",
  feeDue: "Phí chưa thu",
  search: "Tìm trải nghiệm hoặc đối tác",
  searchPartners: "Tìm đối tác",
  filter: "Lọc trải nghiệm",
  all: "Mọi trải nghiệm",
  unreviewed: "Chờ duyệt",
  verified: "Đã xác minh",
  hidden: "Đã ẩn",
  booked: "Có booking trong kỳ",
  experience: "Trải nghiệm",
  partner: "Đối tác",
  status: "Trạng thái",
  quality: "Điểm chất lượng",
  bookings: "Booking",
  value: "Giá trị dự kiến",
  published: "Đang hiển thị",
  unpublished: "Chưa hiển thị",
  empty: "Chưa có trải nghiệm nào.",
  emptyPartners: "Chưa có đối tác du lịch.",
  experiencesCol: "Trải nghiệm",
  conversion: "Tỷ lệ xác nhận",
  avgQuality: "Điểm TB",
  confirmedValue: "Giá trị đã xác nhận",
  fewBookings: "Chưa đủ booking để tính",
  funnel: "Booking trong kỳ",
  s_requested: "Chờ xác nhận",
  s_confirmed: "Đã xác nhận",
  s_completed: "Đã hoàn tất",
  s_cancelled: "Đã hủy",
  s_rejected: "Bị từ chối",
  completedValue: "Giá trị hoàn tất",
  issues: "Cần bổ sung",
  noIssues: "Không có vấn đề.",
  packages: "Gói giá",
  noPackages: "Chưa có gói giá nào.",
  pkg: "Gói",
  price: "Giá",
  perGroup: "{v} / nhóm",
  perPerson: "{a} người lớn · {c} trẻ em",
  review: "Đánh dấu đã kiểm tra",
  verify: "Xác minh",
  verifyHint: "Chỉ xác minh được trải nghiệm từ 80 điểm",
  unverify: "Bỏ xác minh",
  hide: "Ẩn khỏi khách",
  restore: "Hiện lại",
  confirmHide: "Ẩn trải nghiệm này khỏi khách hàng?",
  done: "Đã cập nhật",
  failed: "Không thực hiện được, thử lại sau.",
  issue: {
    missing_name: "Thiếu tên", missing_description: "Thiếu mô tả", missing_cover_image: "Thiếu ảnh đại diện", insufficient_gallery: "Dưới 3 ảnh",
    missing_destination: "Thiếu điểm đến", missing_experience_type: "Thiếu loại trải nghiệm", missing_duration: "Thiếu thời lượng", missing_departure_point: "Thiếu điểm khởi hành",
    missing_start_time: "Thiếu giờ khởi hành", missing_package: "Chưa có gói giá", invalid_package_capacity: "Số khách của gói không hợp lệ", invalid_package_price: "Giá gói không hợp lệ",
  } as Record<string, string>,
  issueOther: "Cần xem lại",
};
type Copy = typeof vi;
const zhCN: Copy = {
  title: "旅游", purpose: "审核体验和套餐，查看旅游合作伙伴的预约与平台费。", fees: "平台费", tabExperiences: "体验", tabPartners: "合作伙伴",
  needsReview: "待审核体验", lowQuality: "质量偏低", lowNote: "低于 80 分", requested: "待确认预约", feeDue: "未收平台费",
  search: "搜索体验或合作伙伴", searchPartners: "搜索合作伙伴", filter: "筛选体验", all: "全部体验", unreviewed: "待审核", verified: "已认证", hidden: "已隐藏", booked: "本期有预约",
  experience: "体验", partner: "合作伙伴", status: "状态", quality: "质量分", bookings: "预约", value: "预计金额", published: "展示中", unpublished: "未展示", empty: "还没有体验。", emptyPartners: "还没有旅游合作伙伴。",
  experiencesCol: "体验", conversion: "确认率", avgQuality: "平均分", confirmedValue: "已确认金额", fewBookings: "预约太少，暂不计算",
  funnel: "本期预约", s_requested: "待确认", s_confirmed: "已确认", s_completed: "已完成", s_cancelled: "已取消", s_rejected: "已拒绝", completedValue: "已完成金额",
  issues: "需补充", noIssues: "没有问题。", packages: "套餐", noPackages: "还没有套餐。", pkg: "套餐", price: "价格", perGroup: "{v} / 团", perPerson: "成人 {a} · 儿童 {c}",
  review: "标记已审核", verify: "认证", verifyHint: "80 分以上才能认证", unverify: "取消认证", hide: "对客户隐藏", restore: "恢复展示", confirmHide: "确定对客户隐藏此体验？", done: "已更新", failed: "操作失败，请稍后重试。",
  issue: { missing_name: "缺少名称", missing_description: "缺少说明", missing_cover_image: "缺少封面图片", insufficient_gallery: "图片少于3张", missing_destination: "缺少目的地", missing_experience_type: "缺少体验类型", missing_duration: "缺少时长", missing_departure_point: "缺少出发地点", missing_start_time: "缺少出发时间", missing_package: "还没有套餐", invalid_package_capacity: "套餐人数无效", invalid_package_price: "套餐价格无效" },
  issueOther: "需复查",
};
const C: Record<ZhaoXiLocale, Copy> = {
  "vi-VN": vi,
  "zh-CN": zhCN,
  "zh-TW": {
    ...zhCN,
    title: "旅遊", purpose: "審核體驗和套餐，查看旅遊合作夥伴的預約與平台費。", fees: "平台費", tabPartners: "合作夥伴", needsReview: "待審核體驗", lowQuality: "品質偏低", requested: "待確認預約", feeDue: "未收平台費",
    search: "搜尋體驗或合作夥伴", searchPartners: "搜尋合作夥伴", filter: "篩選體驗", all: "全部體驗", verified: "已認證", hidden: "已隱藏", booked: "本期有預約",
    partner: "合作夥伴", status: "狀態", quality: "品質分", value: "預估金額", empty: "還沒有體驗。", emptyPartners: "還沒有旅遊合作夥伴。", conversion: "確認率", confirmedValue: "已確認金額", fewBookings: "預約太少，暫不計算",
    funnel: "本期預約", s_confirmed: "已確認", completedValue: "已完成金額", issues: "需補充", noIssues: "沒有問題。", noPackages: "還沒有套餐。", price: "價格", perGroup: "{v} / 團",
    review: "標記已審核", verify: "認證", verifyHint: "80 分以上才能認證", unverify: "取消認證", hide: "對客戶隱藏", restore: "恢復展示", confirmHide: "確定對客戶隱藏此體驗？", failed: "操作失敗，請稍後重試。",
    issue: { missing_name: "缺少名稱", missing_description: "缺少說明", missing_cover_image: "缺少封面圖片", insufficient_gallery: "圖片少於3張", missing_destination: "缺少目的地", missing_experience_type: "缺少體驗類型", missing_duration: "缺少時長", missing_departure_point: "缺少出發地點", missing_start_time: "缺少出發時間", missing_package: "還沒有套餐", invalid_package_capacity: "套餐人數無效", invalid_package_price: "套餐價格無效" },
    issueOther: "需複查",
  },
  "en-US": {
    title: "Travel", purpose: "Review experiences and packages, and follow travel partners' bookings and platform fees.", fees: "Platform fee", tabExperiences: "Experiences", tabPartners: "Partners",
    needsReview: "Awaiting review", lowQuality: "Low quality", lowNote: "Below 80 points", requested: "Bookings to confirm", feeDue: "Fees not collected",
    search: "Search experience or partner", searchPartners: "Search partner", filter: "Filter experiences", all: "All experiences", unreviewed: "Awaiting review", verified: "Verified", hidden: "Hidden", booked: "Booked this period",
    experience: "Experience", partner: "Partner", status: "Status", quality: "Quality", bookings: "Bookings", value: "Expected value", published: "Live", unpublished: "Not live", empty: "No experiences yet.", emptyPartners: "No travel partners yet.",
    experiencesCol: "Experiences", conversion: "Confirm rate", avgQuality: "Avg score", confirmedValue: "Confirmed value", fewBookings: "Too few bookings to rate",
    funnel: "Bookings this period", s_requested: "To confirm", s_confirmed: "Confirmed", s_completed: "Completed", s_cancelled: "Cancelled", s_rejected: "Rejected", completedValue: "Completed value",
    issues: "Missing", noIssues: "No issues.", packages: "Packages", noPackages: "No packages yet.", pkg: "Package", price: "Price", perGroup: "{v} / group", perPerson: "{a} adult · {c} child",
    review: "Mark reviewed", verify: "Verify", verifyHint: "Only experiences with 80+ points can be verified", unverify: "Remove verification", hide: "Hide from customers", restore: "Show again", confirmHide: "Hide this experience from customers?", done: "Updated", failed: "That did not work, try again later.",
    issue: { missing_name: "No name", missing_description: "No description", missing_cover_image: "No cover photo", insufficient_gallery: "Fewer than 3 photos", missing_destination: "No destination", missing_experience_type: "No experience type", missing_duration: "No duration", missing_departure_point: "No departure point", missing_start_time: "No start time", missing_package: "No package", invalid_package_capacity: "Package guest limits are wrong", invalid_package_price: "Package price is wrong" },
    issueOther: "Needs a look",
  },
};

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));
const scoreTone = (n: number): BadgeTone => (n >= 80 ? "green" : n >= 60 ? "amber" : "red");
/** A confirm rate on fewer bookings than this says nothing; show a dash instead. */
const MIN_BOOKINGS = 5;

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: "no-store" });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.ok) throw new Error(j?.error?.code || `HTTP_${r.status}`);
  return j.data as T;
}

export default function TravelOversightPanel() {
  const { locale } = useZhaoXiLocale();
  const t = C[locale] ?? vi;
  const [days, setDays] = useState<Period>(30);
  const [tab, setTab] = useState<Tab>("experiences");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [feesOpen, setFeesOpen] = useState(false);
  const fees = useTravelFees();

  const data = useClientSWR<Data>(`admin-travel:${days}:${locale}`, useCallback(() => getJson<Data>(`/api/admin-travel?days=${days}&locale=${encodeURIComponent(locale)}`), [days, locale]), { ttlMs: 30000, keepPreviousData: true });
  const exps = useMemo(() => data.data?.experiences ?? [], [data.data]);
  const counts = useMemo(() => ({ unreviewed: exps.filter((x) => x.moderationStatus === "unreviewed").length, low: exps.filter((x) => x.qualityScore < 80).length }), [exps]);
  const feeDue = (fees.rows ?? []).reduce((sum, x) => sum + (x.ledger.summary.platformFeeDue || 0), 0);
  const switchTab = (next: Tab) => { setTab(next); setQuery(""); };
  const show = (f: Filter) => { switchTab("experiences"); setFilter((cur) => (tab === "experiences" && cur === f ? "all" : f)); };

  const rows = useMemo(
    () => exps.filter((x) => {
      if (filter === "unreviewed" && x.moderationStatus !== "unreviewed") return false;
      if (filter === "verified" && !x.adminVerified) return false;
      if (filter === "hidden" && !x.adminHidden) return false;
      if (filter === "low" && x.qualityScore >= 80) return false;
      if (filter === "booked" && x.bookingCount === 0) return false;
      return matchesQuery(query, x.name, x.code, x.organizationName);
    }),
    [exps, filter, query],
  );
  const partnerRows = useMemo(() => (data.data?.partners ?? []).filter((p) => matchesQuery(query, p.organizationName)), [data.data, query]);

  const status = (x: Experience) => (
    <span style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }}>
      {x.adminHidden ? <Badge tone="red">{t.hidden}</Badge> : x.isEnabled ? <Badge tone="green">{t.published}</Badge> : <Badge tone="grey">{t.unpublished}</Badge>}
      {x.moderationStatus === "unreviewed" && <Badge tone="amber">{t.unreviewed}</Badge>}
      {x.adminVerified && <Badge tone="blue">{t.verified}</Badge>}
    </span>
  );
  const columns: Column<Experience>[] = [
    { key: "name", header: t.experience, label: t.experience, primary: true, sortValue: (x) => x.name || "", render: (x) => <CellTitle title={x.name || t.experience} sub={x.organizationName || undefined} /> },
    { key: "status", header: t.status, label: t.status, render: status },
    { key: "score", header: t.quality, label: t.quality, align: "end", sortValue: (x) => x.qualityScore, render: (x) => <Badge tone={scoreTone(x.qualityScore)}>{x.qualityScore}</Badge> },
    { key: "bookings", header: t.bookings, label: t.bookings, align: "end", sortValue: (x) => x.bookingCount, render: (x) => formatNumber(x.bookingCount, locale) },
    { key: "value", header: t.value, label: t.value, align: "end", hideOnPhone: true, sortValue: (x) => x.quotedValue, render: (x) => (x.quotedValue ? formatMoney(x.quotedValue, locale) : <span className="zx-muted">—</span>) },
  ];
  const partnerColumns: Column<Partner>[] = [
    { key: "name", header: t.partner, label: t.partner, primary: true, sortValue: (p) => p.organizationName, render: (p) => <b>{p.organizationName || "—"}</b> },
    { key: "exp", header: t.experiencesCol, label: t.experiencesCol, align: "end", sortValue: (p) => p.experiences, render: (p) => `${p.published}/${p.experiences}` },
    { key: "bookings", header: t.bookings, label: t.bookings, align: "end", sortValue: (p) => p.bookings, render: (p) => formatNumber(p.bookings, locale) },
    { key: "conv", header: t.conversion, label: t.conversion, align: "end", hideOnPhone: true, sortValue: (p) => (p.bookings < MIN_BOOKINGS ? null : p.conversionRate), render: (p) => (p.bookings < MIN_BOOKINGS ? <span className="zx-muted" title={t.fewBookings}>—</span> : `${p.conversionRate}%`) },
    { key: "quality", header: t.avgQuality, label: t.avgQuality, align: "end", sortValue: (p) => p.averageQuality, render: (p) => <Badge tone={scoreTone(p.averageQuality)}>{p.averageQuality}</Badge> },
    { key: "value", header: t.confirmedValue, label: t.confirmedValue, align: "end", sortValue: (p) => p.confirmedValue, render: (p) => (p.confirmedValue ? formatMoney(p.confirmedValue, locale) : <span className="zx-muted">—</span>) },
  ];

  const tabs = <Segmented variant="underline" label={t.title} value={tab} onChange={switchTab} options={[{ value: "experiences", label: t.tabExperiences, count: counts.unreviewed || undefined }, { value: "partners", label: t.tabPartners }]} />;
  const current = exps.find((x) => x.id === selected) ?? null;

  return (
    <Page>
      <PageHeader
        icon={{ service: "travel" }}
        title={t.title}
        purpose={t.purpose}
        aside={<><PeriodSwitch value={days} onChange={setDays} /><RefreshButton onClick={() => { void data.revalidate(); void fees.reload(); }} busy={data.loading} /><Button onClick={() => setFeesOpen(true)}>{t.fees}</Button></>}
      />
      <KpiRow
        items={[
          { icon: "hourglass", label: t.needsReview, value: counts.unreviewed, alert: counts.unreviewed > 0, onClick: () => show("unreviewed"), active: tab === "experiences" && filter === "unreviewed" },
          { icon: "attention", label: t.lowQuality, value: counts.low, note: t.lowNote, onClick: () => show("low"), active: tab === "experiences" && filter === "low" },
          { icon: "calendar", label: t.requested, value: data.data?.summary.requested ?? 0, onClick: () => show("booked"), active: tab === "experiences" && filter === "booked" },
          { icon: "wallet", label: t.feeDue, value: formatMoney(feeDue, locale), onClick: () => setFeesOpen(true) },
        ]}
      />
      {tab === "experiences" ? (
        <>
          <FilterBar tabs={tabs} query={query} onQuery={setQuery} placeholder={t.search} count={rows.length} total={exps.length} onClear={query || filter !== "all" ? () => { setQuery(""); setFilter("all"); } : undefined}>
            <FilterSelect label={t.filter} value={filter} onChange={setFilter} options={[{ value: "all", label: t.all }, { value: "unreviewed", label: t.unreviewed }, { value: "verified", label: t.verified }, { value: "hidden", label: t.hidden }, { value: "low", label: t.lowQuality }, { value: "booked", label: t.booked }]} />
          </FilterBar>
          <DataTable rows={rows} columns={columns} rowKey={(x) => x.id} onRowClick={(x) => setSelected(x.id)} selectedKey={selected} initialSort={{ key: "bookings", dir: "desc" }} loading={data.loading} error={Boolean(data.error)} onRetry={() => void data.revalidate()} emptyMessage={t.empty} emptyIcon="compass" filtered={Boolean(query) || filter !== "all"} />
        </>
      ) : (
        <>
          <FilterBar tabs={tabs} query={query} onQuery={setQuery} placeholder={t.searchPartners} count={partnerRows.length} onClear={query ? () => setQuery("") : undefined} />
          <DataTable rows={partnerRows} columns={partnerColumns} rowKey={(p) => p.organizationId} initialSort={{ key: "bookings", dir: "desc" }} loading={data.loading} error={Boolean(data.error)} onRetry={() => void data.revalidate()} emptyMessage={t.emptyPartners} emptyIcon="store" filtered={Boolean(query)} />
        </>
      )}
      <ExperienceDrawer experience={current} t={t} locale={locale} statusBadges={current ? status(current) : null} onClose={() => setSelected(null)} onChanged={() => void data.revalidate()} />
      <TravelPlatformFeePanel open={feesOpen} onClose={() => setFeesOpen(false)} rows={fees.rows} reload={fees.reload} />
    </Page>
  );
}

function ExperienceDrawer({ experience: x, t, locale, statusBadges, onClose, onChanged }: { experience: Experience | null; t: Copy; locale: ZhaoXiLocale; statusBadges: React.ReactNode; onClose: () => void; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<boolean | null>(null);

  async function send(url: string, action: string) {
    if (action === "hide" && !url.includes("/packages/") && !window.confirm(t.confirmHide)) return;
    setBusy(true);
    setResult(null);
    try {
      const r = await fetch(url, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || j?.ok === false) throw new Error();
      setResult(true);
      onChanged();
    } catch {
      setResult(false);
    } finally {
      setBusy(false);
    }
  }
  const act = (action: ExpAction) => x && void send(`/api/admin-travel/experiences/${x.id}`, action);
  const pkgAct = (p: Pkg, action: "verify" | "hide" | "restore") => x && void send(`/api/admin-travel/experiences/${x.id}/packages/${p.id}`, action);
  const price = (p: Pkg) => (p.pricingMode === "group" ? fill(t.perGroup, { v: formatMoney(p.groupPrice, locale) }) : fill(t.perPerson, { a: formatMoney(p.adultPrice, locale), c: formatMoney(p.childPrice, locale) }));

  return (
    <Drawer
      open={Boolean(x)}
      wide
      onClose={() => { setResult(null); onClose(); }}
      title={x?.name || t.experience}
      badge={statusBadges}
      subtitle={x?.organizationName || undefined}
      footer={x && (
        <>
          {result !== null && <InlineStatus tone={result ? "ok" : "error"}>{result ? t.done : t.failed}</InlineStatus>}
          <span className="zx-grow" />
          {x.adminHidden ? <Button tone="secondary" disabled={busy} onClick={() => act("restore")}>{t.restore}</Button> : <Button tone="danger" disabled={busy} onClick={() => act("hide")}>{t.hide}</Button>}
          {x.adminVerified ? <Button tone="secondary" disabled={busy} onClick={() => act("unverify")}>{t.unverify}</Button> : !x.adminHidden && <Button tone="secondary" disabled={busy || x.qualityScore < 80} title={x.qualityScore < 80 ? t.verifyHint : undefined} onClick={() => act("verify")}>{t.verify}</Button>}
          <Button tone="primary" disabled={busy} onClick={() => act("review")}>{t.review}</Button>
        </>
      )}
    >
      {x && (
        <>
          <DrawerSection title={t.funnel} aside={<b>{formatNumber(x.bookingCount, locale)}</b>}>
            <DetailList
              items={[
                ...(["requested", "confirmed", "completed", "cancelled", "rejected"] as const).filter((s) => x.funnel[s] > 0 || s === "requested" || s === "confirmed").map((s): [string, string] => [t[`s_${s}`], formatNumber(x.funnel[s] ?? 0, locale)]),
                [t.value, formatMoney(x.quotedValue, locale)],
                x.completedValue ? [t.completedValue, formatMoney(x.completedValue, locale)] : null,
              ]}
            />
          </DrawerSection>
          <DrawerSection title={t.quality} aside={<Badge tone={scoreTone(x.qualityScore)}>{x.qualityScore}/100</Badge>}>
            {x.qualityIssues.length ? (
              <div className="zx-admin-tags">{x.qualityIssues.map((i) => <Badge key={i} tone="amber">{t.issue[i] ?? t.issueOther}</Badge>)}</div>
            ) : <p style={{ margin: 0 }}>{t.noIssues}</p>}
          </DrawerSection>
          <DrawerSection title={t.packages} aside={<span className="zx-muted">{x.packages.length}</span>}>
            {x.packages.length === 0 ? (
              <p className="zx-muted" style={{ margin: 0 }}>{t.noPackages}</p>
            ) : (
              <ul className="zx-rows">
                {x.packages.map((p) => (
                  <li key={p.id}>
                    <span>
                      <b>{p.name || t.pkg}</b> {p.adminVerified && <Badge tone="blue">{t.verified}</Badge>} {p.adminHidden && <Badge tone="red">{t.hidden}</Badge>}
                      <br /><span className="zx-muted">{price(p)}</span>
                    </span>
                    <span style={{ display: "inline-flex", gap: 6 }}>
                      {!p.adminVerified && !p.adminHidden && <Button size="sm" disabled={busy} onClick={() => pkgAct(p, "verify")}>{t.verify}</Button>}
                      {p.adminHidden ? <Button size="sm" disabled={busy} onClick={() => pkgAct(p, "restore")}>{t.restore}</Button> : <Button size="sm" tone="danger" disabled={busy} onClick={() => pkgAct(p, "hide")}>{t.hide}</Button>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </DrawerSection>
        </>
      )}
    </Drawer>
  );
}
