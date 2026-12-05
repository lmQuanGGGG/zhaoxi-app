"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { useZhaoXiLocale } from "@zhaoxi/i18n";
import { PanelHead } from "./_components/panel-kit";

type Mode = "percentage" | "fixed_per_order" | "hybrid";
type Policy = { id: string; organizationId: string | null; mode: Mode; percentageBps: number; fixedPerOrder: number | string; enabled: boolean };

const C = {
  "zh-CN": { title: "平台费率", sub: "从餐品收入中按比例或每单收取平台费。", scope: "适用范围", global: "全部商家（默认）", mode: "计费方式", percentage: "百分比", fixed_per_order: "每单固定", hybrid: "百分比 + 每单固定", rate: "费率 %", perOrder: "每单固定费 (VND)", enabled: "启用收费", on: "已启用", off: "已关闭", note: "备注（可选）", save: "保存", current: "当前费率", none: "尚未设置费率。", hint: "只影响之后新建的结算单。" },
  "zh-TW": { title: "平台費率", sub: "從餐點收入中按比例或每單收取平台費。", scope: "適用範圍", global: "全部商家（預設）", mode: "計費方式", percentage: "百分比", fixed_per_order: "每單固定", hybrid: "百分比 + 每單固定", rate: "費率 %", perOrder: "每單固定費 (VND)", enabled: "啟用收費", on: "已啟用", off: "已關閉", note: "備註（選填）", save: "儲存", current: "目前費率", none: "尚未設定費率。", hint: "只影響之後新建的結算單。" },
  "vi-VN": { title: "Phí nền tảng", sub: "Phần ZhaoXi thu trên doanh thu món của đối tác.", scope: "Áp dụng cho", global: "Tất cả đối tác (mặc định)", mode: "Cách tính", percentage: "Theo %", fixed_per_order: "Cố định mỗi đơn", hybrid: "% + cố định mỗi đơn", rate: "Tỷ lệ %", perOrder: "Phí mỗi đơn (VND)", enabled: "Bật thu phí", on: "Đang bật", off: "Đang tắt", note: "Ghi chú (không bắt buộc)", save: "Lưu", current: "Mức phí hiện có", none: "Chưa đặt mức phí nào.", hint: "Chỉ áp dụng cho kỳ đối soát tạo sau khi lưu." },
  "en-US": { title: "Platform fee", sub: "ZhaoXi's share of each partner's food revenue.", scope: "Applies to", global: "All partners (default)", mode: "Charging mode", percentage: "Percentage", fixed_per_order: "Fixed per order", hybrid: "% + fixed per order", rate: "Rate %", perOrder: "Fee per order (VND)", enabled: "Charge the fee", on: "On", off: "Off", note: "Note (optional)", save: "Save", current: "Current fees", none: "No fee set yet.", hint: "Only applies to settlements created after saving." },
} as const;

const money = (value: number | string) => `${Math.round(Number(value) || 0).toLocaleString("vi-VN")} VND`;

