"use client";
import type { CSSProperties } from "react";

// "Tham gia nhóm hỗ trợ" links in Support settings: add, edit, enable/disable, reorder, remove.
// Controlled: SupportChatDesk's settings form owns the list and saves it with the other support settings
// (PATCH /api/support-chat/settings → backend validates: https, zalo.me/g/… for Zalo, t.me/… for Telegram).

export type GroupLinkKind = "zalo" | "telegram" | "other";
export type GroupLink = { id?: string; kind: GroupLinkKind; label: string; url: string; enabled: boolean; order: number };
type Locale = "zh-CN" | "zh-TW" | "vi-VN" | "en-US";

export const MAX_GROUP_LINKS = 10;
const BRAND: Record<GroupLinkKind, string> = { zalo: "#0068FF", telegram: "#229ED9", other: "#475569" };
const PLACEHOLDER: Record<GroupLinkKind, string> = { zalo: "https://zalo.me/g/abcxyz123", telegram: "https://t.me/+AbCdEf12345", other: "https://…" };

export const groupLinkCopy = {
  "vi-VN": {
    title: "Nhóm hỗ trợ", hint: "Khách thấy thẻ “Tham gia nhóm hỗ trợ” với một nút cho mỗi link đang bật, theo thứ tự dưới đây.",
    kinds: { zalo: "Nhóm Zalo", telegram: "Nhóm Telegram", other: "Khác" }, label: "Tên hiển thị (không bắt buộc)", url: "Link nhóm",
    enabled: "Hiện cho khách", up: "Lên", down: "Xuống", remove: "Xoá", add: "Thêm", empty: "Chưa có link nhóm nào.", max: `Tối đa ${MAX_GROUP_LINKS} link`,
    errors: {
      GROUP_LINK_ZALO_URL_INVALID: "Link nhóm Zalo phải có dạng https://zalo.me/g/…",
      GROUP_LINK_TELEGRAM_URL_INVALID: "Link Telegram phải có dạng https://t.me/…",
      GROUP_LINK_URL_INVALID: "Link phải bắt đầu bằng https:// và là tên miền công khai",
      GROUP_LINK_LABEL_TOO_LONG: "Tên hiển thị tối đa 60 ký tự",
      GROUP_LINK_KIND_INVALID: "Loại nhóm không hợp lệ",
      GROUP_LINKS_TOO_MANY: `Tối đa ${MAX_GROUP_LINKS} link`,
      GROUP_LINKS_INVALID: "Danh sách link không hợp lệ",
    },
  },
  "en-US": {
    title: "Support groups", hint: "Customers see a “Join our support group” card with one button per enabled link, in this order.",
    kinds: { zalo: "Zalo group", telegram: "Telegram group", other: "Other" }, label: "Display name (optional)", url: "Group link",
    enabled: "Show to customers", up: "Up", down: "Down", remove: "Remove", add: "Add", empty: "No group links yet.", max: `Up to ${MAX_GROUP_LINKS} links`,
    errors: {
      GROUP_LINK_ZALO_URL_INVALID: "A Zalo group link looks like https://zalo.me/g/…",
      GROUP_LINK_TELEGRAM_URL_INVALID: "A Telegram link looks like https://t.me/…",
      GROUP_LINK_URL_INVALID: "The link must start with https:// on a public domain",
      GROUP_LINK_LABEL_TOO_LONG: "Display name: 60 characters at most",
      GROUP_LINK_KIND_INVALID: "Unknown group type",
      GROUP_LINKS_TOO_MANY: `Up to ${MAX_GROUP_LINKS} links`,
      GROUP_LINKS_INVALID: "Invalid link list",
    },
  },
  "zh-CN": {
    title: "支持群组", hint: "客户会看到“加入支持群”卡片，每个已启用的链接一个按钮，按以下顺序显示。",
    kinds: { zalo: "Zalo 群", telegram: "Telegram 群", other: "其他" }, label: "显示名称（可选）", url: "群链接",
    enabled: "向客户显示", up: "上移", down: "下移", remove: "删除", add: "添加", empty: "还没有群链接。", max: `最多 ${MAX_GROUP_LINKS} 个链接`,
    errors: {
      GROUP_LINK_ZALO_URL_INVALID: "Zalo 群链接格式为 https://zalo.me/g/…",
      GROUP_LINK_TELEGRAM_URL_INVALID: "Telegram 链接格式为 https://t.me/…",
      GROUP_LINK_URL_INVALID: "链接必须以 https:// 开头且为公开域名",
      GROUP_LINK_LABEL_TOO_LONG: "显示名称最多 60 个字符",
      GROUP_LINK_KIND_INVALID: "群组类型无效",
      GROUP_LINKS_TOO_MANY: `最多 ${MAX_GROUP_LINKS} 个链接`,
      GROUP_LINKS_INVALID: "链接列表无效",
    },
  },
  "zh-TW": {
    title: "支援群組", hint: "客戶會看到「加入支援群」卡片，每個已啟用的連結一個按鈕，依下列順序顯示。",
    kinds: { zalo: "Zalo 群", telegram: "Telegram 群", other: "其他" }, label: "顯示名稱（選填）", url: "群組連結",
    enabled: "向客戶顯示", up: "上移", down: "下移", remove: "刪除", add: "新增", empty: "尚無群組連結。", max: `最多 ${MAX_GROUP_LINKS} 個連結`,
    errors: {
      GROUP_LINK_ZALO_URL_INVALID: "Zalo 群組連結格式為 https://zalo.me/g/…",
      GROUP_LINK_TELEGRAM_URL_INVALID: "Telegram 連結格式為 https://t.me/…",
      GROUP_LINK_URL_INVALID: "連結必須以 https:// 開頭且為公開網域",
      GROUP_LINK_LABEL_TOO_LONG: "顯示名稱最多 60 個字元",
      GROUP_LINK_KIND_INVALID: "群組類型無效",
      GROUP_LINKS_TOO_MANY: `最多 ${MAX_GROUP_LINKS} 個連結`,
      GROUP_LINKS_INVALID: "連結清單無效",
    },
  },
} as const;
type GroupLinkCopy = (typeof groupLinkCopy)[Locale];

