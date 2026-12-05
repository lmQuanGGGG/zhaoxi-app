"use client";
import { useCallback, useMemo, useState } from "react";
import { useZhaoXiLocale, type ZhaoXiLocale } from "@zhaoxi/i18n";
import { useClientSWR } from "./_lib/client-cache";
import { formatMoney, formatNumber } from "./_lib/admin-copy";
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
 * The "Nhà ở" screen: listing moderation (formerly its own block, HousingModerationPanel), partner
 * performance and upcoming viewings, as three tabs over one header and one KPI row.
 */

type Listing = {
  id: string;
  code: string;
  name?: string | null;
  organizationName?: string | null;
  organizationCode?: string | null;
  priceFrom?: string | null;
  isEnabled: boolean;
  metadata?: Record<string, unknown>;
  moderation: { status: string; verified: boolean; hidden: boolean; reviewNote: string; qualityScore: number; qualityIssues: string[]; staleDays: number };
};
type Listings = { listings: Listing[]; summary: { total: number; needsReview: number; verified: number; hidden: number; qualityBelow80: number; stale: number } };
type Org = {
  organization: { id: string; name: string; code: string };
  listings: { total: number; available: number };
  leads: { total: number; viewingConversionRate: number; winRate: number; funnel: Record<"new" | "contacted" | "viewing" | "negotiating" | "won" | "lost", number> };
  response: { averageMinutes: number | null };
};
type Viewing = { requestId: string; requestCode: string; organizationId: string; customerName: string; scheduledAt: string };
type Overview = { summary: { leads: number; upcomingViewings: number; averageResponseMinutes: number | null }; organizations: Org[]; upcomingViewings: Viewing[] };
type Tab = "listings" | "partners" | "viewings";
type ListingFilter = "all" | "unreviewed" | "verified" | "hidden" | "low" | "stale";

