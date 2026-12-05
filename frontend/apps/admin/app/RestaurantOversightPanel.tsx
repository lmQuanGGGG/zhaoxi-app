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
  matchesQuery,
  type BadgeTone,
  type Column,
  type Period,
} from "./_components/panel-kit";
import { SkeletonRows } from "./_components/ui";

type Restaurant = {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  addressText: string | null;
  status: "active" | "pending" | "suspended";
  platformControl: { paused: boolean; reason: string };
  restaurantOperations: { manualPaused: boolean; pauseReason: string; maxActiveKitchenOrders: number; autoPauseWhenCapacity: boolean; businessHoursEnabled: boolean; timezone: string };
  services: { total: number; enabled: number; soldOut: number };
  members: { total: number; active: number };
  coupons: { total: number; enabled: number; used: number };
  orders: { total: number; completed: number; cancelled: number; active: number };
  revenue: { gmv: number; foodRevenue: number; promotionDiscount: number; couponDiscount: number; deliverySubsidy: number };
};
type ListData = {
  periodDays: number;
  summary: { restaurants: number; active: number; suspended: number; platformPaused: number; orders: number; completed: number; gmv: number };
  restaurants: Restaurant[];
};
type TopItem = { serviceId: string; name: string; quantity: number; revenue: number };
type Campaign = { id: string; code: string; title?: string | null; periodRedemptions: number; completedRevenue: number };
type Detail = {
  restaurant: Restaurant;
  analytics: {
    revenue: { gmv: number; foodRevenue: number; itemPromotionDiscount: number; couponDiscount: number; deliverySubsidy: number };
    orders: { completed: number; cancelled: number; inProgress: number };
    topItems?: TopItem[];
    campaignPerformance?: Campaign[];
  };
};
type State = "active" | "paused" | "suspended" | "pending";
type Filter = "all" | State;