export default function CommissionPolicyPanel({ organizations = [] }: { organizations?: Array<{ id: string; name: string }> }) {
  const { locale } = useZhaoXiLocale();
  const t = C[locale];
  const [rows, setRows] = useState<Policy[]>([]);
  const [org, setOrg] = useState("");
  const [mode, setMode] = useState<Mode>("percentage");
  const [pct, setPct] = useState("0");
  const [fixed, setFixed] = useState("0");
  const [enabled, setEnabled] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  async function load() {
    const r = await fetch("/api/admin-commission-policies", { cache: "no-store" });
    const j = await r.json().catch(() => null);
    if (j?.ok) setRows(j.data);
  }
  useEffect(() => { void load(); }, []);

  async function save() {
    setSaving(true);
    try {
      await fetch("/api/admin-commission-policies", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ organizationId: org || null, mode, percentageBps: Math.round(Number(pct || 0) * 100), fixedPerOrder: Number(fixed || 0), enabled, note }),
      });
      await load();
    } finally {
      setSaving(false);
    }
  }

  const orgName = (id: string | null) => (id ? organizations.find((o) => o.id === id)?.name || id : t.global);
  const showRate = mode !== "fixed_per_order";
  const showFixed = mode !== "percentage";

  return (
    <section style={card}>
      <PanelHead level={2} icon="card" title={t.title} sub={t.sub} />
      <div style={grid}>
        <label style={field}><span style={label}>{t.scope}</span>
          <select value={org} style={control} onChange={(e) => setOrg(e.target.value)}>
            <option value="">{t.global}</option>
            {organizations.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <label style={field}><span style={label}>{t.mode}</span>
          <select value={mode} style={control} onChange={(e) => setMode(e.target.value as Mode)}>
            <option value="percentage">{t.percentage}</option>
            <option value="fixed_per_order">{t.fixed_per_order}</option>
            <option value="hybrid">{t.hybrid}</option>
          </select>
        </label>
        {showRate && <label style={field}><span style={label}>{t.rate}</span>
          <input type="number" min="0" max="100" style={control} step=".01" value={pct} onChange={(e) => setPct(e.target.value)} />
        </label>}
        {showFixed && <label style={field}><span style={label}>{t.perOrder}</span>
          <input type="number" min="0" value={fixed} style={control} onChange={(e) => setFixed(e.target.value)} />
        </label>}
        <label style={{ ...field, gridColumn: "1 / -1" }}><span style={label}>{t.note}</span>
          <input value={note} style={control} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      <div style={footer}>
        <label style={toggle}><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> {t.enabled}</label>
        <small style={muted}>{t.hint}</small>
        <button onClick={save} disabled={saving} style={{ marginLeft: "auto" }}>{t.save}</button>
      </div>
      <h3 style={subhead}>{t.current}</h3>
      {rows.length ? (
        <div style={{ display: "grid", gap: 6 }}>
          {rows.map((x) => (
            <div key={x.id} style={row}>
              <b style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{orgName(x.organizationId)}</b>
              <span style={muted}>{t[x.mode] ?? x.mode}</span>
              <span>{[x.mode !== "fixed_per_order" && `${(x.percentageBps / 100).toLocaleString(locale, { maximumFractionDigits: 2 })}%`, x.mode !== "percentage" && `${money(x.fixedPerOrder)}/đơn`].filter(Boolean).join(" + ")}</span>
              <span style={{ ...pill, ...(x.enabled ? pillOn : pillOff) }}>{x.enabled ? t.on : t.off}</span>
            </div>
          ))}
        </div>
      ) : <small style={muted}>{t.none}</small>}
    </section>
  );
}

const card: CSSProperties = { padding: 18, borderRadius: 20, background: "#fff", boxShadow: "0 10px 34px rgba(15,23,42,.06)", marginBottom: 14 };
const grid: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12, marginTop: 14, alignItems: "end" };
const field: CSSProperties = { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 6, minWidth: 0 };
const control: CSSProperties = { width: "100%", minWidth: 0, boxSizing: "border-box" };
const label: CSSProperties = { fontSize: 13, fontWeight: 600, color: "#475569" };
const footer: CSSProperties = { display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", marginTop: 14 };
const toggle: CSSProperties = { display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 600 };
const muted: CSSProperties = { color: "#64748b", fontSize: 13 };
const subhead: CSSProperties = { margin: "20px 0 10px", fontSize: 15 };
const row: CSSProperties = { display: "grid", gridTemplateColumns: "minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr) auto", gap: 12, alignItems: "center", padding: "10px 12px", borderRadius: 12, background: "#f8faf9" };
const pill: CSSProperties = { padding: "3px 10px", borderRadius: 999, fontSize: 12, fontWeight: 700 };
const pillOn: CSSProperties = { background: "#dcfce7", color: "#166534" };
const pillOff: CSSProperties = { background: "#f1f5f9", color: "#64748b" };