const vi = {
  title: "Nhà ở",
  purpose: "Duyệt tin cho thuê, theo dõi khách quan tâm, lịch xem nhà và tốc độ phản hồi của đối tác.",
  tabListings: "Tin đăng",
  tabPartners: "Đối tác",
  tabViewings: "Lịch xem nhà",
  needsReview: "Tin chờ duyệt",
  lowQuality: "Chất lượng thấp",
  lowNote: "Dưới 80 điểm",
  stale: "Lâu chưa cập nhật",
  staleNote: "Hơn 30 ngày",
  upcoming: "Lịch xem sắp tới",
  searchListings: "Tìm tin đăng hoặc đối tác",
  searchPartners: "Tìm đối tác",
  searchViewings: "Tìm khách hoặc đối tác",
  filter: "Lọc tin",
  all: "Mọi tin",
  unreviewed: "Chờ duyệt",
  verified: "Đã xác minh",
  hidden: "Đã ẩn",
  listing: "Tin đăng",
  partner: "Đối tác",
  status: "Trạng thái",
  quality: "Điểm chất lượng",
  updated: "Cập nhật",
  daysAgo: "{n} ngày trước",
  today: "Gần đây",
  published: "Đang hiển thị",
  unpublished: "Chưa hiển thị",
  price: "Giá từ",
  noListings: "Chưa có tin đăng nào.",
  available: "Còn trống",
  leads: "Khách quan tâm",
  viewRate: "Tỷ lệ xem nhà",
  winRate: "Tỷ lệ chốt",
  response: "Phản hồi TB",
  minutes: "{n} phút",
  fewLeads: "Chưa đủ khách để tính",
  noPartners: "Chưa có đối tác nhà ở.",
  customer: "Khách",
  when: "Thời gian",
  noViewings: "Không có lịch xem nào sắp tới.",
  issues: "Cần bổ sung",
  noIssues: "Không có vấn đề.",
  note: "Ghi chú kiểm duyệt",
  review: "Đánh dấu đã kiểm tra",
  verify: "Xác minh",
  verifyHint: "Chỉ xác minh được tin từ 80 điểm",
  unverify: "Bỏ xác minh",
  hide: "Ẩn khỏi khách",
  restore: "Hiện lại",
  confirmHide: "Ẩn tin đăng này khỏi khách hàng?",
  done: "Đã cập nhật",
  failed: "Không thực hiện được, thử lại sau.",
  funnel: "Khách quan tâm trong kỳ",
  f_new: "Yêu cầu mới",
  f_contacted: "Đã liên hệ",
  f_viewing: "Đi xem nhà",
  f_negotiating: "Đang thương lượng",
  f_won: "Đã chốt",
  f_lost: "Không thành",
  issue: {
    missing_name: "Thiếu tên", missing_description: "Thiếu mô tả", missing_cover_image: "Thiếu ảnh đại diện", insufficient_gallery: "Dưới 3 ảnh",
    missing_property_type: "Thiếu loại nhà", missing_district: "Thiếu khu vực", missing_address: "Thiếu địa chỉ", missing_price: "Thiếu giá", missing_area: "Thiếu diện tích",
    stale_over_30_days: "Hơn 30 ngày chưa cập nhật", stale_over_60_days: "Hơn 60 ngày chưa cập nhật",
  } as Record<string, string>,
  issueOther: "Cần xem lại",
};
type Copy = typeof vi;
const zhCN: Copy = {
  title: "住房", purpose: "审核房源，查看客户意向、看房预约和合作伙伴的响应速度。",
  tabListings: "房源", tabPartners: "合作伙伴", tabViewings: "看房预约",
  needsReview: "待审核房源", lowQuality: "质量偏低", lowNote: "低于 80 分", stale: "长期未更新", staleNote: "超过 30 天", upcoming: "即将看房",
  searchListings: "搜索房源或合作伙伴", searchPartners: "搜索合作伙伴", searchViewings: "搜索客户或合作伙伴",
  filter: "筛选房源", all: "全部房源", unreviewed: "待审核", verified: "已认证", hidden: "已隐藏",
  listing: "房源", partner: "合作伙伴", status: "状态", quality: "质量分", updated: "更新", daysAgo: "{n} 天前", today: "最近", published: "展示中", unpublished: "未展示", price: "起价", noListings: "还没有房源。",
  available: "空置", leads: "意向客户", viewRate: "看房率", winRate: "成交率", response: "平均响应", minutes: "{n} 分钟", fewLeads: "客户太少，暂不计算", noPartners: "还没有住房合作伙伴。",
  customer: "客户", when: "时间", noViewings: "暂无即将进行的看房。",
  issues: "需补充", noIssues: "没有问题。", note: "审核备注", review: "标记已审核", verify: "认证", verifyHint: "80 分以上才能认证", unverify: "取消认证", hide: "对客户隐藏", restore: "恢复展示", confirmHide: "确定对客户隐藏此房源？",
  done: "已更新", failed: "操作失败，请稍后重试。",
  funnel: "本期意向客户", f_new: "新需求", f_contacted: "已联系", f_viewing: "看房", f_negotiating: "洽谈中", f_won: "已成交", f_lost: "未成交",
  issue: { missing_name: "缺少名称", missing_description: "缺少说明", missing_cover_image: "缺少封面图片", insufficient_gallery: "图片少于3张", missing_property_type: "缺少房屋类型", missing_district: "缺少区域", missing_address: "缺少详细地址", missing_price: "缺少价格", missing_area: "缺少面积", stale_over_30_days: "超过30天未更新", stale_over_60_days: "超过60天未更新" },
  issueOther: "需复查",
};
const C: Record<ZhaoXiLocale, Copy> = {
  "vi-VN": vi,
  "zh-CN": zhCN,
  "zh-TW": {
    ...zhCN,
    title: "住房", purpose: "審核房源，查看客戶意向、看房預約和合作夥伴的回應速度。",
    tabListings: "房源", tabPartners: "合作夥伴", tabViewings: "看房預約",
    needsReview: "待審核房源", lowQuality: "品質偏低", lowNote: "低於 80 分", stale: "長期未更新", staleNote: "超過 30 天", upcoming: "即將看房",
    searchListings: "搜尋房源或合作夥伴", searchPartners: "搜尋合作夥伴", searchViewings: "搜尋客戶或合作夥伴",
    filter: "篩選房源", all: "全部房源", unreviewed: "待審核", verified: "已認證", hidden: "已隱藏",
    listing: "房源", partner: "合作夥伴", status: "狀態", quality: "品質分", updated: "更新", daysAgo: "{n} 天前", today: "最近", published: "展示中", unpublished: "未展示", price: "起價", noListings: "還沒有房源。",
    available: "空置", leads: "意向客戶", viewRate: "看房率", winRate: "成交率", response: "平均回應", minutes: "{n} 分鐘", fewLeads: "客戶太少，暫不計算", noPartners: "還沒有住房合作夥伴。",
    customer: "客戶", when: "時間", noViewings: "暫無即將進行的看房。",
    issues: "需補充", noIssues: "沒有問題。", note: "審核備註", review: "標記已審核", verify: "認證", verifyHint: "80 分以上才能認證", unverify: "取消認證", hide: "對客戶隱藏", restore: "恢復展示", confirmHide: "確定對客戶隱藏此房源？",
    done: "已更新", failed: "操作失敗，請稍後重試。",
    funnel: "本期意向客戶", f_new: "新需求", f_contacted: "已聯繫", f_viewing: "看房", f_negotiating: "洽談中", f_won: "已成交", f_lost: "未成交",
    issue: { missing_name: "缺少名稱", missing_description: "缺少說明", missing_cover_image: "缺少封面圖片", insufficient_gallery: "圖片少於3張", missing_property_type: "缺少房屋類型", missing_district: "缺少區域", missing_address: "缺少詳細地址", missing_price: "缺少價格", missing_area: "缺少面積", stale_over_30_days: "超過30天未更新", stale_over_60_days: "超過60天未更新" },
    issueOther: "需複查",
  },
  "en-US": {
    title: "Housing", purpose: "Review rental listings and follow interested customers, viewings and how fast partners reply.",
    tabListings: "Listings", tabPartners: "Partners", tabViewings: "Viewings",
    needsReview: "Awaiting review", lowQuality: "Low quality", lowNote: "Below 80 points", stale: "Not updated", staleNote: "Over 30 days", upcoming: "Upcoming viewings",
    searchListings: "Search listing or partner", searchPartners: "Search partner", searchViewings: "Search customer or partner",
    filter: "Filter listings", all: "All listings", unreviewed: "Awaiting review", verified: "Verified", hidden: "Hidden",
    listing: "Listing", partner: "Partner", status: "Status", quality: "Quality", updated: "Updated", daysAgo: "{n} days ago", today: "Recently", published: "Live", unpublished: "Not live", price: "From", noListings: "No listings yet.",
    available: "Available", leads: "Interested", viewRate: "Viewing rate", winRate: "Win rate", response: "Avg reply", minutes: "{n} min", fewLeads: "Too few leads to rate", noPartners: "No housing partners yet.",
    customer: "Customer", when: "When", noViewings: "No upcoming viewings.",
    issues: "Missing", noIssues: "No issues.", note: "Moderation note", review: "Mark reviewed", verify: "Verify", verifyHint: "Only listings with 80+ points can be verified", unverify: "Remove verification", hide: "Hide from customers", restore: "Show again", confirmHide: "Hide this listing from customers?",
    done: "Updated", failed: "That did not work, try again later.",
    funnel: "Interested customers this period", f_new: "New", f_contacted: "Contacted", f_viewing: "Viewing", f_negotiating: "Negotiating", f_won: "Won", f_lost: "Lost",
    issue: { missing_name: "No name", missing_description: "No description", missing_cover_image: "No cover photo", insufficient_gallery: "Fewer than 3 photos", missing_property_type: "No property type", missing_district: "No district", missing_address: "No address", missing_price: "No price", missing_area: "No area", stale_over_30_days: "Not updated for 30+ days", stale_over_60_days: "Not updated for 60+ days" },
    issueOther: "Needs a look",
  },
};

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));
const scoreTone = (n: number): BadgeTone => (n >= 80 ? "green" : n >= 60 ? "amber" : "red");
/** Rates on fewer than this many leads say nothing; show a dash instead of "100%". */
const MIN_LEADS = 5;

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: "no-store" });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.ok) throw new Error(j?.error?.code || `HTTP_${r.status}`);
  return j.data as T;
}

