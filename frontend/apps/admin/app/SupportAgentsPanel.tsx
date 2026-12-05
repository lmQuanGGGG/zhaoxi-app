"use client";
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { useZhaoXiLocale } from "@zhaoxi/i18n";

// Admin screen inside "Hỗ trợ": promote an existing ZhaoXi account to support agent (it can then sign
// in on this web with its phone + app PIN and answer chats under its own name), list agents, demote.
// Talks to /api/support-agents (proxied to the backend /api/admin-support-agents, admin only).

type Person = { id: string; name: string; phone: string | null; email: string | null; username: string | null };
type Agent = Person & { since: string };
type Result = Person & { isAgent: boolean; isAdmin: boolean };
type Locale = "vi-VN" | "en-US" | "zh-CN" | "zh-TW";

const copy = {
  "vi-VN": {
    button: "Nhân viên hỗ trợ", title: "Nhân viên hỗ trợ",
    hint: "Nâng cấp một tài khoản ZhaoXi để trả lời chat bằng tên của họ. Họ đăng nhập trang này bằng số điện thoại (hoặc tên đăng nhập) + mã PIN 6 số đã đặt trong app, và chỉ thấy bàn Hỗ trợ.",
    search: "Tìm theo SĐT, email, tên đăng nhập hoặc tên…", none: "Không tìm thấy tài khoản", empty: "Chưa có nhân viên hỗ trợ nào",
    promote: "Nâng cấp", demote: "Hạ quyền", already: "Đang là nhân viên", admin: "Admin", since: "Từ",
    confirm: (n: string) => `Hạ quyền ${n}? Họ sẽ bị đăng xuất khỏi bàn hỗ trợ ngay.`, failed: "Không thực hiện được: ",
    noPin: "Lưu ý: người này cần đặt mã PIN 6 số trong app ZhaoXi (Cá nhân → Bảo mật & mã PIN) để đăng nhập.",
  },
  "en-US": {
    button: "Support agents", title: "Support agents",
    hint: "Promote a ZhaoXi account to answer chats under their own name. They sign in here with their phone (or username) + the 6-digit PIN set in the app, and only see the support desk.",
    search: "Search by phone, email, username or name…", none: "No account found", empty: "No support agents yet",
    promote: "Promote", demote: "Demote", already: "Already an agent", admin: "Admin", since: "Since",
    confirm: (n: string) => `Demote ${n}? They are signed out of the support desk at once.`, failed: "Could not do that: ",
    noPin: "Note: this person needs a 6-digit PIN set in the ZhaoXi app (Profile → Security & PIN) to sign in.",
  },
  "zh-CN": {
    button: "客服人员", title: "客服人员",
    hint: "将赵喜账户升级为客服，以其本人名字回复聊天。他们在此网页用手机号（或用户名）+ App 中设置的 6 位 PIN 登录，只能看到客服台。",
    search: "按手机号、邮箱、用户名或姓名搜索…", none: "未找到账户", empty: "暂无客服人员",
    promote: "升级", demote: "取消权限", already: "已是客服", admin: "管理员", since: "自",
    confirm: (n: string) => `取消 ${n} 的客服权限？其会立即退出客服台。`, failed: "操作失败：",
    noPin: "提示：此人需在赵喜 App（我的 → 安全与 PIN）中设置 6 位 PIN 才能登录。",
  },
  "zh-TW": {
    button: "客服人員", title: "客服人員",
    hint: "將趙喜帳戶升級為客服，以其本人名字回覆聊天。他們在此網頁以手機號碼（或使用者名稱）+ App 中設定的 6 位 PIN 登入，只能看到客服台。",
    search: "依手機號碼、Email、使用者名稱或姓名搜尋…", none: "找不到帳戶", empty: "尚無客服人員",
    promote: "升級", demote: "取消權限", already: "已是客服", admin: "管理員", since: "自",
    confirm: (n: string) => `取消 ${n} 的客服權限？其會立即登出客服台。`, failed: "操作失敗：",
    noPin: "提示：此人需在趙喜 App（我的 → 安全與 PIN）中設定 6 位 PIN 才能登入。",
  },
} as const;

const pick = (locale: string) => copy[(locale as Locale) in copy ? (locale as Locale) : "vi-VN"];
export const agentsButtonLabel = (locale: string) => pick(locale).button;

async function api<T>(init?: RequestInit & { query?: string }): Promise<T> {
  const response = await fetch(`/api/support-agents${init?.query || ""}`, { cache: "no-store", ...init });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.ok) throw new Error(json?.error?.code || `HTTP_${response.status}`);
  return json.data as T;
}
const body = (method: string, userId: string): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify({ userId }) });
const contact = (p: Person) => [p.phone, p.email, p.username ? `@${p.username}` : null].filter(Boolean).join(" · ");

