"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useZhaoXiLocale, type ZhaoXiLocale } from "@zhaoxi/i18n";
import { useClientSWR } from "./_lib/client-cache";
import { formatNumber } from "./_lib/admin-copy";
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
  Segmented,
  matchesQuery,
  type BadgeTone,
  type Column,
} from "./_components/panel-kit";
import { SkeletonRows } from "./_components/ui";

/*
 * The "Khách hàng" screen. It merges the former "Quan hệ khách hàng" (profile, notes, activity) and
 * "Chăm sóc khách" (follow-up tasks, service recovery, customer groups) screens: both looked at the
 * same customers from two menus. One list of customers, one list of open work, one drawer per customer.
 */

type Stage = "active" | "priority" | "follow_up" | "dormant";
type TaskType = "follow_up" | "callback" | "review" | "service_recovery";
type Priority = "low" | "normal" | "high" | "urgent";
type Severity = "normal" | "high" | "critical";
type TaskStatus = "open" | "in_progress" | "completed" | "cancelled";
type RecoveryStatus = "open" | "in_progress" | "resolved" | "cancelled";

type Customer = { id: string; nickname?: string | null; phone?: string | null; email?: string | null; createdAt?: string };
type CustomerRow = { customer: Customer; serviceRequests: number; supportThreads: number; lastActivityAt?: string | null };
type Task = { id: string; customerId: string; customer?: Customer; title: string; taskType: TaskType; priority: Priority; status: TaskStatus; dueAt?: string | null; overdue?: boolean; assignedAdminUserId?: string | null };
type Recovery = { id: string; customerId: string; customer?: Customer; reason: string; summary?: string; severity: Severity; status: RecoveryStatus; dueAt?: string | null; overdue?: boolean; assignedAdminUserId?: string | null };
type Agent = { id: string; name: string };
type Segment = { id: string; name: string };
type Queue = {
  tasks: Task[];
  recoveries: Recovery[];
  agents: Agent[];
  segments: Segment[];
  summary: { openTasks?: number; overdueTasks?: number; openRecovery?: number; criticalRecovery?: number; unassigned?: number };
};
type Profile = {
  customer: Customer;
  relationship: { relationshipStage?: Stage; adminTags?: string[]; operationalNote?: string | null } | null;
  summary: { serviceRequests: number; supportThreads?: number; modules: { housing: number; travel: number; payment: number; support: number } };
  timeline: Array<{ type: string; id: string; at: string; title?: string | null; status?: string | null }>;
};
type Workspace = { customer: Customer; tasks: Task[]; recoveries: Recovery[]; segments: Array<{ segmentId: string }> };
/** One row of the work list: a follow-up task or a service-recovery case. */
type Work = { kind: "task"; item: Task } | { kind: "recovery"; item: Recovery };