export default function HousingOversightPanel() {
  const { locale } = useZhaoXiLocale();
  const t = C[locale] ?? vi;
  const [days, setDays] = useState<Period>(30);
  const [tab, setTab] = useState<Tab>("listings");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ListingFilter>("all");
  const [listingId, setListingId] = useState<string | null>(null);
  const [orgId, setOrgId] = useState<string | null>(null);

  const overview = useClientSWR<Overview>(`admin-housing:${days}`, useCallback(() => getJson<Overview>(`/api/admin-housing?days=${days}`), [days]), { ttlMs: 30000, keepPreviousData: true });
  const listings = useClientSWR<Listings>(`admin-housing-listings:${locale}`, useCallback(() => getJson<Listings>(`/api/admin-housing-listings?locale=${encodeURIComponent(locale)}`), [locale]), { ttlMs: 20000 });
  const orgName = useCallback((id: string) => overview.data?.organizations.find((o) => o.organization.id === id)?.organization.name ?? "—", [overview.data]);
  const switchTab = (next: Tab) => { setTab(next); setQuery(""); };
  const showListings = (f: ListingFilter) => { switchTab("listings"); setFilter((cur) => (tab === "listings" && cur === f ? "all" : f)); };

  const listingRows = useMemo(
    () => (listings.data?.listings ?? []).filter((x) => {
      const m = x.moderation;
      if (filter === "unreviewed" && m.status !== "unreviewed") return false;
      if (filter === "verified" && !m.verified) return false;
      if (filter === "hidden" && !m.hidden) return false;
      if (filter === "low" && m.qualityScore >= 80) return false;
      if (filter === "stale" && m.staleDays <= 30) return false;
      return matchesQuery(query, x.name, x.code, x.organizationName);
    }),
    [listings.data, filter, query],
  );
  const orgRows = useMemo(() => (overview.data?.organizations ?? []).filter((o) => matchesQuery(query, o.organization.name)), [overview.data, query]);
  const viewingRows = useMemo(() => (overview.data?.upcomingViewings ?? []).filter((v) => matchesQuery(query, v.customerName, v.requestCode, orgName(v.organizationId))), [overview.data, query, orgName]);

  const rate = (o: Org, v: number) => (o.leads.total < MIN_LEADS ? <span className="zx-muted" title={t.fewLeads}>—</span> : `${v}%`);
  const listingStatus = (x: Listing) => (
    <span style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }}>
      {x.moderation.hidden ? <Badge tone="red">{t.hidden}</Badge> : x.isEnabled ? <Badge tone="green">{t.published}</Badge> : <Badge tone="grey">{t.unpublished}</Badge>}
      {x.moderation.status === "unreviewed" && <Badge tone="amber">{t.unreviewed}</Badge>}
      {x.moderation.verified && <Badge tone="blue">{t.verified}</Badge>}
    </span>
  );

  const listingColumns: Column<Listing>[] = [
    { key: "name", header: t.listing, label: t.listing, primary: true, sortValue: (x) => x.name || "", render: (x) => <CellTitle title={x.name || t.listing} sub={x.organizationName || undefined} /> },
    { key: "status", header: t.status, label: t.status, render: listingStatus },
    { key: "score", header: t.quality, label: t.quality, align: "end", sortValue: (x) => x.moderation.qualityScore, render: (x) => <Badge tone={scoreTone(x.moderation.qualityScore)}>{x.moderation.qualityScore}</Badge> },
    { key: "updated", header: t.updated, label: t.updated, align: "end", sortValue: (x) => -x.moderation.staleDays, render: (x) => <span className="zx-muted zx-num" style={{ color: x.moderation.staleDays > 30 ? "var(--zx-warning)" : undefined }}>{x.moderation.staleDays > 1 ? fill(t.daysAgo, { n: x.moderation.staleDays }) : t.today}</span> },
  ];
  const orgColumns: Column<Org>[] = [
    { key: "name", header: t.partner, label: t.partner, primary: true, sortValue: (o) => o.organization.name, render: (o) => <b>{o.organization.name}</b> },
    { key: "available", header: t.available, label: t.available, align: "end", sortValue: (o) => o.listings.available, render: (o) => `${o.listings.available}/${o.listings.total}` },
    { key: "leads", header: t.leads, label: t.leads, align: "end", sortValue: (o) => o.leads.total, render: (o) => formatNumber(o.leads.total, locale) },
    { key: "view", header: t.viewRate, label: t.viewRate, align: "end", hideOnPhone: true, sortValue: (o) => (o.leads.total < MIN_LEADS ? null : o.leads.viewingConversionRate), render: (o) => rate(o, o.leads.viewingConversionRate) },
    { key: "win", header: t.winRate, label: t.winRate, align: "end", sortValue: (o) => (o.leads.total < MIN_LEADS ? null : o.leads.winRate), render: (o) => rate(o, o.leads.winRate) },
    { key: "response", header: t.response, label: t.response, align: "end", sortValue: (o) => o.response.averageMinutes, render: (o) => (o.response.averageMinutes == null ? <span className="zx-muted">—</span> : fill(t.minutes, { n: o.response.averageMinutes })) },
  ];
  const viewingColumns: Column<Viewing>[] = [
    { key: "when", header: t.when, label: t.when, primary: true, sortValue: (v) => v.scheduledAt, render: (v) => <b className="zx-num">{new Date(v.scheduledAt).toLocaleString(locale, { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</b> },
    { key: "customer", header: t.customer, label: t.customer, sortValue: (v) => v.customerName, render: (v) => v.customerName },
    { key: "partner", header: t.partner, label: t.partner, sortValue: (v) => orgName(v.organizationId), render: (v) => orgName(v.organizationId) },
  ];

  const ls = listings.data?.summary;
  const tabs = <Segmented variant="underline" label={t.title} value={tab} onChange={switchTab} options={[{ value: "listings", label: t.tabListings, count: ls?.needsReview }, { value: "partners", label: t.tabPartners }, { value: "viewings", label: t.tabViewings, count: overview.data?.summary.upcomingViewings }]} />;
  const selectedListing = listings.data?.listings.find((x) => x.id === listingId) ?? null;
  const selectedOrg = overview.data?.organizations.find((o) => o.organization.id === orgId) ?? null;

  return (
    <Page>
      <PageHeader icon={{ service: "housing" }} title={t.title} purpose={t.purpose} aside={<><PeriodSwitch value={days} onChange={setDays} /><RefreshButton onClick={() => { void overview.revalidate(); void listings.revalidate(); }} busy={overview.loading || listings.loading} /></>} />
      <KpiRow
        items={[
          { icon: "hourglass", label: t.needsReview, value: ls?.needsReview ?? 0, alert: (ls?.needsReview ?? 0) > 0, onClick: () => showListings("unreviewed"), active: tab === "listings" && filter === "unreviewed" },
          { icon: "attention", label: t.lowQuality, value: ls?.qualityBelow80 ?? 0, note: t.lowNote, onClick: () => showListings("low"), active: tab === "listings" && filter === "low" },
          { icon: "calendar", label: t.stale, value: ls?.stale ?? 0, note: t.staleNote, onClick: () => showListings("stale"), active: tab === "listings" && filter === "stale" },
          { icon: "people", label: t.upcoming, value: overview.data?.summary.upcomingViewings ?? 0, onClick: () => switchTab("viewings"), active: tab === "viewings" },
        ]}
      />
      {tab === "listings" && (
        <>
          <FilterBar tabs={tabs} query={query} onQuery={setQuery} placeholder={t.searchListings} count={listingRows.length} total={listings.data?.listings.length} onClear={query || filter !== "all" ? () => { setQuery(""); setFilter("all"); } : undefined}>
            <FilterSelect label={t.filter} value={filter} onChange={setFilter} options={[{ value: "all", label: t.all }, { value: "unreviewed", label: t.unreviewed }, { value: "verified", label: t.verified }, { value: "hidden", label: t.hidden }, { value: "low", label: t.lowQuality }, { value: "stale", label: t.stale }]} />
          </FilterBar>
          <DataTable rows={listingRows} columns={listingColumns} rowKey={(x) => x.id} onRowClick={(x) => setListingId(x.id)} selectedKey={listingId} initialSort={{ key: "score", dir: "asc" }} loading={listings.loading} error={Boolean(listings.error)} onRetry={() => void listings.revalidate()} emptyMessage={t.noListings} emptyIcon="bed" filtered={Boolean(query) || filter !== "all"} />
        </>
      )}
      {tab === "partners" && (
        <>
          <FilterBar tabs={tabs} query={query} onQuery={setQuery} placeholder={t.searchPartners} count={orgRows.length} onClear={query ? () => setQuery("") : undefined} />
          <DataTable rows={orgRows} columns={orgColumns} rowKey={(o) => o.organization.id} onRowClick={(o) => setOrgId(o.organization.id)} selectedKey={orgId} initialSort={{ key: "leads", dir: "desc" }} loading={overview.loading} error={Boolean(overview.error)} onRetry={() => void overview.revalidate()} emptyMessage={t.noPartners} emptyIcon="store" filtered={Boolean(query)} />
        </>
      )}
      {tab === "viewings" && (
        <>
          <FilterBar tabs={tabs} query={query} onQuery={setQuery} placeholder={t.searchViewings} count={viewingRows.length} onClear={query ? () => setQuery("") : undefined} />
          <DataTable rows={viewingRows} columns={viewingColumns} rowKey={(v) => v.requestId} initialSort={{ key: "when", dir: "asc" }} loading={overview.loading} error={Boolean(overview.error)} onRetry={() => void overview.revalidate()} emptyMessage={t.noViewings} emptyIcon="calendar" filtered={Boolean(query)} />
        </>
      )}
      <ListingDrawer listing={selectedListing} t={t} locale={locale} statusBadges={selectedListing ? listingStatus(selectedListing) : null} onClose={() => setListingId(null)} onChanged={() => void listings.revalidate()} />
      <Drawer open={Boolean(selectedOrg)} onClose={() => setOrgId(null)} title={selectedOrg?.organization.name ?? ""} subtitle={fill(t.minutes, { n: selectedOrg?.response.averageMinutes ?? "—" }) + ` · ${t.response}`}>
        {selectedOrg && (
          <>
            <DrawerSection title={t.funnel}>
              <DetailList items={(["new", "contacted", "viewing", "negotiating", "won", "lost"] as const).map((k) => [t[`f_${k}`], formatNumber(selectedOrg.leads.funnel[k] ?? 0, locale)])} />
            </DrawerSection>
            <DrawerSection title={t.tabListings}>
              <DetailList items={[[t.available, `${selectedOrg.listings.available}/${selectedOrg.listings.total}`], [t.viewRate, rate(selectedOrg, selectedOrg.leads.viewingConversionRate)], [t.winRate, rate(selectedOrg, selectedOrg.leads.winRate)]]} />
            </DrawerSection>
          </>
        )}
      </Drawer>
    </Page>
  );
}

function ListingDrawer({ listing, t, locale, statusBadges, onClose, onChanged }: { listing: Listing | null; t: Copy; locale: ZhaoXiLocale; statusBadges: React.ReactNode; onClose: () => void; onChanged: () => void }) {
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<boolean | null>(null);
  const m = listing?.moderation;
  const image = typeof listing?.metadata?.imageUrl === "string" ? listing.metadata.imageUrl : null;

  async function act(action: "review" | "verify" | "unverify" | "hide" | "restore") {
    if (!listing) return;
    if (action === "hide" && !window.confirm(t.confirmHide)) return;
    setBusy(true);
    setResult(null);
    try {
      const r = await fetch(`/api/admin-housing-listings/${listing.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, note: note ?? listing.moderation.reviewNote ?? "" }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) throw new Error();
      setResult(true);
      onChanged();
    } catch {
      setResult(false);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Drawer
      open={Boolean(listing)}
      onClose={() => { setNote(null); setResult(null); onClose(); }}
      title={listing?.name || t.listing}
      badge={statusBadges}
      subtitle={listing?.organizationName || undefined}
      footer={listing && m && (
        <>
          {result !== null && <InlineStatus tone={result ? "ok" : "error"}>{result ? t.done : t.failed}</InlineStatus>}
          <span className="zx-grow" />
          {m.hidden ? <Button tone="secondary" disabled={busy} onClick={() => void act("restore")}>{t.restore}</Button> : <Button tone="danger" disabled={busy} onClick={() => void act("hide")}>{t.hide}</Button>}
          {m.verified ? <Button tone="secondary" disabled={busy} onClick={() => void act("unverify")}>{t.unverify}</Button> : !m.hidden && <Button tone="secondary" disabled={busy || m.qualityScore < 80} title={m.qualityScore < 80 ? t.verifyHint : undefined} onClick={() => void act("verify")}>{t.verify}</Button>}
          <Button tone="primary" disabled={busy} onClick={() => void act("review")}>{t.review}</Button>
        </>
      )}
    >
      {listing && m && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {image && <img src={image} alt="" style={{ width: "100%", maxHeight: 240, objectFit: "cover", borderRadius: 16 }} />}
          <DrawerSection title={t.quality} aside={<Badge tone={scoreTone(m.qualityScore)}>{m.qualityScore}/100</Badge>}>
            <DetailList items={[[t.updated, m.staleDays > 1 ? fill(t.daysAgo, { n: m.staleDays }) : t.today], listing.priceFrom ? [t.price, formatMoney(Number(listing.priceFrom), locale)] : null]} />
            <div>
              <small className="zx-muted">{t.issues}</small>
              {m.qualityIssues.length ? (
                <div className="zx-admin-tags" style={{ marginTop: 6 }}>{m.qualityIssues.map((i) => <Badge key={i} tone="amber">{t.issue[i] ?? t.issueOther}</Badge>)}</div>
              ) : <p style={{ margin: "4px 0 0" }}>{t.noIssues}</p>}
            </div>
          </DrawerSection>
          <DrawerSection title={t.note}>
            <Field label={t.note}><textarea rows={3} value={note ?? m.reviewNote ?? ""} onChange={(e) => setNote(e.target.value)} /></Field>
          </DrawerSection>
        </>
      )}
    </Drawer>
  );
}
