"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { useZhaoXiLocale, type ZhaoXiLocale } from "@zhaoxi/i18n";
import { IconArt, PanelHead, SectionTitle, type PanelIcon } from "./_components/panel-kit";

type Stage = "active" | "priority" | "follow_up" | "dormant";
type EventType = "view" | "service_request" | "support" | "favorite" | "saved_search" | "operation_task" | "service_recovery";
type Customer = { id: string; nickname?: string | null; phone?: string | null };
type Row = { customer: Customer; serviceRequests: number; supportThreads: number };
type Relationship = { relationshipStage?: Stage; adminTags?: string[]; operationalNote?: string | null };
type Detail = {
  customer: Customer;
  summary: { serviceRequests: number; modules: { housing: number; travel: number; payment: number; support: number } };
  relationship: Relationship | null;
  timeline: Array<{ type: string; id: string; at: string; title?: string | null; status?: string | null }>;
};
type Copy = {
  title: string; sub: string; search: string; requests: string; support: string; profile: string; stage: string;
  tags: string; tagsHint: string; note: string; noteHint: string; save: string; saved: string; timeline: string; noEvents: string;
  empty: string; noCustomers: string; housing: string; travel: string; payment: string;
  stages: Record<Stage, string>; events: Record<EventType, string>;
};

const C: Record<ZhaoXiLocale, Copy> = {
  "vi-VN": {
    title: "Quan hệ khách hàng", sub: "Chọn một khách để xem họ đã xem, đặt và nhắn hỗ trợ gì, và ghi chú nội bộ cho lần chăm sóc sau.",
    search: "Tìm tên khách", requests: "yêu cầu", support: "hỗ trợ", profile: "Ghi chú của admin", stage: "Mức chăm sóc",
    tags: "Nhãn", tagsHint: "Cách nhau bằng dấu phẩy, ví dụ: khách quen, hay hủy", note: "Ghi chú", noteHint: "Chỉ admin thấy",
    save: "Lưu ghi chú", saved: "Đã lưu", timeline: "Hoạt động gần đây", noEvents: "Chưa có hoạt động.",
    empty: "Chọn một khách ở danh sách bên trái.", noCustomers: "Không tìm thấy khách nào.",
    housing: "Nhà ở", travel: "Du lịch", payment: "Thanh toán",
    stages: { active: "Bình thường", priority: "Ưu tiên", follow_up: "Cần liên hệ lại", dormant: "Lâu không hoạt động" },
    events: { view: "Đã xem", service_request: "Đặt dịch vụ", support: "Nhắn hỗ trợ", favorite: "Đã lưu yêu thích", saved_search: "Lưu tìm kiếm", operation_task: "Việc của admin", service_recovery: "Khắc phục dịch vụ" },
  },
  "zh-CN": {
    title: "客户关系", sub: "选择客户，查看其浏览、下单和咨询记录，并为下次跟进写内部备注。",
    search: "搜索客户", requests: "个请求", support: "个咨询", profile: "管理员备注", stage: "跟进级别",
    tags: "标签", tagsHint: "用逗号分隔，例如：老客户, 常取消", note: "备注", noteHint: "仅管理员可见",
    save: "保存备注", saved: "已保存", timeline: "最近动态", noEvents: "暂无动态。",
    empty: "请在左侧选择客户。", noCustomers: "未找到客户。",
    housing: "住房", travel: "旅游", payment: "支付",
    stages: { active: "正常", priority: "优先", follow_up: "需回访", dormant: "长期未活跃" },
    events: { view: "浏览", service_request: "下单", support: "咨询", favorite: "收藏", saved_search: "保存搜索", operation_task: "管理员任务", service_recovery: "服务补救" },
  },
  "zh-TW": {
    title: "客戶關係", sub: "選擇客戶，查看其瀏覽、下單和諮詢紀錄，並為下次跟進寫內部備註。",
    search: "搜尋客戶", requests: "個請求", support: "個諮詢", profile: "管理員備註", stage: "跟進級別",
    tags: "標籤", tagsHint: "用逗號分隔，例如：老客戶, 常取消", note: "備註", noteHint: "僅管理員可見",
    save: "儲存備註", saved: "已儲存", timeline: "最近動態", noEvents: "暫無動態。",
    empty: "請在左側選擇客戶。", noCustomers: "找不到客戶。",
    housing: "住房", travel: "旅遊", payment: "支付",
    stages: { active: "正常", priority: "優先", follow_up: "需回訪", dormant: "長期未活躍" },
    events: { view: "瀏覽", service_request: "下單", support: "諮詢", favorite: "收藏", saved_search: "儲存搜尋", operation_task: "管理員任務", service_recovery: "服務補救" },
  },
  "en-US": {
    title: "Customer relationships", sub: "Pick a customer to see what they viewed, booked and asked support about, and keep internal notes for next time.",
    search: "Search customers", requests: "requests", support: "support", profile: "Admin notes", stage: "Care level",
    tags: "Tags", tagsHint: "Comma separated, e.g. regular, often cancels", note: "Note", noteHint: "Only admins see this",
    save: "Save notes", saved: "Saved", timeline: "Recent activity", noEvents: "No activity yet.",
    empty: "Pick a customer on the left.", noCustomers: "No customers found.",
    housing: "Housing", travel: "Travel", payment: "Payments",
    stages: { active: "Normal", priority: "Priority", follow_up: "Call back", dormant: "Inactive" },
    events: { view: "Viewed", service_request: "Booked", support: "Support chat", favorite: "Saved favourite", saved_search: "Saved search", operation_task: "Admin task", service_recovery: "Service recovery" },
  },
};