const vi = {
  title: "Khách hàng",
  purpose: "Hồ sơ, hoạt động và việc chăm sóc từng khách. Chỉ dùng nội bộ: hệ thống không tự liên hệ hay bồi thường cho khách.",
  tabCustomers: "Khách hàng",
  tabWork: "Việc cần làm",
  openWork: "Việc đang mở",
  overdue: "Quá hạn",
  recovery: "Khắc phục dịch vụ",
  recoveryNote: "{n} nghiêm trọng",
  unassigned: "Chưa phân công",
  searchCustomers: "Tìm tên khách",
  searchWork: "Tìm nội dung việc hoặc tên khách",
  activity: "Hoạt động",
  allCustomers: "Mọi khách",
  withOrders: "Đã đặt dịch vụ",
  withSupport: "Đã nhắn hỗ trợ",
  inactive: "Chưa có hoạt động",
  customer: "Khách",
  orders: "Đơn",
  support: "Hỗ trợ",
  lastActive: "Hoạt động gần nhất",
  joined: "Tham gia {d}",
  noName: "Khách chưa đặt tên",
  noCustomers: "Chưa có khách nào.",
  kind: "Loại",
  allKinds: "Mọi loại",
  kindTask: "Việc chăm sóc",
  kindRecovery: "Khắc phục dịch vụ",
  state: "Tình trạng",
  stateOpen: "Đang mở",
  stateOverdue: "Quá hạn",
  stateDone: "Đã xong / đã hủy",
  stateAll: "Mọi tình trạng",
  assignee: "Người xử lý",
  allAssignees: "Mọi người xử lý",
  work: "Nội dung",
  level: "Mức",
  due: "Hạn",
  status: "Trạng thái",
  noWork: "Không có việc nào đang mở.",
  open: "Chi tiết",
  overview: "Tổng quan",
  housing: "Nhà ở",
  travel: "Du lịch",
  payment: "Thanh toán",
  notes: "Ghi chú của admin",
  stage: "Mức chăm sóc",
  tags: "Nhãn",
  tagsHint: "Cách nhau bằng dấu phẩy, ví dụ: khách quen, hay hủy",
  note: "Ghi chú",
  noteHint: "Chỉ admin thấy",
  saveNotes: "Lưu ghi chú",
  saved: "Đã lưu",
  failed: "Không lưu được, thử lại sau.",
  groups: "Nhóm khách",
  newGroup: "Tên nhóm mới",
  addGroup: "Thêm nhóm",
  noGroups: "Chưa có nhóm nào.",
  tasks: "Việc chăm sóc",
  newTask: "Tạo việc",
  taskTitle: "Cần làm gì",
  type: "Loại việc",
  priority: "Ưu tiên",
  severity: "Mức độ",
  create: "Tạo",
  recoveries: "Khắc phục dịch vụ",
  newRecovery: "Mở khắc phục",
  reason: "Lý do",
  summary: "Tóm tắt vấn đề",
  none: "Chưa có.",
  timeline: "Hoạt động gần đây",
  stages: { active: "Bình thường", priority: "Ưu tiên", follow_up: "Cần liên hệ lại", dormant: "Lâu không hoạt động" } as Record<Stage, string>,
  taskTypes: { follow_up: "Theo dõi", callback: "Gọi lại", review: "Xem lại", service_recovery: "Khắc phục dịch vụ" } as Record<TaskType, string>,
  priorities: { low: "Thấp", normal: "Bình thường", high: "Cao", urgent: "Khẩn" } as Record<Priority, string>,
  severities: { normal: "Bình thường", high: "Cao", critical: "Nghiêm trọng" } as Record<Severity, string>,
  taskStatus: { open: "Mới", in_progress: "Đang làm", completed: "Xong", cancelled: "Đã hủy" } as Record<TaskStatus, string>,
  recoveryStatus: { open: "Mới", in_progress: "Đang xử lý", resolved: "Đã xử lý", cancelled: "Đã hủy" } as Record<RecoveryStatus, string>,
  events: { view: "Đã xem", service_request: "Đặt dịch vụ", support: "Nhắn hỗ trợ", favorite: "Lưu yêu thích", saved_search: "Lưu tìm kiếm", operation_task: "Việc của admin", service_recovery: "Khắc phục dịch vụ" } as Record<string, string>,
  eventOther: "Hoạt động",
};
type Copy = typeof vi;
const zhCN: Copy = {
  title: "客户", purpose: "每位客户的档案、动态和跟进工作。仅供内部使用：系统不会自动联系或补偿客户。",
  tabCustomers: "客户", tabWork: "待办", openWork: "进行中的待办", overdue: "已逾期", recovery: "服务补救", recoveryNote: "{n} 个严重", unassigned: "未分配",
  searchCustomers: "搜索客户名称", searchWork: "搜索待办内容或客户", activity: "活动", allCustomers: "全部客户", withOrders: "下过单", withSupport: "咨询过客服", inactive: "无活动",
  customer: "客户", orders: "订单", support: "咨询", lastActive: "最近活动", joined: "{d} 加入", noName: "未设置昵称", noCustomers: "还没有客户。",
  kind: "类型", allKinds: "全部类型", kindTask: "跟进任务", kindRecovery: "服务补救", state: "状态", stateOpen: "进行中", stateOverdue: "已逾期", stateDone: "已完成 / 已取消", stateAll: "全部状态",
  assignee: "负责人", allAssignees: "全部负责人", work: "内容", level: "级别", due: "截止", status: "状态", noWork: "没有进行中的待办。", open: "详情",
  overview: "概况", housing: "住房", travel: "旅游", payment: "支付", notes: "管理员备注", stage: "跟进级别", tags: "标签", tagsHint: "用逗号分隔，例如：老客户, 常取消", note: "备注", noteHint: "仅管理员可见",
  saveNotes: "保存备注", saved: "已保存", failed: "保存失败，请稍后重试。", groups: "客户分组", newGroup: "新分组名称", addGroup: "添加分组", noGroups: "还没有分组。",
  tasks: "跟进任务", newTask: "新建任务", taskTitle: "要做什么", type: "任务类型", priority: "优先级", severity: "严重程度", create: "创建",
  recoveries: "服务补救", newRecovery: "发起补救", reason: "原因", summary: "问题摘要", none: "暂无。", timeline: "最近动态",
  stages: { active: "正常", priority: "优先", follow_up: "需回访", dormant: "长期未活跃" },
  taskTypes: { follow_up: "跟进", callback: "回电", review: "复查", service_recovery: "服务补救" },
  priorities: { low: "低", normal: "普通", high: "高", urgent: "紧急" },
  severities: { normal: "普通", high: "高", critical: "严重" },
  taskStatus: { open: "新建", in_progress: "进行中", completed: "已完成", cancelled: "已取消" },
  recoveryStatus: { open: "新建", in_progress: "处理中", resolved: "已解决", cancelled: "已取消" },
  events: { view: "浏览", service_request: "下单", support: "咨询", favorite: "收藏", saved_search: "保存搜索", operation_task: "管理员任务", service_recovery: "服务补救" },
  eventOther: "动态",
};
const C: Record<ZhaoXiLocale, Copy> = {
  "vi-VN": vi,
  "zh-CN": zhCN,
  "zh-TW": {
    ...zhCN,
    title: "客戶", purpose: "每位客戶的檔案、動態和跟進工作。僅供內部使用：系統不會自動聯繫或補償客戶。",
    tabCustomers: "客戶", tabWork: "待辦", openWork: "進行中的待辦", overdue: "已逾期", recovery: "服務補救", recoveryNote: "{n} 個嚴重", unassigned: "未分配",
    searchCustomers: "搜尋客戶名稱", searchWork: "搜尋待辦內容或客戶", activity: "活動", allCustomers: "全部客戶", withOrders: "下過單", withSupport: "諮詢過客服", inactive: "無活動",
    customer: "客戶", orders: "訂單", support: "諮詢", lastActive: "最近活動", joined: "{d} 加入", noName: "未設定暱稱", noCustomers: "還沒有客戶。",
    kind: "類型", allKinds: "全部類型", kindTask: "跟進任務", kindRecovery: "服務補救", state: "狀態", stateOpen: "進行中", stateOverdue: "已逾期", stateDone: "已完成 / 已取消", stateAll: "全部狀態",
    assignee: "負責人", allAssignees: "全部負責人", work: "內容", level: "級別", due: "截止", status: "狀態", noWork: "沒有進行中的待辦。", open: "詳情",
    overview: "概況", housing: "住房", travel: "旅遊", payment: "支付", notes: "管理員備註", stage: "跟進級別", tags: "標籤", tagsHint: "用逗號分隔，例如：老客戶, 常取消", note: "備註", noteHint: "僅管理員可見",
    saveNotes: "儲存備註", saved: "已儲存", failed: "儲存失敗，請稍後重試。", groups: "客戶分組", newGroup: "新分組名稱", addGroup: "新增分組", noGroups: "還沒有分組。",
    tasks: "跟進任務", newTask: "新增任務", taskTitle: "要做什麼", type: "任務類型", priority: "優先級", severity: "嚴重程度", create: "建立",
    recoveries: "服務補救", newRecovery: "發起補救", reason: "原因", summary: "問題摘要", none: "暫無。", timeline: "最近動態",
    stages: { active: "正常", priority: "優先", follow_up: "需回訪", dormant: "長期未活躍" },
    taskTypes: { follow_up: "跟進", callback: "回電", review: "複查", service_recovery: "服務補救" },
    priorities: { low: "低", normal: "普通", high: "高", urgent: "緊急" },
    severities: { normal: "普通", high: "高", critical: "嚴重" },
    taskStatus: { open: "新建", in_progress: "進行中", completed: "已完成", cancelled: "已取消" },
    recoveryStatus: { open: "新建", in_progress: "處理中", resolved: "已解決", cancelled: "已取消" },
    events: { view: "瀏覽", service_request: "下單", support: "諮詢", favorite: "收藏", saved_search: "儲存搜尋", operation_task: "管理員任務", service_recovery: "服務補救" },
    eventOther: "動態",
  },
  "en-US": {
    title: "Customers", purpose: "Profile, activity and follow-up work for each customer. Internal only: nothing contacts or compensates a customer automatically.",
    tabCustomers: "Customers", tabWork: "To do", openWork: "Open work", overdue: "Overdue", recovery: "Service recovery", recoveryNote: "{n} critical", unassigned: "Unassigned",
    searchCustomers: "Search customer name", searchWork: "Search work or customer", activity: "Activity", allCustomers: "All customers", withOrders: "Has orders", withSupport: "Has support chats", inactive: "No activity",
    customer: "Customer", orders: "Orders", support: "Support", lastActive: "Last active", joined: "Joined {d}", noName: "No name set", noCustomers: "No customers yet.",
    kind: "Type", allKinds: "All types", kindTask: "Follow-up", kindRecovery: "Service recovery", state: "State", stateOpen: "Open", stateOverdue: "Overdue", stateDone: "Done / cancelled", stateAll: "Any state",
    assignee: "Assignee", allAssignees: "Anyone", work: "Work", level: "Level", due: "Due", status: "Status", noWork: "No open work.", open: "Details",
    overview: "Overview", housing: "Housing", travel: "Travel", payment: "Payments", notes: "Admin notes", stage: "Care level", tags: "Tags", tagsHint: "Comma separated, e.g. regular, often cancels", note: "Note", noteHint: "Only admins see this",
    saveNotes: "Save notes", saved: "Saved", failed: "Could not save, try again later.", groups: "Customer groups", newGroup: "New group name", addGroup: "Add group", noGroups: "No groups yet.",
    tasks: "Follow-ups", newTask: "New follow-up", taskTitle: "What needs doing", type: "Type", priority: "Priority", severity: "Severity", create: "Create",
    recoveries: "Service recovery", newRecovery: "Open a recovery case", reason: "Reason", summary: "What went wrong", none: "None yet.", timeline: "Recent activity",
    stages: { active: "Normal", priority: "Priority", follow_up: "Call back", dormant: "Inactive" },
    taskTypes: { follow_up: "Follow up", callback: "Call back", review: "Review", service_recovery: "Service recovery" },
    priorities: { low: "Low", normal: "Normal", high: "High", urgent: "Urgent" },
    severities: { normal: "Normal", high: "High", critical: "Critical" },
    taskStatus: { open: "New", in_progress: "In progress", completed: "Done", cancelled: "Cancelled" },
    recoveryStatus: { open: "New", in_progress: "In progress", resolved: "Resolved", cancelled: "Cancelled" },
    events: { view: "Viewed", service_request: "Booked", support: "Support chat", favorite: "Saved favourite", saved_search: "Saved search", operation_task: "Admin task", service_recovery: "Service recovery" },
    eventOther: "Activity",
  },
};