const vi = {
  title: "Nhà hàng",
  purpose: "Đơn, doanh thu và tình trạng của từng nhà hàng; tạm ngưng hoặc khóa khi cần.",
  active: "Đang hoạt động",
  paused: "Tạm ngưng nhận đơn",
  suspended: "Đã khóa",
  pending: "Chờ duyệt",
  gmv: "Tổng giao dịch",
  gmvNote: "Trong {n} ngày",
  search: "Tìm tên nhà hàng, số điện thoại, địa chỉ",
  allStatus: "Mọi trạng thái",
  status: "Trạng thái",
  restaurant: "Nhà hàng",
  orders: "Đơn",
  cancelled: "Đã hủy",
  foodRevenue: "Doanh thu món",
  open: "Chi tiết",
  empty: "Chưa có nhà hàng nào trên nền tảng.",
  period: "Trong {n} ngày",
  completed: "Hoàn thành",
  inProgress: "Đang xử lý",
  promotion: "Ưu đãi món",
  coupon: "Giảm bằng mã",
  shipSubsidy: "Trợ giá giao hàng",
  operations: "Vận hành",
  items: "Món đang bán",
  soldOut: "Món hết",
  members: "Tài khoản đối tác",
  coupons: "Mã giảm giá đang bật",
  kitchen: "Bếp nhận tối đa",
  kitchenUnit: "{n} đơn cùng lúc",
  partnerPause: "Đối tác tự tạm dừng",
  yes: "Có",
  no: "Không",
  topItems: "Món bán chạy",
  campaigns: "Mã giảm giá được dùng",
  uses: "{n} lượt",
  nothing: "Chưa có trong kỳ này.",
  control: "Kiểm soát của nền tảng",
  reason: "Lý do (đối tác sẽ thấy)",
  pause: "Tạm ngưng nhận đơn",
  resume: "Cho nhận đơn lại",
  suspend: "Khóa nhà hàng",
  activate: "Mở khóa",
  confirmSuspend: "Khóa nhà hàng này? Nhà hàng sẽ không nhận được đơn mới.",
  done: "Đã cập nhật",
  failed: "Không thực hiện được, thử lại sau.",
  pausedBecause: "Đang tạm ngưng: {r}",
};
type Copy = typeof vi;
const C: Record<ZhaoXiLocale, Copy> = {
  "vi-VN": vi,
  "zh-CN": {
    title: "餐厅",
    purpose: "查看每家餐厅的订单、收入和状态；需要时暂停接单或停用。",
    active: "正常营业",
    paused: "暂停接单",
    suspended: "已停用",
    pending: "待审核",
    gmv: "交易总额",
    gmvNote: "近 {n} 天",
    search: "搜索餐厅名称、电话、地址",
    allStatus: "全部状态",
    status: "状态",
    restaurant: "餐厅",
    orders: "订单",
    cancelled: "已取消",
    foodRevenue: "餐品收入",
    open: "详情",
    empty: "平台上还没有餐厅。",
    period: "近 {n} 天",
    completed: "已完成",
    inProgress: "处理中",
    promotion: "菜品优惠",
    coupon: "优惠券抵扣",
    shipSubsidy: "配送补贴",
    operations: "运营",
    items: "在售菜品",
    soldOut: "售罄菜品",
    members: "商家账号",
    coupons: "启用中的优惠券",
    kitchen: "厨房最多接",
    kitchenUnit: "同时 {n} 单",
    partnerPause: "商家自行暂停",
    yes: "是",
    no: "否",
    topItems: "热销菜品",
    campaigns: "被使用的优惠券",
    uses: "{n} 次",
    nothing: "本期暂无。",
    control: "平台控制",
    reason: "原因（商家可见）",
    pause: "暂停接单",
    resume: "恢复接单",
    suspend: "停用餐厅",
    activate: "解除停用",
    confirmSuspend: "确定停用这家餐厅？停用后将无法接收新订单。",
    done: "已更新",
    failed: "操作失败，请稍后重试。",
    pausedBecause: "暂停中：{r}",
  },
  "zh-TW": {
    title: "餐廳",
    purpose: "查看每家餐廳的訂單、收入和狀態；需要時暫停接單或停用。",
    active: "正常營業",
    paused: "暫停接單",
    suspended: "已停用",
    pending: "待審核",
    gmv: "交易總額",
    gmvNote: "近 {n} 天",
    search: "搜尋餐廳名稱、電話、地址",
    allStatus: "全部狀態",
    status: "狀態",
    restaurant: "餐廳",
    orders: "訂單",
    cancelled: "已取消",
    foodRevenue: "餐點收入",
    open: "詳情",
    empty: "平台上還沒有餐廳。",
    period: "近 {n} 天",
    completed: "已完成",
    inProgress: "處理中",
    promotion: "餐點優惠",
    coupon: "優惠券折抵",
    shipSubsidy: "配送補貼",
    operations: "營運",
    items: "販售中餐點",
    soldOut: "售罄餐點",
    members: "商家帳號",
    coupons: "啟用中的優惠券",
    kitchen: "廚房最多接",
    kitchenUnit: "同時 {n} 單",
    partnerPause: "商家自行暫停",
    yes: "是",
    no: "否",
    topItems: "熱銷餐點",
    campaigns: "被使用的優惠券",
    uses: "{n} 次",
    nothing: "本期暫無。",
    control: "平台控制",
    reason: "原因（商家可見）",
    pause: "暫停接單",
    resume: "恢復接單",
    suspend: "停用餐廳",
    activate: "解除停用",
    confirmSuspend: "確定停用這家餐廳？停用後將無法接收新訂單。",
    done: "已更新",
    failed: "操作失敗，請稍後重試。",
    pausedBecause: "暫停中：{r}",
  },
  "en-US": {
    title: "Restaurants",
    purpose: "Orders, revenue and status of every restaurant; pause or suspend one when needed.",
    active: "Active",
    paused: "Orders paused",
    suspended: "Suspended",
    pending: "Pending review",
    gmv: "Gross sales",
    gmvNote: "Last {n} days",
    search: "Search name, phone, address",
    allStatus: "All statuses",
    status: "Status",
    restaurant: "Restaurant",
    orders: "Orders",
    cancelled: "Cancelled",
    foodRevenue: "Food revenue",
    open: "Details",
    empty: "No restaurant on the platform yet.",
    period: "Last {n} days",
    completed: "Completed",
    inProgress: "In progress",
    promotion: "Item discounts",
    coupon: "Coupon discounts",
    shipSubsidy: "Delivery subsidy",
    operations: "Operations",
    items: "Items on sale",
    soldOut: "Sold out",
    members: "Partner accounts",
    coupons: "Active coupons",
    kitchen: "Kitchen takes up to",
    kitchenUnit: "{n} orders at once",
    partnerPause: "Paused by partner",
    yes: "Yes",
    no: "No",
    topItems: "Best sellers",
    campaigns: "Coupons used",
    uses: "{n} uses",
    nothing: "None in this period.",
    control: "Platform controls",
    reason: "Reason (shown to the partner)",
    pause: "Pause orders",
    resume: "Resume orders",
    suspend: "Suspend restaurant",
    activate: "Lift suspension",
    confirmSuspend: "Suspend this restaurant? It will stop receiving new orders.",
    done: "Updated",
    failed: "That did not work, try again later.",
    pausedBecause: "Paused: {r}",
  },
};

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));
const stateOf = (r: Restaurant): State => (r.status === "suspended" ? "suspended" : r.status === "pending" ? "pending" : r.platformControl.paused ? "paused" : "active");
const TONE: Record<State, BadgeTone> = { active: "green", paused: "amber", suspended: "red", pending: "blue" };

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: "no-store" });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.ok) throw new Error(j?.error?.code || `HTTP_${r.status}`);
  return j.data as T;
}

