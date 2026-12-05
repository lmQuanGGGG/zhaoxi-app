"use client";
import { useCallback, useState } from "react";
import { useZhaoXiLocale } from "@zhaoxi/i18n";
import { money, percent, type AnalyticsOverview } from "@zhaoxi/analytics";
import { useClientSWR } from "./_lib/client-cache";
import { ModuleIcon } from "./_components/AdminOverview";
import { ErrorState } from "./_components/ui";
import { DataTable, KpiRow, Page, PageHeader, PeriodSwitch, RefreshButton, Section, type Column, type Period } from "./_components/panel-kit";
const text={
 "vi-VN":{title:"Phân tích vận hành",sub:"Tổng quan sức khỏe nền tảng theo dữ liệu thực tế.",days:"Khoảng thời gian",orders:"Đơn hàng",gmv:"Tổng giá trị đơn",revenue:"Đã thu",completion:"Tỷ lệ hoàn thành",partners:"Đối tác",drivers:"Tài xế hoạt động",delivery:"Đã giao",support:"Hỗ trợ đang mở",modules:"Theo mảng dịch vụ",status:"Trạng thái đơn",payments:"Thanh toán",refresh:"Làm mới",d7:"7 ngày",d30:"30 ngày",d90:"90 ngày"},
 "en-US":{title:"Operations analytics",sub:"Platform health from live operational data.",days:"Period",orders:"Orders",gmv:"Gross order value",revenue:"Collected",completion:"Completion rate",partners:"Partners",drivers:"Active drivers",delivery:"Delivered",support:"Open support",modules:"By service area",status:"Order status",payments:"Payments",refresh:"Refresh",d7:"7 days",d30:"30 days",d90:"90 days"},
 "zh-CN":{title:"运营分析",sub:"基于真实运营数据的平台健康概览。",days:"时间范围",orders:"订单",gmv:"订单总额",revenue:"已收款",completion:"完成率",partners:"合作商家",drivers:"在线司机",delivery:"已送达",support:"待处理客服",modules:"按服务分类",status:"订单状态",payments:"支付",refresh:"刷新",d7:"7天",d30:"30天",d90:"90天"},
 "zh-TW":{title:"營運分析",sub:"依實際營運資料顯示平台健康狀況。",days:"時間範圍",orders:"訂單",gmv:"訂單總額",revenue:"已收款",completion:"完成率",partners:"合作商家",drivers:"上線司機",delivery:"已送達",support:"待處理客服",modules:"依服務分類",status:"訂單狀態",payments:"付款",refresh:"重新整理",d7:"7天",d30:"30天",d90:"90天"}
} as const;
const LABELS:Record<string,Record<string,string>>={
 "vi-VN":{incident:"Sự cố",food:"Đặt món","car-rental":"Thuê xe",housing:"Nhà ở",travel:"Du lịch",visa:"Gia hạn visa",translation:"Phiên dịch",new:"Mới",pending:"Chờ xử lý",accepted:"Đã nhận",assigned:"Đã phân công",in_progress:"Đang xử lý",waiting_customer:"Chờ khách",completed:"Hoàn thành",cancelled:"Đã hủy",rejected:"Bị từ chối",cash_due:"Thu tiền khi nhận",paid:"Đã thanh toán",unpaid:"Chưa thanh toán",failed:"Thất bại",refunded:"Đã hoàn tiền"},
 "en-US":{incident:"Incidents",food:"Food","car-rental":"Car rental",housing:"Housing",travel:"Travel",visa:"Visa",translation:"Translation",new:"New",pending:"Pending",accepted:"Accepted",assigned:"Assigned",in_progress:"In progress",waiting_customer:"Waiting for customer",completed:"Completed",cancelled:"Cancelled",rejected:"Rejected",cash_due:"Cash on delivery",paid:"Paid",unpaid:"Unpaid",failed:"Failed",refunded:"Refunded"},
 "zh-CN":{incident:"事故",food:"点餐","car-rental":"租车",housing:"住房",travel:"旅游",visa:"签证",translation:"翻译",new:"新建",pending:"待处理",accepted:"已接单",assigned:"已分配",in_progress:"处理中",waiting_customer:"等待客户",completed:"已完成",cancelled:"已取消",rejected:"已拒绝",cash_due:"货到付款",paid:"已支付",unpaid:"未支付",failed:"失败",refunded:"已退款"},
 "zh-TW":{incident:"事故",food:"點餐","car-rental":"租車",housing:"住房",travel:"旅遊",visa:"簽證",translation:"翻譯",new:"新建",pending:"待處理",accepted:"已接單",assigned:"已分配",in_progress:"處理中",waiting_customer:"等待客戶",completed:"已完成",cancelled:"已取消",rejected:"已拒絕",cash_due:"貨到付款",paid:"已支付",unpaid:"未支付",failed:"失敗",refunded:"已退款"},
};
const EXTRA = {
  "vi-VN": { title: "Phân tích", purpose: "Chất lượng vận hành theo dữ liệu thật: tỷ lệ hoàn thành, tiền đã thu, giao hàng và trạng thái đơn.", service: "Dịch vụ", state: "Trạng thái", count: "Số đơn", amount: "Số tiền", deliveredNote: "{a}/{b} chuyến giao", otherStatus: "Khác", noData: "Chưa có dữ liệu trong kỳ này.", loadError: "Không tải được số liệu." },
  "en-US": { title: "Analytics", purpose: "Operating quality from live data: completion rate, money collected, deliveries and order states.", service: "Service", state: "Status", count: "Orders", amount: "Amount", deliveredNote: "{a}/{b} deliveries", otherStatus: "Other", noData: "No data for this period.", loadError: "Could not load the figures." },
  "zh-CN": { title: "数据分析", purpose: "基于真实数据的运营质量：完成率、已收款、配送和订单状态。", service: "服务", state: "状态", count: "订单", amount: "金额", deliveredNote: "{a}/{b} 次配送", otherStatus: "其他", noData: "本期暂无数据。", loadError: "无法加载数据。" },
  "zh-TW": { title: "數據分析", purpose: "依真實資料的營運品質：完成率、已收款、配送和訂單狀態。", service: "服務", state: "狀態", count: "訂單", amount: "金額", deliveredNote: "{a}/{b} 次配送", otherStatus: "其他", noData: "本期暫無資料。", loadError: "無法載入資料。" },
} as const;
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));
type Row = { key: string; label: string; count: number; amount?: number };