export default function SupportAgentsPanel({ onChanged }: { onChanged?: () => void }) {
  const { locale } = useZhaoXiLocale();
  const t = pick(locale);
  const [agents, setAgents] = useState<Agent[] | null>(null);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Result[] | null>(null);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      setAgents((await api<{ agents: Agent[] }>()).agents);
    } catch (e) {
      setNotice(t.failed + (e instanceof Error ? e.message : ""));
    }
  }, [t]);
  useEffect(() => { void load(); }, [load]);

  // Search as the admin types (debounced).
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setResults(null); return; }
    const timer = setTimeout(() => {
      api<{ results: Result[] }>({ query: `?q=${encodeURIComponent(term)}` }).then((d) => setResults(d.results)).catch(() => setResults([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [q]);

  async function change(method: "POST" | "DELETE", person: Person) {
    if (method === "DELETE" && !window.confirm(t.confirm(person.name))) return;
    setBusy(person.id);
    setNotice("");
    try {
      const data = await api<{ agents: Agent[] }>(body(method, person.id));
      setAgents(data.agents);
      setResults((rows) => rows?.map((r) => (r.id === person.id ? { ...r, isAgent: method === "POST" } : r)) || null);
      if (method === "POST") setNotice(t.noPin);
      onChanged?.();
    } catch (e) {
      setNotice(t.failed + (e instanceof Error ? e.message : ""));
    } finally {
      setBusy("");
    }
  }

  return (
    <section style={card}>
      <h3 style={{ margin: "0 0 4px", fontSize: 17 }}>{t.title}</h3>
      <p style={{ margin: "0 0 12px", color: "#64748b", fontSize: 13, lineHeight: 1.5 }}>{t.hint}</p>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.search} aria-label={t.search} style={input} />
      {results && (
        <ul style={list}>
          {results.length === 0 && <li style={{ ...row, color: "#64748b" }}>{t.none}</li>}
          {results.map((r) => (
            <li key={r.id} style={row}>
              <span style={{ minWidth: 0 }}>
                <b>{r.name}</b> {r.isAdmin && <span style={tag}>{t.admin}</span>}
                <br /><small style={{ color: "#64748b" }}>{contact(r)}</small>
              </span>
              {r.isAgent
                ? <span style={{ ...tag, background: "#dcfce7", color: "#166534" }}>{t.already}</span>
                : <button type="button" style={primary} disabled={busy === r.id} onClick={() => void change("POST", r)}>{t.promote}</button>}
            </li>
          ))}
        </ul>
      )}
      {notice && <div role="status" style={{ marginTop: 10, padding: 10, borderRadius: 12, background: "#f1f5f9", color: "#334155", fontSize: 13 }}>{notice}</div>}
      <ul style={{ ...list, marginTop: 14 }}>
        {agents && agents.length === 0 && <li style={{ ...row, color: "#64748b" }}>{t.empty}</li>}
        {agents?.map((a) => (
          <li key={a.id} style={row}>
            <span style={{ minWidth: 0 }}>
              <b>{a.name}</b>
              <br /><small style={{ color: "#64748b" }}>{[contact(a), `${t.since} ${new Date(a.since).toLocaleDateString()}`].filter(Boolean).join(" · ")}</small>
            </span>
            <button type="button" style={danger} disabled={busy === a.id} onClick={() => void change("DELETE", a)}>{t.demote}</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const card: CSSProperties = { background: "#fff", borderRadius: 20, boxShadow: "0 10px 30px rgba(15,23,42,.07)", padding: 16 };
const input: CSSProperties = { width: "100%", boxSizing: "border-box", padding: "10px 12px", borderRadius: 12, border: "1px solid #dbe4df", background: "#fff", fontSize: 14 };
const list: CSSProperties = { listStyle: "none", margin: "8px 0 0", padding: 0, display: "grid", gap: 6 };
const row: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "8px 10px", borderRadius: 12, background: "#f8fafc" };
const tag: CSSProperties = { display: "inline-flex", padding: "2px 8px", borderRadius: 8, background: "#e0e7ff", color: "#3730a3", fontSize: 12, fontWeight: 700, whiteSpace: "nowrap" };
const primary: CSSProperties = { border: 0, borderRadius: 10, padding: "7px 12px", background: "#07b95f", color: "#fff", fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" };
const danger: CSSProperties = { border: "1px solid #fecaca", borderRadius: 10, padding: "7px 12px", background: "#fff", color: "#b91c1c", fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" };