/** Message for a backend group link error code, or null when the code is not about group links. */
export function groupLinkError(locale: Locale, code: string): string | null {
  const errors = groupLinkCopy[locale].errors as Record<string, string>;
  return errors[code] ?? null;
}

export function SupportGroupLinksEditor({ value, onChange, locale, errorIndex }: { value: GroupLink[]; onChange: (links: GroupLink[]) => void; locale: Locale; errorIndex: number | null }) {
  const t: GroupLinkCopy = groupLinkCopy[locale];
  const renumber = (links: GroupLink[]) => links.map((link, order) => ({ ...link, order }));
  const patch = (index: number, change: Partial<GroupLink>) => onChange(value.map((link, i) => (i === index ? { ...link, ...change } : link)));
  const move = (index: number, by: -1 | 1) => {
    const next = [...value];
    const [link] = next.splice(index, 1);
    next.splice(index + by, 0, link);
    onChange(renumber(next));
  };
  // A client id keeps React rows stable while editing; the backend keeps it (or issues its own).
  const add = (kind: GroupLinkKind) => onChange(renumber([...value, { id: `gl_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`, kind, label: "", url: "", enabled: true, order: value.length }]));
  const full = value.length >= MAX_GROUP_LINKS;

  return (
    <div style={{ display: "grid", gap: 10, marginTop: 16 }}>
      <div>
        <b style={{ fontSize: 15 }}>{t.title}</b>
        <div style={{ color: "#64748b", fontSize: 13, marginTop: 2 }}>{t.hint}</div>
      </div>
      {!value.length && <div style={{ color: "#94a3b8", fontSize: 14 }}>{t.empty}</div>}
      {value.map((link, index) => (
        <div key={link.id || index} style={{ ...rowCard, boxShadow: errorIndex === index ? "0 0 0 2px #fca5a5, 0 6px 18px rgba(15,23,42,.06)" : rowCard.boxShadow, opacity: link.enabled ? 1 : 0.7 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <KindDot kind={link.kind} />
            <select aria-label={t.kinds[link.kind]} value={link.kind} onChange={(e) => patch(index, { kind: e.target.value as GroupLinkKind })} style={{ ...field, width: "auto", fontWeight: 700, color: BRAND[link.kind] }}>
              {(["zalo", "telegram", "other"] as const).map((kind) => <option key={kind} value={kind}>{t.kinds[kind]}</option>)}
            </select>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: 13 }}>
              <input type="checkbox" checked={link.enabled} onChange={(e) => patch(index, { enabled: e.target.checked })} />{t.enabled}
            </label>
            <span style={{ flex: 1 }} />
            <button type="button" onClick={() => move(index, -1)} disabled={index === 0} title={t.up} aria-label={t.up} style={{ ...iconButton, opacity: index === 0 ? 0.35 : 1 }}>↑</button>
            <button type="button" onClick={() => move(index, 1)} disabled={index === value.length - 1} title={t.down} aria-label={t.down} style={{ ...iconButton, opacity: index === value.length - 1 ? 0.35 : 1 }}>↓</button>
            <button type="button" onClick={() => onChange(renumber(value.filter((_, i) => i !== index)))} title={t.remove} aria-label={t.remove} style={{ ...iconButton, color: "#b91c1c" }}>✕</button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 8 }}>
            <input aria-label={t.label} placeholder={t.label} value={link.label} maxLength={60} onChange={(e) => patch(index, { label: e.target.value })} style={field} />
            <input aria-label={t.url} placeholder={PLACEHOLDER[link.kind]} value={link.url} inputMode="url" spellCheck={false} onChange={(e) => patch(index, { url: e.target.value })} style={field} />
          </div>
        </div>
      ))}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {(["zalo", "telegram", "other"] as const).map((kind) => (
          <button key={kind} type="button" disabled={full} onClick={() => add(kind)} style={{ ...addButton, color: BRAND[kind], opacity: full ? 0.5 : 1 }}>
            <KindDot kind={kind} /> + {t.kinds[kind]}
          </button>
        ))}
        {full && <small style={{ color: "#94a3b8" }}>{t.max}</small>}
      </div>
    </div>
  );
}