export default function RestaurantOversightPanel() {
  const { locale } = useZhaoXiLocale();
  const t = C[locale] ?? vi;
  const [days, setDays] = useState<Period>(30);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<string | null>(null);

  const list = useClientSWR<ListData>(`admin-restaurants:${days}`, useCallback(() => getJson<ListData>(`/api/admin-restaurants?days=${days}`), [days]), { ttlMs: 20000, keepPreviousData: true });
  const all = useMemo(() => list.data?.restaurants ?? [], [list.data]);
  const rows = useMemo(
    () => all.filter((r) => (filter === "all" || stateOf(r) === filter) && matchesQuery(query, r.name, r.code, r.phone, r.addressText)),
    [all, filter, query],
  );
  const counts = useMemo(() => {
    const c: Record<State, number> = { active: 0, paused: 0, suspended: 0, pending: 0 };
    for (const r of all) c[stateOf(r)] += 1;
    return c;
  }, [all]);
  const toggle = (f: Filter) => setFilter((cur) => (cur === f ? "all" : f));
  const money = (v: number) => formatMoney(v || 0, locale);

  const columns: Column<Restaurant>[] = [
    { key: "name", header: t.restaurant, label: t.restaurant, primary: true, sortValue: (r) => r.name, render: (r) => <CellTitle title={r.name} sub={r.phone || r.addressText || undefined} /> },
    { key: "status", header: t.status, label: t.status, sortValue: (r) => stateOf(r), render: (r) => <Badge tone={TONE[stateOf(r)]}>{t[stateOf(r)]}</Badge> },
    { key: "orders", header: t.orders, label: t.orders, align: "end", sortValue: (r) => r.orders.total, render: (r) => formatNumber(r.orders.total, locale) },
    { key: "cancelled", header: t.cancelled, label: t.cancelled, align: "end", hideOnPhone: true, sortValue: (r) => r.orders.cancelled, render: (r) => <span className={r.orders.cancelled ? "" : "zx-muted"}>{formatNumber(r.orders.cancelled, locale)}</span> },
    { key: "food", header: t.foodRevenue, label: t.foodRevenue, align: "end", sortValue: (r) => r.revenue.foodRevenue, render: (r) => <span className="zx-num">{money(r.revenue.foodRevenue)}</span> },
    { key: "gmv", header: t.gmv, label: t.gmv, align: "end", sortValue: (r) => r.revenue.gmv, render: (r) => <b className="zx-num">{money(r.revenue.gmv)}</b> },
  ];

  return (
    <Page>
      <PageHeader icon={{ service: "food" }} title={t.title} purpose={t.purpose} aside={<><PeriodSwitch value={days} onChange={setDays} /><RefreshButton onClick={() => void list.revalidate()} busy={list.loading} /></>} />
      <KpiRow
        items={[
          { icon: "check", label: t.active, value: formatNumber(counts.active, locale), onClick: () => toggle("active"), active: filter === "active" },
          { icon: "hourglass", label: t.paused, value: formatNumber(counts.paused, locale), alert: counts.paused > 0, onClick: () => toggle("paused"), active: filter === "paused" },
          { icon: "cancel", label: t.suspended, value: formatNumber(counts.suspended, locale), onClick: () => toggle("suspended"), active: filter === "suspended" },
          { icon: "wallet", label: t.gmv, value: <span title={money(list.data?.summary.gmv ?? 0)}>{money(list.data?.summary.gmv ?? 0)}</span>, note: fill(t.gmvNote, { n: days }) },
        ]}
      />
      <FilterBar
        query={query}
        onQuery={setQuery}
        placeholder={t.search}
        count={rows.length}
        total={all.length}
        onClear={query || filter !== "all" ? () => { setQuery(""); setFilter("all"); } : undefined}
      >
        <FilterSelect<Filter>
          label={t.status}
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: t.allStatus },
            { value: "active", label: t.active },
            { value: "paused", label: t.paused },
            { value: "suspended", label: t.suspended },
            ...(counts.pending ? [{ value: "pending" as const, label: t.pending }] : []),
          ]}
        />
      </FilterBar>
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(r) => r.id}
        onRowClick={(r) => setSelected(r.id)}
        selectedKey={selected}
        rowActions={(r) => <Button tone="quiet" size="sm" onClick={() => setSelected(r.id)}>{t.open} ›</Button>}
        initialSort={{ key: "gmv", dir: "desc" }}
        loading={list.loading}
        error={Boolean(list.error)}
        onRetry={() => void list.revalidate()}
        emptyMessage={t.empty}
        emptyIcon="store"
        filtered={Boolean(query) || filter !== "all"}
      />
      <RestaurantDrawer id={selected} days={days} t={t} locale={locale} onClose={() => setSelected(null)} onChanged={() => void list.revalidate()} />
    </Page>
  );
}