const STAGES: readonly Stage[] = ["active", "priority", "follow_up", "dormant"];
const STAGE_TONE: Record<Stage, BadgeTone> = { active: "grey", priority: "violet", follow_up: "amber", dormant: "grey" };
const LEVEL_TONE: Record<string, BadgeTone> = { low: "grey", normal: "grey", high: "amber", urgent: "red", critical: "red" };
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));
const isOpen = (w: Work) => (w.kind === "task" ? !["completed", "cancelled"].includes(w.item.status) : !["resolved", "cancelled"].includes(w.item.status));
const workTitle = (w: Work) => (w.kind === "task" ? w.item.title : w.item.reason);

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: "no-store" });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.ok) throw new Error(j?.error?.code || `HTTP_${r.status}`);
  return j.data as T;
}
async function send(url: string, method: string, body: unknown) {
  const r = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (!r.ok || j?.ok === false) throw new Error(j?.error?.code || `HTTP_${r.status}`);
  return j?.data;
}

export default function CustomerRelationshipHub() {
  const { locale } = useZhaoXiLocale();
  const t = C[locale] ?? vi;
  const [tab, setTab] = useState<"customers" | "work">("customers");
  const [selected, setSelected] = useState<string | null>(null);

  // Customers: the server searches by name, debounced.
  const [query, setQuery] = useState("");
  const [serverQuery, setServerQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setServerQuery(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);
  const [activity, setActivity] = useState<"all" | "orders" | "support" | "inactive">("all");
  const customers = useClientSWR<CustomerRow[]>(`admin-customers:${serverQuery}`, useCallback(() => getJson<CustomerRow[]>(`/api/admin-customer-relationships?q=${encodeURIComponent(serverQuery)}`), [serverQuery]), { ttlMs: 30000, keepPreviousData: true });
  const queue = useClientSWR<Queue>("admin-customer-queue", useCallback(() => getJson<Queue>("/api/admin-customer-operations/queue"), []), { ttlMs: 20000 });

  // Work list filters.
  const [workQuery, setWorkQuery] = useState("");
  const [kind, setKind] = useState<"all" | "task" | "recovery">("all");
  const [state, setState] = useState<"open" | "overdue" | "done" | "all">("open");
  const [assignee, setAssignee] = useState("all");

  const nameOf = useCallback((c?: Customer | null) => c?.nickname?.trim() || c?.phone || c?.email || t.noName, [t.noName]);
  const dateFmt = useMemo(() => new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", year: "numeric" }), [locale]);
  const timeFmt = useMemo(() => new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }), [locale]);
  const agents = queue.data?.agents ?? [];
  const agentName = (id?: string | null) => (id ? agents.find((a) => a.id === id)?.name ?? "—" : t.unassigned);

  const customerRows = useMemo(
    () => (customers.data ?? []).filter((r) => activity === "all" || (activity === "orders" ? r.serviceRequests > 0 : activity === "support" ? r.supportThreads > 0 : r.serviceRequests + r.supportThreads === 0)),
    [customers.data, activity],
  );
  const allWork = useMemo<Work[]>(() => [
    ...(queue.data?.tasks ?? []).map((item) => ({ kind: "task" as const, item })),
    ...(queue.data?.recoveries ?? []).map((item) => ({ kind: "recovery" as const, item })),
  ], [queue.data]);
  const workRows = useMemo(
    () => allWork.filter((w) => {
      if (kind !== "all" && w.kind !== kind) return false;
      if (state === "open" && !isOpen(w)) return false;
      if (state === "overdue" && !(isOpen(w) && w.item.overdue)) return false;
      if (state === "done" && isOpen(w)) return false;
      if (assignee !== "all" && (w.item.assignedAdminUserId ?? "none") !== assignee) return false;
      return matchesQuery(workQuery, workTitle(w), nameOf(w.item.customer));
    }),
    [allWork, kind, state, assignee, workQuery, nameOf],
  );
  const openCount = allWork.filter(isOpen).length;
  const s = queue.data?.summary ?? {};
  const showWork = (next: Partial<{ kind: typeof kind; state: typeof state; assignee: string }>) => {
    setTab("work");
    setKind(next.kind ?? "all");
    setState(next.state ?? "open");
    setAssignee(next.assignee ?? "all");
  };

  async function setWorkStatus(w: Work, status: string) {
    const url = w.kind === "task" ? `/api/admin-customer-operations/tasks/${w.item.id}` : `/api/admin-customer-operations/recovery/${w.item.id}`;
    try {
      await send(url, "PATCH", { status });
    } finally {
      await queue.revalidate();
    }
  }

  const customerColumns: Column<CustomerRow>[] = [
    { key: "name", header: t.customer, label: t.customer, primary: true, sortValue: (r) => nameOf(r.customer), render: (r) => <CellTitle title={nameOf(r.customer)} sub={r.customer.createdAt ? fill(t.joined, { d: dateFmt.format(new Date(r.customer.createdAt)) }) : undefined} /> },
    { key: "orders", header: t.orders, label: t.orders, align: "end", sortValue: (r) => r.serviceRequests, render: (r) => formatNumber(r.serviceRequests, locale) },
    { key: "support", header: t.support, label: t.support, align: "end", sortValue: (r) => r.supportThreads, render: (r) => formatNumber(r.supportThreads, locale) },
    { key: "last", header: t.lastActive, label: t.lastActive, align: "end", sortValue: (r) => r.lastActivityAt ?? null, render: (r) => r.lastActivityAt ? <span className="zx-num zx-muted">{timeFmt.format(new Date(r.lastActivityAt))}</span> : <span className="zx-muted">—</span> },
  ];
  const workColumns: Column<Work>[] = [
    { key: "work", header: t.work, label: t.work, primary: true, sortValue: workTitle, render: (w) => <CellTitle title={workTitle(w)} sub={w.kind === "task" ? t.taskTypes[w.item.taskType] ?? t.kindTask : t.kindRecovery} /> },
    { key: "customer", header: t.customer, label: t.customer, sortValue: (w) => nameOf(w.item.customer), render: (w) => nameOf(w.item.customer) },
    { key: "level", header: t.level, label: t.level, sortValue: (w) => (w.kind === "task" ? w.item.priority : w.item.severity), render: (w) => { const v = w.kind === "task" ? w.item.priority : w.item.severity; return <Badge tone={LEVEL_TONE[v] ?? "grey"}>{w.kind === "task" ? t.priorities[w.item.priority] : t.severities[w.item.severity]}</Badge>; } },
    { key: "assignee", header: t.assignee, label: t.assignee, hideOnPhone: true, sortValue: (w) => agentName(w.item.assignedAdminUserId), render: (w) => <span className={w.item.assignedAdminUserId ? "" : "zx-muted"}>{agentName(w.item.assignedAdminUserId)}</span> },
    { key: "due", header: t.due, label: t.due, align: "end", sortValue: (w) => w.item.dueAt ?? null, render: (w) => w.item.dueAt ? <span className="zx-num" style={{ color: w.item.overdue && isOpen(w) ? "var(--zx-danger)" : undefined }}>{timeFmt.format(new Date(w.item.dueAt))}</span> : <span className="zx-muted">—</span> },
  ];

  return (
    <Page>
      <PageHeader icon="people" title={t.title} purpose={t.purpose} aside={<RefreshButton onClick={() => { void customers.revalidate(); void queue.revalidate(); }} busy={customers.loading || queue.loading} />} />
      <KpiRow
        items={[
          { icon: "clipboard", label: t.openWork, value: formatNumber(s.openTasks ?? 0, locale), onClick: () => showWork({ kind: "task" }) },
          { icon: "hourglass", label: t.overdue, value: formatNumber(s.overdueTasks ?? 0, locale), alert: (s.overdueTasks ?? 0) > 0, onClick: () => showWork({ state: "overdue" }) },
          { icon: "help", label: t.recovery, value: formatNumber(s.openRecovery ?? 0, locale), note: s.criticalRecovery ? fill(t.recoveryNote, { n: s.criticalRecovery }) : undefined, alert: (s.criticalRecovery ?? 0) > 0, onClick: () => showWork({ kind: "recovery" }) },
          { icon: "people", label: t.unassigned, value: formatNumber(s.unassigned ?? 0, locale), onClick: () => showWork({ assignee: "none" }) },
        ]}
      />
      {tab === "customers" ? (
        <>
          <FilterBar
            tabs={<Segmented variant="underline" label={t.title} value={tab} onChange={setTab} options={[{ value: "customers", label: t.tabCustomers }, { value: "work", label: t.tabWork, count: openCount }]} />}
            query={query}
            onQuery={setQuery}
            placeholder={t.searchCustomers}
            count={customerRows.length}
            onClear={query || activity !== "all" ? () => { setQuery(""); setActivity("all"); } : undefined}
          >
            <FilterSelect label={t.activity} value={activity} onChange={setActivity} options={[{ value: "all", label: t.allCustomers }, { value: "orders", label: t.withOrders }, { value: "support", label: t.withSupport }, { value: "inactive", label: t.inactive }]} />
          </FilterBar>
          <DataTable
            rows={customerRows}
            columns={customerColumns}
            rowKey={(r) => r.customer.id}
            onRowClick={(r) => setSelected(r.customer.id)}
            selectedKey={selected}
            initialSort={{ key: "last", dir: "desc" }}
            loading={customers.loading}
            error={Boolean(customers.error)}
            onRetry={() => void customers.revalidate()}
            emptyMessage={t.noCustomers}
            emptyIcon="people"
            filtered={Boolean(query) || activity !== "all"}
          />
        </>
      ) : (
        <>
          <FilterBar
            tabs={<Segmented variant="underline" label={t.title} value={tab} onChange={setTab} options={[{ value: "customers", label: t.tabCustomers }, { value: "work", label: t.tabWork, count: openCount }]} />}
            query={workQuery}
            onQuery={setWorkQuery}
            placeholder={t.searchWork}
            count={workRows.length}
            total={allWork.length}
            onClear={workQuery || kind !== "all" || state !== "open" || assignee !== "all" ? () => { setWorkQuery(""); setKind("all"); setState("open"); setAssignee("all"); } : undefined}
          >
            <FilterSelect label={t.kind} value={kind} onChange={setKind} options={[{ value: "all", label: t.allKinds }, { value: "task", label: t.kindTask }, { value: "recovery", label: t.kindRecovery }]} />
            <FilterSelect label={t.state} value={state} onChange={setState} options={[{ value: "open", label: t.stateOpen }, { value: "overdue", label: t.stateOverdue }, { value: "done", label: t.stateDone }, { value: "all", label: t.stateAll }]} />
            <FilterSelect label={t.assignee} value={assignee} onChange={setAssignee} options={[{ value: "all", label: t.allAssignees }, { value: "none", label: t.unassigned }, ...agents.map((a) => ({ value: a.id, label: a.name }))]} />
          </FilterBar>
          <DataTable
            rows={workRows}
            columns={workColumns}
            rowKey={(w) => `${w.kind}:${w.item.id}`}
            onRowClick={(w) => setSelected(w.item.customerId)}
            rowTone={(w) => (w.item.overdue && isOpen(w) ? "alert" : !isOpen(w) ? "muted" : undefined)}
            rowActions={(w) => (
              <select aria-label={t.status} value={w.item.status} onChange={(e) => void setWorkStatus(w, e.target.value)} style={{ minHeight: 32, fontSize: 13 }}>
                {w.kind === "task"
                  ? (Object.keys(t.taskStatus) as TaskStatus[]).map((k) => <option key={k} value={k}>{t.taskStatus[k]}</option>)
                  : (Object.keys(t.recoveryStatus) as RecoveryStatus[]).map((k) => <option key={k} value={k}>{t.recoveryStatus[k]}</option>)}
              </select>
            )}
            initialSort={{ key: "due", dir: "asc" }}
            loading={queue.loading}
            error={Boolean(queue.error)}
            onRetry={() => void queue.revalidate()}
            emptyMessage={t.noWork}
            emptyIcon="check"
            filtered={Boolean(workQuery) || kind !== "all" || state !== "open" || assignee !== "all"}
          />
        </>
      )}
      <CustomerDrawer id={selected} t={t} locale={locale} queue={queue.data} nameOf={nameOf} onClose={() => setSelected(null)} onChanged={() => void queue.revalidate()} />
    </Page>
  );
}