async function loadAnalytics(days: number): Promise<AnalyticsOverview> {
  const r = await fetch(`/api/platform-analytics?days=${days}`, { cache: "no-store" });
  const p = await r.json().catch(() => null);
  if (!r.ok || !p?.data) throw new Error(p?.error?.code || `HTTP_${r.status}`);
  return p.data as AnalyticsOverview;
}

/** Operating quality for a period. Order counts and GMV live on the overview; this screen answers "how well". */
export default function AnalyticsDashboard() {
  const { locale } = useZhaoXiLocale();
  const t = text[locale];
  const x = EXTRA[locale] ?? EXTRA["vi-VN"];
  const lb = LABELS[locale] ?? LABELS["en-US"];
  const [days, setDays] = useState<Period>(30);
  const { data, loading, error, revalidate } = useClientSWR<AnalyticsOverview>(`admin-analytics:${days}`, useCallback(() => loadAnalytics(days), [days]), { ttlMs: 30_000, keepPreviousData: true });

  const modules = data?.modules ?? [];
  const statusRows: Row[] = (data?.orderStatus ?? []).map((s) => ({ key: s.status, label: lb[s.status] ?? x.otherStatus, count: s.count }));
  const paymentRows: Row[] = (data?.paymentStatus ?? []).map((s) => ({ key: s.status, label: lb[s.status] ?? x.otherStatus, count: s.count, amount: s.amount }));
  const moduleColumns: Column<(typeof modules)[number]>[] = [
    { key: "name", header: x.service, label: x.service, primary: true, sortValue: (m) => lb[m.code] ?? m.name ?? "", render: (m) => <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}><ModuleIcon code={m.code} size={26} /><b>{lb[m.code] ?? (m.name || x.otherStatus)}</b></span> },
    { key: "orders", header: t.orders, label: t.orders, align: "end", sortValue: (m) => m.orders, render: (m) => m.orders },
    { key: "gmv", header: t.gmv, label: t.gmv, align: "end", sortValue: (m) => m.gmv, render: (m) => money(m.gmv, locale) },
  ];
  const statusColumns: Column<Row>[] = [
    { key: "label", header: x.state, label: x.state, primary: true, sortValue: (r) => r.label, render: (r) => r.label },
    { key: "count", header: x.count, label: x.count, align: "end", sortValue: (r) => r.count, render: (r) => <b>{r.count}</b> },
  ];
  const paymentColumns: Column<Row>[] = [
    ...statusColumns,
    { key: "amount", header: x.amount, label: x.amount, align: "end", sortValue: (r) => r.amount ?? 0, render: (r) => money(r.amount ?? 0, locale) },
  ];
  const tableProps = { loading: loading && !data, emptyMessage: x.noData };

  return (
    <Page>
      <PageHeader icon="chart" title={x.title} purpose={x.purpose} aside={<><PeriodSwitch value={days} onChange={setDays} /><RefreshButton onClick={() => void revalidate()} busy={loading} /></>} />
      {error && !data ? (
        <ErrorState message={x.loadError} retryLabel={t.refresh} onRetry={() => void revalidate()} />
      ) : (
        <KpiRow
          items={[
            { icon: "medal", label: t.completion, value: data ? percent(data.totals.completionRate) : "…" },
            { icon: "wallet", label: t.revenue, value: data ? money(data.totals.collectedRevenue, locale) : "…", note: data ? `${t.gmv}: ${money(data.totals.gmv, locale)}` : undefined },
            { icon: "delivery", label: t.delivery, value: data ? data.totals.delivered : "…", note: data ? fill(x.deliveredNote, { a: data.totals.delivered, b: data.totals.deliveries }) : undefined },
            { icon: "help", label: t.support, value: data ? data.totals.openSupport : "…", alert: Boolean(data?.totals.openSupport) },
          ]}
        />
      )}
      <Section title={t.modules}>
        <div className="zx-table--plain"><DataTable {...tableProps} rows={modules} columns={moduleColumns} rowKey={(m) => m.code} initialSort={{ key: "gmv", dir: "desc" }} emptyIcon="chart" /></div>
      </Section>
      <div className="zx-split">
        <Section title={t.status}>
          <div className="zx-table--plain"><DataTable {...tableProps} rows={statusRows} columns={statusColumns} rowKey={(r) => r.key} initialSort={{ key: "count", dir: "desc" }} emptyIcon="clipboard" /></div>
        </Section>
        <Section title={t.payments}>
          <div className="zx-table--plain"><DataTable {...tableProps} rows={paymentRows} columns={paymentColumns} rowKey={(r) => r.key} initialSort={{ key: "amount", dir: "desc" }} emptyIcon="card" /></div>
        </Section>
      </div>
    </Page>
  );
}
