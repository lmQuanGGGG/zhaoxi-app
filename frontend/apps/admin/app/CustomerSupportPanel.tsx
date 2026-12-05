"use client";
import { useState } from "react";
import { useZhaoXiLocale } from "@zhaoxi/i18n";
import AdminSupportDesk from "./AdminSupportDesk";
import SupportChatDesk from "./SupportChatDesk";
import { useClientSWR } from "./_lib/client-cache";
import { Card, ErrorState, SkeletonRows } from "./_components/ui";
import { PanelHead, SectionTitle } from "./_components/panel-kit";
import { adminTools } from "./_lib/feature-switches";

type Config = {
  basicAssistantEnabled: boolean;
  paidHumanEnabled: boolean;
  paidHumanFee: number;
  paidHumanCurrency: string;
  emergencyPriority: boolean;
};
const copy = {
  "zh-CN": { legacy: "高级工单工具（SLA、优先级、升级）", title: "客户支持", hint: "配置赵喜助手与人工 1对1 支持。", basic: "启用基础助手", human: "启用人工 1对1", fee: "人工服务费用", priority: "紧急求助优先", save: "保存", saving: "保存中…", saved: "已保存", loadError: "无法加载支持配置，未显示任何默认值。", saveError: "保存失败：", retry: "重试" },
  "zh-TW": { legacy: "進階工單工具（SLA、優先級、升級）", title: "客戶支援", hint: "設定趙喜助手與人工 1對1 支援。", basic: "啟用基礎助手", human: "啟用人工 1對1", fee: "人工服務費用", priority: "緊急求助優先", save: "儲存", saving: "儲存中…", saved: "已儲存", loadError: "無法載入支援設定，未顯示任何預設值。", saveError: "儲存失敗：", retry: "重試" },
  "vi-VN": { legacy: "Công cụ ticket nâng cao (SLA, ưu tiên, escalate)", title: "Hỗ trợ khách hàng", hint: "Cấu hình Trợ lý ZhaoXi và hỗ trợ nhân viên 1-1.", basic: "Bật trợ lý cơ bản", human: "Bật nhân viên 1-1", fee: "Phí hỗ trợ 1-1", priority: "Ưu tiên hỗ trợ khẩn cấp", save: "Lưu", saving: "Đang lưu…", saved: "Đã lưu", loadError: "Không tải được cấu hình hỗ trợ; không hiển thị giá trị mặc định nào.", saveError: "Lưu thất bại: ", retry: "Thử lại" },
  "en-US": { legacy: "Advanced ticket tools (SLA, priority, escalation)", title: "Customer support", hint: "Configure ZhaoXi Assistant and paid 1-to-1 staff support.", basic: "Enable basic assistant", human: "Enable 1-to-1 staff", fee: "1-to-1 support fee", priority: "Prioritize emergency support", save: "Save", saving: "Saving…", saved: "Saved", loadError: "Could not load the support settings; no defaults are shown.", saveError: "Save failed: ", retry: "Retry" },
} as const;

async function loadConfig(): Promise<Config> {
  const r = await fetch("/api/customer-support-config", { cache: "no-store" });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.ok || !j.data) throw new Error(j?.error?.code || `HTTP_${r.status}`);
  return j.data as Config;
}

/** The Hỗ trợ screen: the support chat, plus the older tools only when their switch is on. */
export default function CustomerSupportPanel() {
  return adminTools.legacySupport ? <SupportWithLegacyTools /> : <SupportChatDesk />;
}

function SupportWithLegacyTools() {
  const { locale } = useZhaoXiLocale();
  const t = copy[locale];
  const remote = useClientSWR<Config>("admin-support-config", loadConfig, { ttlMs: 60_000 });
  // Local edits on top of the stored settings; nothing is shown or saved before they load.
  const [draft, setDraft] = useState<Partial<Config>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const cfg = remote.data ? { ...remote.data, ...draft } : null;
  const set = (patch: Partial<Config>) => { setDraft((d) => ({ ...d, ...patch })); setMsg(null); };

  async function save() {
    if (!cfg) return;
    setSaving(true);
    setMsg(null);
    try {
      const r = await fetch("/api/customer-support-config", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(cfg) });
      const j = await r.json().catch(() => null);
      if (r.ok && j?.ok) {
        remote.mutate({ ...cfg, ...j.data });
        setDraft({});
        setMsg({ ok: true, text: t.saved });
      } else setMsg({ ok: false, text: t.saveError + (j?.error?.code || `HTTP_${r.status}`) });
    } catch (e) {
      setMsg({ ok: false, text: t.saveError + (e instanceof Error ? e.message : "NETWORK") });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section style={{ display: "grid", gap: 14 }}>
      {/* The "Hỗ trợ ZhaoXi" chat inbox; the older ticket desk stays under the advanced tools. */}
      <SupportChatDesk />
      <Card>
        <details>
          <summary style={{ cursor: "pointer" }}><SectionTitle icon="clipboard">{t.legacy}</SectionTitle></summary>
          <div style={{ marginTop: 12 }}><AdminSupportDesk /></div>
        </details>
      </Card>
      <Card>
        <div style={{ marginBottom: 12 }}>
          <PanelHead level={2} icon="gear" title={t.title} sub={t.hint} />
        </div>
        {!cfg ? (
          remote.error ? <ErrorState message={t.loadError} retryLabel={t.retry} onRetry={() => void remote.revalidate()} /> : <SkeletonRows rows={4} height={36} />
        ) : (
          <div style={{ display: "grid", gap: 8 }}>
            <label style={check}><input type="checkbox" checked={cfg.basicAssistantEnabled} onChange={(e) => set({ basicAssistantEnabled: e.target.checked })} />{t.basic}</label>
            <label style={check}><input type="checkbox" checked={cfg.paidHumanEnabled} onChange={(e) => set({ paidHumanEnabled: e.target.checked })} />{t.human}</label>
            <label style={{ fontWeight: 700 }}>
              {t.fee}
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 90px", gap: 8, marginTop: 6 }}>
                <input type="number" min={0} value={cfg.paidHumanFee} onChange={(e) => set({ paidHumanFee: Number(e.target.value) })} style={input} />
                <input value={cfg.paidHumanCurrency} maxLength={8} onChange={(e) => set({ paidHumanCurrency: e.target.value.toUpperCase() })} style={input} />
              </div>
            </label>
            <label style={check}><input type="checkbox" checked={cfg.emergencyPriority} onChange={(e) => set({ emergencyPriority: e.target.checked })} />{t.priority}</label>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginTop: 4 }}>
              <button type="button" className="zx-admin-pill" onClick={() => void save()} disabled={saving}>{saving ? t.saving : t.save}</button>
              {msg && <b role="status" style={{ color: msg.ok ? "var(--zx-green-strong)" : "var(--zx-danger)" }}>{msg.text}</b>}
            </div>
          </div>
        )}
      </Card>
    </section>
  );
}
const input = { width: "100%", boxSizing: "border-box" as const, minHeight: 44, padding: "0 12px", borderRadius: 12, border: 0, background: "var(--zx-surface-muted)" };
const check = { display: "flex", alignItems: "center", gap: 10, minHeight: 40, fontWeight: 700 };