/** Small round brand mark with a soft highlight (house 3D style, no image assets). */
function KindDot({ kind }: { kind: GroupLinkKind }) {
  const letter = kind === "zalo" ? "Z" : kind === "telegram" ? "➤" : "↗";
  return (
    <span aria-hidden style={{ width: 22, height: 22, borderRadius: 999, display: "inline-grid", placeItems: "center", color: "#fff", fontSize: 11, fontWeight: 900, flex: "0 0 auto",
      background: `radial-gradient(circle at 32% 28%, rgba(255,255,255,.55), transparent 45%), ${BRAND[kind]}`, boxShadow: `0 3px 8px ${BRAND[kind]}55` }}>{letter}</span>
  );
}

const rowCard: CSSProperties = { display: "grid", gap: 8, padding: 12, borderRadius: 16, background: "#f8fafc", boxShadow: "0 6px 18px rgba(15,23,42,.06)" };
const field: CSSProperties = { width: "100%", boxSizing: "border-box", padding: "9px 11px", borderRadius: 11, border: "1px solid #dbe4df", background: "#fff", fontSize: 14 };
const iconButton: CSSProperties = { width: 30, height: 30, border: 0, borderRadius: 10, background: "#fff", boxShadow: "0 2px 8px rgba(15,23,42,.08)", cursor: "pointer", fontWeight: 800, color: "#334155" };
const addButton: CSSProperties = { display: "inline-flex", alignItems: "center", gap: 6, border: 0, borderRadius: 12, padding: "8px 12px", background: "#fff", boxShadow: "0 4px 14px rgba(15,23,42,.08)", fontWeight: 800, cursor: "pointer" };