const STAGES: readonly Stage[] = ["active", "priority", "follow_up", "dormant"];
const nameOf = (c: Customer) => c.nickname?.trim() || c.phone || c.id.slice(0, 8);

export default function CustomerRelationshipHub() {
  const { locale } = useZhaoXiLocale();
  const t = C[locale] ?? C["vi-VN"];
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [id, setId] = useState("");
  const [d, setD] = useState<Detail | null>(null);
  const [stage, setStage] = useState<Stage>("active");
  const [tags, setTags] = useState("");
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetch(`/api/admin-customer-relationships?q=${encodeURIComponent(q)}`, { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => { if (j?.ok) setRows(j.data || []); })
        .catch(() => {});
    }, 180);
    return () => clearTimeout(timer);
  }, [q]);

  const apply = (data: Detail) => {
    setD(data);
    setStage(data.relationship?.relationshipStage ?? "active");
    setTags((data.relationship?.adminTags ?? []).join(", "));
    setNote(data.relationship?.operationalNote ?? "");
    setSaved(false);
  };

  useEffect(() => {
    if (!id) { setD(null); return; }
    fetch(`/api/admin-customer-relationships/${id}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { if (j?.ok) apply(j.data); })
      .catch(() => {});
  }, [id]);

  async function save() {
    const r = await fetch(`/api/admin-customer-relationships/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ relationshipStage: stage, operationalNote: note, adminTags: tags.split(",").map((x) => x.trim()).filter(Boolean) }),
    });
    const j = await r.json().catch(() => null);
    if (j?.ok) { apply(j.data); setSaved(true); }
  }

  const counts: Array<[PanelIcon, string, number]> = d ? [
    [{ service: "housing" }, t.housing, d.summary.modules.housing],
    [{ service: "travel" }, t.travel, d.summary.modules.travel],
    ["card", t.payment, d.summary.modules.payment],
    ["feedback", t.support, d.summary.modules.support],
  ] : [];

  return (
    <section style={box}>
      <PanelHead level={2} icon="heart" title={t.title} sub={t.sub} />
      <div style={grid}>
        <aside style={side}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.search} style={control} />
          <div style={list}>
            {rows.length === 0 && <p style={muted}>{t.noCustomers}</p>}
            {rows.map((x) => (
              <button key={x.customer.id} type="button" onClick={() => setId(x.customer.id)} style={{ ...item, ...(id === x.customer.id ? itemOn : null) }}>
                <b style={ellipsis}>{nameOf(x.customer)}</b>
                <small style={muted}>{x.serviceRequests} {t.requests} · {x.supportThreads} {t.support}</small>
              </button>
            ))}
          </div>
        </aside>
        <div style={{ minWidth: 0 }}>
          {!d ? <div style={empty}>{t.empty}</div> : (
            <div style={{ display: "grid", gap: 12 }}>
              <div style={card}>
                <h3 style={{ margin: 0, fontSize: 18 }}>{nameOf(d.customer)}</h3>
                <div style={chips}>
                  <span style={chip}><b>{d.summary.serviceRequests}</b> {t.requests}</span>
                  {counts.map(([icon, label, n]) => (
                    <span key={label} style={chip}><IconArt icon={icon} size={18} />{label} <b>{n}</b></span>
                  ))}
                </div>
              </div>
              <section style={card}>
                <SectionTitle icon="pencil">{t.profile}</SectionTitle>
                <div style={form}>
                  <label style={field}><span style={label}>{t.stage}</span>
                    <select value={stage} onChange={(e) => setStage(e.target.value as Stage)} style={control}>
                      {STAGES.map((s) => <option key={s} value={s}>{t.stages[s]}</option>)}
                    </select>
                  </label>
                  <label style={field}><span style={label}>{t.tags}</span>
                    <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder={t.tagsHint} style={control} />
                  </label>
                  <label style={{ ...field, gridColumn: "1 / -1" }}><span style={label}>{t.note}</span>
                    <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t.noteHint} style={{ ...control, resize: "vertical" }} />
                  </label>
                </div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 10 }}>
                  {saved && <small style={{ color: "#15803d", fontWeight: 700 }}>{t.saved}</small>}
                  <button type="button" onClick={() => void save()}>{t.save}</button>
                </div>
              </section>
              <section style={card}>
                <SectionTitle icon="history">{t.timeline}</SectionTitle>
                {d.timeline.length === 0 ? <p style={muted}>{t.noEvents}</p> : (
                  <div style={timeline}>
                    {d.timeline.map((x, i) => (
                      <div key={`${x.type}-${x.id}-${i}`} style={event}>
                        <small style={muted}>{new Date(x.at).toLocaleString(locale, { dateStyle: "short", timeStyle: "short" })}</small>
                        <b>{t.events[x.type as EventType] ?? x.type}</b>
                        <span style={ellipsis}>{x.title || x.status || ""}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

const box: CSSProperties = { padding: 18, borderRadius: 20, background: "#fff", boxShadow: "0 10px 34px rgba(15,23,42,.06)" };
const grid: CSSProperties = { display: "grid", gridTemplateColumns: "minmax(220px, 300px) minmax(0, 1fr)", gap: 16, marginTop: 14, alignItems: "start" };
const side: CSSProperties = { display: "grid", gap: 8, minWidth: 0 };
const control: CSSProperties = { width: "100%", minWidth: 0, boxSizing: "border-box" };
const list: CSSProperties = { display: "grid", gridAutoRows: "max-content", gap: 6, maxHeight: 560, overflowY: "auto", paddingRight: 2 };
const item: CSSProperties = { display: "grid", gap: 2, textAlign: "left", padding: "10px 12px", border: 0, borderRadius: 12, background: "#f8faf9", minHeight: "auto", color: "#0f172a" };
const itemOn: CSSProperties = { background: "#eafaf0", boxShadow: "inset 3px 0 0 #16a34a" };
const card: CSSProperties = { display: "grid", gap: 10, padding: 14, borderRadius: 16, background: "#f8faf9" };
const chips: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 8 };
const chip: CSSProperties = { display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 10px", borderRadius: 999, background: "#fff", fontSize: 13, boxShadow: "0 2px 8px rgba(15,23,42,.05)" };
const form: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 };
const field: CSSProperties = { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 6, minWidth: 0 };
const label: CSSProperties = { fontSize: 13, fontWeight: 600, color: "#475569" };
const timeline: CSSProperties = { display: "grid", gridAutoRows: "max-content", maxHeight: 360, overflowY: "auto" };
const event: CSSProperties = { display: "grid", gridTemplateColumns: "130px 140px minmax(0, 1fr)", gap: 10, alignItems: "center", fontSize: 13, padding: "8px 0", borderBottom: "1px solid #eef2f0" };
const empty: CSSProperties = { padding: 48, textAlign: "center", color: "#64748b", borderRadius: 16, background: "#f8faf9" };
const muted: CSSProperties = { color: "#64748b", fontSize: 13, margin: 0 };
const ellipsis: CSSProperties = { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