function CustomerDrawer({ id, t, locale, queue, nameOf, onClose, onChanged }: { id: string | null; t: Copy; locale: ZhaoXiLocale; queue: Queue | null; nameOf: (c?: Customer | null) => string; onClose: () => void; onChanged: () => void }) {
  const profile = useClientSWR<Profile>(id ? `admin-customer-profile:${id}` : null, useCallback(() => getJson<Profile>(`/api/admin-customer-relationships/${id}`), [id]), { ttlMs: 15000 });
  const workspace = useClientSWR<Workspace>(id ? `admin-customer-workspace:${id}` : null, useCallback(() => getJson<Workspace>(`/api/admin-customer-operations/customer/${id}`), [id]), { ttlMs: 15000 });
  const p = profile.data;
  const w = workspace.data;

  const [stage, setStage] = useState<Stage>("active");
  const [tags, setTags] = useState("");
  const [note, setNote] = useState("");
  const [result, setResult] = useState<{ ok: boolean; at: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [task, setTask] = useState({ title: "", taskType: "follow_up" as TaskType, priority: "normal" as Priority, dueAt: "", assignedAdminUserId: "" });
  const [recovery, setRecovery] = useState({ reason: "", summary: "", severity: "normal" as Severity, dueAt: "", assignedAdminUserId: "" });
  const [newGroup, setNewGroup] = useState("");

  // Load the notes form when another customer's profile arrives.
  const [formFor, setFormFor] = useState<string | null>(null);
  if (p && formFor !== p.customer.id) {
    setFormFor(p.customer.id);
    setStage(p.relationship?.relationshipStage ?? "active");
    setTags((p.relationship?.adminTags ?? []).join(", "));
    setNote(p.relationship?.operationalNote ?? "");
    setResult(null);
  }

  async function run(where: string, fn: () => Promise<unknown>) {
    setBusy(true);
    setResult(null);
    try {
      await fn();
      setResult({ ok: true, at: where });
      await Promise.all([profile.revalidate(), workspace.revalidate()]);
      onChanged();
    } catch {
      setResult({ ok: false, at: where });
    } finally {
      setBusy(false);
    }
  }
  const status = (where: string) => result?.at === where ? <InlineStatus tone={result.ok ? "ok" : "error"}>{result.ok ? t.saved : t.failed}</InlineStatus> : null;
  const saveNotes = () => run("notes", () => send(`/api/admin-customer-relationships/${id}`, "PATCH", { relationshipStage: stage, operationalNote: note, adminTags: tags.split(",").map((x) => x.trim()).filter(Boolean) }));
  const createTask = () => run("task", async () => {
    await send(`/api/admin-customer-operations/customer/${id}/tasks`, "POST", { ...task, dueAt: task.dueAt || null, assignedAdminUserId: task.assignedAdminUserId || null });
    setTask({ title: "", taskType: "follow_up", priority: "normal", dueAt: "", assignedAdminUserId: "" });
  });
  const createRecovery = () => run("recovery", async () => {
    await send(`/api/admin-customer-operations/customer/${id}/recovery`, "POST", { ...recovery, dueAt: recovery.dueAt || null, assignedAdminUserId: recovery.assignedAdminUserId || null });
    setRecovery({ reason: "", summary: "", severity: "normal", dueAt: "", assignedAdminUserId: "" });
  });
  const inGroup = new Set((w?.segments ?? []).map((x) => x.segmentId));
  const toggleGroup = (segmentId: string) => run("groups", () => send(`/api/admin-customer-operations/customer/${id}/segments/${segmentId}`, "PATCH", { enabled: !inGroup.has(segmentId) }));
  const addGroup = () => run("groups", async () => {
    await send("/api/admin-customer-operations/segments", "POST", { name: newGroup });
    setNewGroup("");
  });
  const agents = queue?.agents ?? [];
  const when = (iso: string) => new Date(iso).toLocaleString(locale, { dateStyle: "short", timeStyle: "short" });

  return (
    <Drawer
      open={Boolean(id)}
      onClose={() => { setResult(null); setFormFor(null); onClose(); }}
      wide
      title={p ? nameOf(p.customer) : "…"}
      badge={p && <Badge tone={STAGE_TONE[stage]}>{t.stages[stage]}</Badge>}
      subtitle={[w?.customer.phone, w?.customer.email].filter(Boolean).join(" · ") || undefined}
    >
      {!p ? (
        <SkeletonRows rows={5} height={56} />
      ) : (
        <>
          <DrawerSection title={t.overview}>
            <DetailList
              items={[
                [t.orders, formatNumber(p.summary.serviceRequests, locale)],
                [t.support, formatNumber(p.summary.modules.support, locale)],
                [t.housing, formatNumber(p.summary.modules.housing, locale)],
                [t.travel, formatNumber(p.summary.modules.travel, locale)],
                [t.payment, formatNumber(p.summary.modules.payment, locale)],
              ]}
            />
          </DrawerSection>

          <DrawerSection title={t.notes} aside={status("notes")}>
            <FormGrid>
              <Field label={t.stage}>
                <select value={stage} onChange={(e) => setStage(e.target.value as Stage)}>
                  {STAGES.map((x) => <option key={x} value={x}>{t.stages[x]}</option>)}
                </select>
              </Field>
              <Field label={t.tags}><input value={tags} onChange={(e) => setTags(e.target.value)} placeholder={t.tagsHint} /></Field>
              <Field label={t.note} wide><textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t.noteHint} style={{ resize: "vertical" }} /></Field>
            </FormGrid>
            <div><Button tone="primary" disabled={busy} onClick={() => void saveNotes()}>{t.saveNotes}</Button></div>
          </DrawerSection>

          <DrawerSection title={t.groups} aside={status("groups")}>
            {queue?.segments.length ? (
              <div className="zx-admin-tags">
                {queue.segments.map((g) => (
                  <button key={g.id} type="button" aria-pressed={inGroup.has(g.id)} disabled={busy} onClick={() => void toggleGroup(g.id)} className={`zx-admin-tag${inGroup.has(g.id) ? " is-on" : ""}`}>{inGroup.has(g.id) ? "✓ " : ""}{g.name}</button>
                ))}
              </div>
            ) : <p className="zx-muted" style={{ margin: 0 }}>{t.noGroups}</p>}
            <div style={{ display: "flex", gap: 8 }}>
              <input value={newGroup} onChange={(e) => setNewGroup(e.target.value)} placeholder={t.newGroup} style={{ flex: 1, minWidth: 0 }} />
              <Button tone="secondary" disabled={busy || !newGroup.trim()} onClick={() => void addGroup()}>{t.addGroup}</Button>
            </div>
          </DrawerSection>

          <DrawerSection title={t.tasks} aside={status("task")}>
            {w?.tasks.length ? (
              <ul className="zx-rows">
                {w.tasks.slice(0, 8).map((x) => (
                  <li key={x.id}>
                    <span>{x.title}<br /><span className="zx-muted">{t.taskTypes[x.taskType]}{x.dueAt ? ` · ${when(x.dueAt)}` : ""}</span></span>
                    <Badge tone={x.status === "completed" ? "green" : x.overdue ? "red" : x.status === "cancelled" ? "grey" : "amber"}>{x.overdue && x.status !== "completed" ? t.overdue : t.taskStatus[x.status]}</Badge>
                  </li>
                ))}
              </ul>
            ) : <p className="zx-muted" style={{ margin: 0 }}>{t.none}</p>}
            <details>
              <summary style={{ cursor: "pointer", fontWeight: 700, color: "var(--zx-green-strong)" }}>+ {t.newTask}</summary>
              <div style={{ display: "grid", gap: 10, marginTop: 10 }}>
                <Field label={t.taskTitle}><input value={task.title} onChange={(e) => setTask({ ...task, title: e.target.value })} /></Field>
                <FormGrid>
                  <Field label={t.type}><select value={task.taskType} onChange={(e) => setTask({ ...task, taskType: e.target.value as TaskType })}>{(Object.keys(t.taskTypes) as TaskType[]).map((k) => <option key={k} value={k}>{t.taskTypes[k]}</option>)}</select></Field>
                  <Field label={t.priority}><select value={task.priority} onChange={(e) => setTask({ ...task, priority: e.target.value as Priority })}>{(Object.keys(t.priorities) as Priority[]).map((k) => <option key={k} value={k}>{t.priorities[k]}</option>)}</select></Field>
                  <Field label={t.due}><input type="datetime-local" value={task.dueAt} onChange={(e) => setTask({ ...task, dueAt: e.target.value })} /></Field>
                  <Field label={t.assignee}><select value={task.assignedAdminUserId} onChange={(e) => setTask({ ...task, assignedAdminUserId: e.target.value })}><option value="">{t.unassigned}</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
                </FormGrid>
                <div><Button tone="primary" disabled={busy || !task.title.trim()} onClick={() => void createTask()}>{t.create}</Button></div>
              </div>
            </details>
          </DrawerSection>

          <DrawerSection title={t.recoveries} aside={status("recovery")}>
            {w?.recoveries.length ? (
              <ul className="zx-rows">
                {w.recoveries.slice(0, 6).map((x) => (
                  <li key={x.id}>
                    <span>{x.reason}<br /><span className="zx-muted">{t.severities[x.severity]}</span></span>
                    <Badge tone={x.status === "resolved" ? "green" : x.status === "cancelled" ? "grey" : LEVEL_TONE[x.severity] === "red" ? "red" : "amber"}>{t.recoveryStatus[x.status]}</Badge>
                  </li>
                ))}
              </ul>
            ) : <p className="zx-muted" style={{ margin: 0 }}>{t.none}</p>}
            <details>
              <summary style={{ cursor: "pointer", fontWeight: 700, color: "var(--zx-green-strong)" }}>+ {t.newRecovery}</summary>
              <div style={{ display: "grid", gap: 10, marginTop: 10 }}>
                <Field label={t.reason}><input value={recovery.reason} onChange={(e) => setRecovery({ ...recovery, reason: e.target.value })} /></Field>
                <Field label={t.summary}><textarea rows={2} value={recovery.summary} onChange={(e) => setRecovery({ ...recovery, summary: e.target.value })} /></Field>
                <FormGrid>
                  <Field label={t.severity}><select value={recovery.severity} onChange={(e) => setRecovery({ ...recovery, severity: e.target.value as Severity })}>{(Object.keys(t.severities) as Severity[]).map((k) => <option key={k} value={k}>{t.severities[k]}</option>)}</select></Field>
                  <Field label={t.due}><input type="datetime-local" value={recovery.dueAt} onChange={(e) => setRecovery({ ...recovery, dueAt: e.target.value })} /></Field>
                  <Field label={t.assignee}><select value={recovery.assignedAdminUserId} onChange={(e) => setRecovery({ ...recovery, assignedAdminUserId: e.target.value })}><option value="">{t.unassigned}</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
                </FormGrid>
                <div><Button tone="primary" disabled={busy || !recovery.reason.trim() || !recovery.summary.trim()} onClick={() => void createRecovery()}>{t.create}</Button></div>
              </div>
            </details>
          </DrawerSection>

          <DrawerSection title={t.timeline}>
            {p.timeline.length ? (
              <ul className="zx-rows">
                {p.timeline.slice(0, 30).map((x, i) => (
                  <li key={`${x.type}-${x.id}-${i}`}>
                    <span><b>{t.events[x.type] ?? t.eventOther}</b>{x.title ? <span className="zx-muted"> · {x.title}</span> : null}</span>
                    <span className="zx-muted zx-num">{when(x.at)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="zx-muted" style={{ margin: 0 }}>{t.none}</p>}
          </DrawerSection>
        </>
      )}
    </Drawer>
  );
}