function RestaurantDrawer({ id, days, t, locale, onClose, onChanged }: { id: string | null; days: Period; t: Copy; locale: ZhaoXiLocale; onClose: () => void; onChanged: () => void }) {
  const detail = useClientSWR<Detail>(id ? `admin-restaurant:${id}:${days}` : null, useCallback(() => getJson<Detail>(`/api/admin-restaurants/${id}?days=${days}`), [id, days]), { ttlMs: 15000 });
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState<{ ok: boolean } | null>(null);
  const money = (v: number) => formatMoney(v || 0, locale);
  const minus = (v: number) => (Math.round(v || 0) ? `−${money(v)}` : money(0));
  const d = detail.data;
  const r = d?.restaurant;

  async function act(action: "pause" | "resume" | "suspend" | "activate") {
    if (!id) return;
    if (action === "suspend" && !window.confirm(t.confirmSuspend)) return;
    setBusy(action);
    setResult(null);
    try {
      const res = await fetch(`/api/admin-restaurants/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, reason }) });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j?.ok) throw new Error();
      setReason("");
      setResult({ ok: true });
      await detail.revalidate();
      onChanged();
    } catch {
      setResult({ ok: false });
    } finally {
      setBusy("");
    }
  }

  const close = () => { setReason(""); setResult(null); onClose(); };
  return (
    <Drawer
      open={Boolean(id)}
      onClose={close}
      title={r?.name ?? "…"}
      badge={r && <Badge tone={TONE[stateOf(r)]}>{t[stateOf(r)]}</Badge>}
      subtitle={r ? [r.phone, r.addressText].filter(Boolean).join(" · ") : undefined}
    >
      {!d || !r ? (
        <SkeletonRows rows={5} height={56} />
      ) : (
        <>
          {r.platformControl.paused && r.platformControl.reason && <p className="zx-muted" style={{ margin: 0 }}>{fill(t.pausedBecause, { r: r.platformControl.reason })}</p>}
          <DrawerSection title={fill(t.period, { n: days })}>
            <DetailList
              items={[
                [t.gmv, money(d.analytics.revenue.gmv)],
                [t.foodRevenue, money(d.analytics.revenue.foodRevenue)],
                [t.completed, formatNumber(d.analytics.orders.completed, locale)],
                [t.cancelled, formatNumber(d.analytics.orders.cancelled, locale)],
                [t.inProgress, formatNumber(d.analytics.orders.inProgress, locale)],
                [t.promotion, minus(d.analytics.revenue.itemPromotionDiscount)],
                [t.coupon, minus(d.analytics.revenue.couponDiscount)],
                [t.shipSubsidy, minus(d.analytics.revenue.deliverySubsidy)],
              ]}
            />
          </DrawerSection>
          <DrawerSection title={t.operations}>
            <DetailList
              items={[
                [t.items, `${r.services.enabled}/${r.services.total}`],
                [t.soldOut, formatNumber(r.services.soldOut, locale)],
                [t.members, `${r.members.active}/${r.members.total}`],
                [t.coupons, `${r.coupons.enabled}/${r.coupons.total}`],
                [t.kitchen, fill(t.kitchenUnit, { n: r.restaurantOperations.maxActiveKitchenOrders })],
                [t.partnerPause, r.restaurantOperations.manualPaused ? t.yes : t.no],
              ]}
            />
          </DrawerSection>
          <DrawerSection title={t.topItems}>
            {d.analytics.topItems?.length ? (
              <ol className="zx-rows">
                {d.analytics.topItems.slice(0, 5).map((x) => (
                  <li key={x.serviceId}><span>{x.name} <span className="zx-muted">× {formatNumber(x.quantity, locale)}</span></span><b className="zx-num">{money(x.revenue)}</b></li>
                ))}
              </ol>
            ) : <p className="zx-muted" style={{ margin: 0 }}>{t.nothing}</p>}
          </DrawerSection>
          <DrawerSection title={t.campaigns}>
            {d.analytics.campaignPerformance?.some((x) => x.periodRedemptions > 0) ? (
              <ul className="zx-rows">
                {d.analytics.campaignPerformance.filter((x) => x.periodRedemptions > 0).slice(0, 5).map((x) => (
                  <li key={x.id}><span>{x.title || x.code} <span className="zx-muted">· {fill(t.uses, { n: x.periodRedemptions })}</span></span><b className="zx-num">{money(x.completedRevenue)}</b></li>
                ))}
              </ul>
            ) : <p className="zx-muted" style={{ margin: 0 }}>{t.nothing}</p>}
          </DrawerSection>
          <DrawerSection title={t.control}>
            <Field label={t.reason}><textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              {r.platformControl.paused
                ? <Button tone="primary" disabled={Boolean(busy)} onClick={() => void act("resume")}>{t.resume}</Button>
                : <Button tone="warning" disabled={Boolean(busy)} onClick={() => void act("pause")}>{t.pause}</Button>}
              {r.status === "suspended"
                ? <Button tone="secondary" disabled={Boolean(busy)} onClick={() => void act("activate")}>{t.activate}</Button>
                : <Button tone="danger" disabled={Boolean(busy)} onClick={() => void act("suspend")}>{t.suspend}</Button>}
              {result && <InlineStatus tone={result.ok ? "ok" : "error"}>{result.ok ? t.done : t.failed}</InlineStatus>}
            </div>
          </DrawerSection>
        </>
      )}
    </Drawer>
  );
}
