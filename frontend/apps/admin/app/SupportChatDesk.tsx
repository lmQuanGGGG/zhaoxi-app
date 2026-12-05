"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { statusLabels, useZhaoXiLocale } from "@zhaoxi/i18n";
import { Art3D } from "@zhaoxi/ui";
import { Badge, Button, Drawer, DrawerSection, Field, FilterSelect, FormGrid, InlineStatus, Mark, PageHeader } from "./_components/panel-kit";

// Staff side of the "Hỗ trợ ZhaoXi" chat: inbox, conversation, reply with photos, assign, close/reopen,
// the Zalo fallback settings, and alerts (sound + tab title + browser notifications).
// Talks to the backend through /api/support-chat/* (proxied to /api/admin-support-chat/*).

type Locale = "zh-CN" | "zh-TW" | "vi-VN" | "en-US";
type Filter = "active" | "waiting" | "mine" | "unassigned" | "resolved" | "all";
type Attachment = { id: string; url: string; mimeType: string; width: number | null; height: number | null };
type Message = {
  id: string; senderRole: "customer" | "admin" | "system"; kind: string; body: string; createdAt: string; clientMessageId: string | null;
  status: "sent" | "seen"; senderName: string | null; attachments: Attachment[]; zalo: { display: string; url: string; minutes: number } | null;
  pending?: boolean; failed?: boolean;
};
type Thread = {
  id: string; subject: string; topic: string; status: string; priority: string;
  request: { id: string; requestCode: string; title: string | null; status: string } | null;
  assignedAgent: { id: string; name: string } | null; customer?: { id: string; name: string; phone: string };
  lastMessage: string; lastSenderRole: string | null; lastMessageAt: string; createdAt: string; unreadCount: number;
  awaitingReplySince: string | null; zaloFallbackSentAt: string | null; zaloFallbackDueAt: string | null;
};
type Settings = { chatEnabled: boolean; zaloFallbackEnabled: boolean; zaloFallbackPhone: string; zaloFallbackMinutes: number };
type Inbox = { me: string; threads: Thread[]; agents: { id: string; name: string }[]; summary: Record<string, number>; settings: Settings };
type Detail = { thread: Thread; messages: Message[]; recentOrders: { id: string; requestCode: string; title: string | null; status: string }[] };

const copy = {
  "vi-VN": {
    emergency: "Khẩn cấp", chatOnShort: "Chat đang bật", chatOffShort: "Chat đang tắt", off: "tắt", title: "Chat hỗ trợ khách hàng", hint: "Tin nhắn từ mini app Hỗ trợ ZhaoXi. Khách chờ quá thời gian cấu hình sẽ tự nhận số Zalo để liên hệ trực tiếp.",
    filters: { active: "Đang mở", waiting: "Chờ trả lời", mine: "Của tôi", unassigned: "Chưa nhận", resolved: "Đã đóng", all: "Tất cả" },
    back: "Danh sách", search: "Tìm khách, SĐT, chủ đề…", empty: "Chưa có cuộc trò chuyện", pick: "Chọn một cuộc trò chuyện để trả lời",
    reply: "Nhập câu trả lời…", send: "Gửi", photo: "Ảnh", assign: "Người phụ trách", nobody: "— Chưa ai nhận —", me: "Nhận về tôi",
    close: "Đóng", reopen: "Mở lại", closed: "Đã đóng", waitingFor: (m: string) => `Khách chờ ${m}`, zaloAt: (t: string) => `Gửi Zalo lúc ${t}`, zaloSent: "Đã gửi Zalo",
    seen: "Đã xem", sent: "Đã gửi", sending: "Đang gửi…", failed: "Lỗi — bấm để gửi lại", order: "Đơn", orders: "Đơn gần đây", system: "Hệ thống",
    settings: "Cấu hình hỗ trợ", chatOn: "Bật chat hỗ trợ trong app", zaloOn: "Tự gửi số Zalo khi chưa ai trả lời", phone: "Số Zalo", minutes: "Chờ bao nhiêu phút",
    save: "Lưu cấu hình", saved: "Đã lưu", invalidPhone: "Số Zalo không hợp lệ (VD: 0961 499 943)",
    pushOn: "Bật thông báo trình duyệt", pushReady: "Đã bật thông báo", pushDenied: "Trình duyệt đang chặn thông báo", pushLocal: "Chỉ báo khi tab này đang mở",
    newMessage: "Tin nhắn hỗ trợ mới", actionFailed: "Không thực hiện được, thử lại sau.", saveFailed: "Không lưu được, thử lại sau.", title2: "Hỗ trợ", photoOnly: "[Ảnh]", tooBig: "Ảnh tối đa 2 MB", error: "Không tải được, đang thử lại…",
  },
  "en-US": {
    emergency: "Emergency", chatOnShort: "Chat on", chatOffShort: "Chat off", off: "off", title: "Customer support chat", hint: "Messages from the ZhaoXi Support mini app. Customers waiting longer than the set time automatically get the Zalo number.",
    filters: { active: "Open", waiting: "Waiting", mine: "Mine", unassigned: "Unassigned", resolved: "Closed", all: "All" },
    back: "All chats", search: "Search customer, phone, subject…", empty: "No conversations", pick: "Pick a conversation to reply",
    reply: "Type a reply…", send: "Send", photo: "Photo", assign: "Assignee", nobody: "— Unassigned —", me: "Assign to me",
    close: "Close", reopen: "Reopen", closed: "Closed", waitingFor: (m: string) => `Waiting ${m}`, zaloAt: (t: string) => `Zalo at ${t}`, zaloSent: "Zalo sent",
    seen: "Seen", sent: "Sent", sending: "Sending…", failed: "Failed — click to retry", order: "Order", orders: "Recent orders", system: "System",
    settings: "Support settings", chatOn: "Enable in-app support chat", zaloOn: "Send the Zalo number when nobody replies", phone: "Zalo number", minutes: "Minutes to wait",
    save: "Save settings", saved: "Saved", invalidPhone: "Invalid Zalo number (e.g. 0961 499 943)",
    pushOn: "Enable browser notifications", pushReady: "Notifications on", pushDenied: "Notifications are blocked", pushLocal: "Alerts only while this tab is open",
    newMessage: "New support message", actionFailed: "That did not work, try again later.", saveFailed: "Could not save, try again later.", title2: "Support", photoOnly: "[Photo]", tooBig: "Photos up to 2 MB", error: "Could not load, retrying…",
  },
  "zh-CN": {
    emergency: "紧急", chatOnShort: "聊天已开启", chatOffShort: "聊天已关闭", off: "关闭", title: "客户支持聊天", hint: "来自赵喜支持小程序的消息。客户等待超过设定时间会自动收到 Zalo 号码。",
    filters: { active: "进行中", waiting: "待回复", mine: "我的", unassigned: "未分配", resolved: "已关闭", all: "全部" },
    back: "会话列表", search: "搜索客户、电话、主题…", empty: "暂无会话", pick: "选择一个会话进行回复",
    reply: "输入回复…", send: "发送", photo: "图片", assign: "负责人", nobody: "— 未分配 —", me: "分配给我",
    close: "关闭", reopen: "重新打开", closed: "已关闭", waitingFor: (m: string) => `已等待 ${m}`, zaloAt: (t: string) => `${t} 发送 Zalo`, zaloSent: "已发送 Zalo",
    seen: "已读", sent: "已发送", sending: "发送中…", failed: "失败 — 点击重试", order: "订单", orders: "最近订单", system: "系统",
    settings: "支持设置", chatOn: "启用应用内支持聊天", zaloOn: "无人回复时发送 Zalo 号码", phone: "Zalo 号码", minutes: "等待分钟数",
    save: "保存设置", saved: "已保存", invalidPhone: "Zalo 号码无效（如 0961 499 943）",
    pushOn: "开启浏览器通知", pushReady: "通知已开启", pushDenied: "浏览器已阻止通知", pushLocal: "仅在此标签页打开时提醒",
    newMessage: "新的支持消息", actionFailed: "操作失败，请稍后重试。", saveFailed: "保存失败，请稍后重试。", title2: "客服", photoOnly: "[图片]", tooBig: "图片最大 2 MB", error: "加载失败，正在重试…",
  },
  "zh-TW": {
    emergency: "緊急", chatOnShort: "聊天已開啟", chatOffShort: "聊天已關閉", off: "關閉", title: "客戶支援聊天", hint: "來自趙喜支援小程式的訊息。客戶等待超過設定時間會自動收到 Zalo 號碼。",
    filters: { active: "進行中", waiting: "待回覆", mine: "我的", unassigned: "未指派", resolved: "已關閉", all: "全部" },
    back: "對話列表", search: "搜尋客戶、電話、主題…", empty: "暫無對話", pick: "選擇一個對話進行回覆",
    reply: "輸入回覆…", send: "傳送", photo: "圖片", assign: "負責人", nobody: "— 未指派 —", me: "指派給我",
    close: "關閉", reopen: "重新開啟", closed: "已關閉", waitingFor: (m: string) => `已等待 ${m}`, zaloAt: (t: string) => `${t} 傳送 Zalo`, zaloSent: "已傳送 Zalo",
    seen: "已讀", sent: "已傳送", sending: "傳送中…", failed: "失敗 — 點擊重試", order: "訂單", orders: "最近訂單", system: "系統",
    settings: "支援設定", chatOn: "啟用應用內支援聊天", zaloOn: "無人回覆時傳送 Zalo 號碼", phone: "Zalo 號碼", minutes: "等待分鐘數",
    save: "儲存設定", saved: "已儲存", invalidPhone: "Zalo 號碼無效（如 0961 499 943）",
    pushOn: "開啟瀏覽器通知", pushReady: "通知已開啟", pushDenied: "瀏覽器已封鎖通知", pushLocal: "僅在此分頁開啟時提醒",
    newMessage: "新的支援訊息", actionFailed: "操作失敗，請稍後重試。", saveFailed: "儲存失敗，請稍後重試。", title2: "客服", photoOnly: "[圖片]", tooBig: "圖片最大 2 MB", error: "載入失敗，正在重試…",
  },
} as const;

const API = "/api/support-chat";
const photoUrl = (url: string) => url.replace(/^\/api\/admin-support-chat\//, "/api/support-chat/");
const clientId = () => `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API}${path}`, { cache: "no-store", ...init });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.ok) throw new Error(json?.error?.code || `HTTP_${response.status}`);
  return json.data as T;
}
const jsonInit = (method: string, body: unknown): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

function ago(iso: string | null, now: number) {
  if (!iso) return "";
  const minutes = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  return minutes < 60 ? `${minutes}′` : minutes < 1440 ? `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}` : `${Math.floor(minutes / 1440)}d`;
}
const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function beep() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(1320, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
    osc.onended = () => void ctx.close();
  } catch {}
}

function base64Key(value: string) {
  const padded = (value + "=".repeat((4 - (value.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

export default function SupportChatDesk() {
  const { locale } = useZhaoXiLocale();
  const t = copy[(locale as Locale) in copy ? (locale as Locale) : "vi-VN"];
  const [filter, setFilter] = useState<Filter>("active");
  const [q, setQ] = useState("");
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [inboxError, setInboxError] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [outbox, setOutbox] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [photos, setPhotos] = useState<{ id: string; preview: string }[]>([]);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [push, setPush] = useState<"off" | "on" | "denied" | "local">("off");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const seenRef = useRef<Map<string, string> | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const deskRef = useRef<HTMLDivElement>(null);
  const fitDesk = useRef<(() => void) | null>(null);
  // The desk fills exactly what is left of the screen below the header, so the reply box never drops below the fold.
  useEffect(() => {
    const desk = deskRef.current;
    if (!desk) return;
    const fit = () => {
      // Space the layout keeps under the desk: padding, margins and borders of every ancestor (bigger on phones, for the bottom bar).
      let below = 0;
      for (let el = desk.parentElement; el; el = el.parentElement) {
        const cs = getComputedStyle(el);
        below += (parseFloat(cs.paddingBottom) || 0) + (parseFloat(cs.marginBottom) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
      }
      desk.style.setProperty("--desk-top", `${Math.round(desk.getBoundingClientRect().top + window.scrollY)}px`);
      desk.style.setProperty("--desk-bottom", `${Math.max(12, Math.round(below))}px`);
    };
    fitDesk.current = fit;
    fit();
    const watch = new ResizeObserver(fit);
    if (desk.parentElement) watch.observe(desk.parentElement);
    void document.fonts?.ready.then(fit);
    window.addEventListener("resize", fit);
    return () => { fitDesk.current = null; watch.disconnect(); window.removeEventListener("resize", fit); };
  }, []);
  // The header above the desk grows once counts load (unread badge), so measure again after every render.
  useEffect(() => { fitDesk.current?.(); });
  const fileRef = useRef<HTMLInputElement>(null);
  const baseTitle = useRef("");
  const selectedRef = useRef<string | null>(null);
  const pushRef = useRef(push);
  useEffect(() => { selectedRef.current = selected; }, [selected]);
  useEffect(() => { pushRef.current = push; }, [push]);

  // Deep link from a browser notification: /support-chat?thread=<id>
  useEffect(() => {
    const thread = new URLSearchParams(window.location.search).get("thread");
    if (thread) setSelected(thread);
    baseTitle.current = document.title.replace(/^\(\d+\)\s*/, "");
    if ("Notification" in window && Notification.permission === "denied") setPush("denied");
    navigator.serviceWorker?.getRegistration("/support-chat-sw.js").then((reg) => reg?.pushManager.getSubscription()).then((sub) => { if (sub) setPush("on"); }).catch(() => {});
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(tick);
  }, []);

  const loadInbox = useCallback(async () => {
    try {
      const data = await call<Inbox>(`?filter=${filter}&q=${encodeURIComponent(q.trim())}`);
      setInbox(data);
      setInboxError(false);
      // Alert on customer messages that arrived since the last poll (not on the first load).
      const latest = new Map(data.threads.map((th) => [th.id, `${th.lastMessageAt}|${th.lastSenderRole}`]));
      const previous = seenRef.current;
      if (previous) {
        const fresh = data.threads.filter((th) => th.lastSenderRole === "customer" && previous.get(th.id) !== latest.get(th.id) && th.id !== (document.hidden ? "" : selectedRef.current));
        if (fresh.length) {
          beep();
          if (document.hidden && pushRef.current !== "on" && "Notification" in window && Notification.permission === "granted") {
            const th = fresh[0];
            const reg = await navigator.serviceWorker?.getRegistration("/support-chat-sw.js").catch(() => undefined);
            reg?.active?.postMessage({ type: "ZX_SUPPORT_ALERT", alert: { title: `💬 ${th.customer?.name || t.newMessage}`, body: th.lastMessage || t.photoOnly, url: `/support-chat?thread=${th.id}`, tag: `zhaoxi-support-${th.id}` } });
          }
        }
      }
      seenRef.current = new Map([...(previous || []), ...latest]);
    } catch {
      setInboxError(true);
    }
  }, [filter, q, t]);

  useEffect(() => {
    const first = setTimeout(loadInbox, q ? 300 : 0);
    const timer = setInterval(() => void loadInbox(), 5_000);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [loadInbox, q]);

  const loadThread = useCallback(async (id: string, peek = false) => {
    try {
      const data = await call<Detail>(`/${encodeURIComponent(id)}${peek || document.hidden ? "?peek=1" : ""}`);
      if (selectedRef.current !== id) return;
      setDetail(data);
      setOutbox((items) => items.filter((m) => !data.messages.some((x) => x.clientMessageId && x.clientMessageId === m.clientMessageId)));
    } catch {}
  }, []);

  useEffect(() => {
    setDetail(null);
    setOutbox([]);
    setPhotos([]);
    setNotice("");
    if (!selected) return;
    if (window.location.pathname === "/support-chat") window.history.replaceState(null, "", `/support-chat?thread=${selected}`);
    void loadThread(selected);
    const timer = setInterval(() => void loadThread(selected), 3_000);
    const onFocus = () => void loadThread(selected);
    window.addEventListener("focus", onFocus);
    return () => { clearInterval(timer); window.removeEventListener("focus", onFocus); };
  }, [selected, loadThread]);

  // Unread customer messages in the tab title, e.g. "(3) ZhaoXi Admin".
  const unread = inbox?.summary.unread || 0;
  useEffect(() => {
    document.title = unread ? `(${unread}) ${baseTitle.current}` : baseTitle.current;
    return () => { document.title = baseTitle.current; };
  }, [unread]);

  const messages = useMemo(() => [...(detail?.messages || []), ...outbox], [detail, outbox]);
  const lastMineId = useMemo(() => [...messages].reverse().find((m) => m.senderRole === "admin")?.id ?? null, [messages]);
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, selected]);

  async function send(retry?: Message) {
    if (!selected) return;
    const body = retry ? retry.body : draft.trim();
    const attachmentIds = retry ? retry.attachments.map((a) => a.id) : photos.map((p) => p.id);
    if (!body && !attachmentIds.length) return;
    const pending: Message = retry ? { ...retry, failed: false } : {
      id: clientId(), clientMessageId: clientId(), senderRole: "admin", kind: attachmentIds.length && !body ? "photo" : "text", body, createdAt: new Date().toISOString(),
      status: "sent", senderName: null, zalo: null, pending: true,
      attachments: photos.map((p) => ({ id: p.id, url: p.preview, mimeType: "image/jpeg", width: null, height: null })),
    };
    setOutbox((items) => [...items.filter((m) => m.id !== pending.id), pending]);
    if (!retry) { setDraft(""); setPhotos([]); }
    try {
      await call(`/${encodeURIComponent(selected)}`, jsonInit("POST", { message: body, attachmentIds, clientMessageId: pending.clientMessageId }));
      await Promise.all([loadThread(selected), loadInbox()]);
    } catch {
      setOutbox((items) => items.map((m) => (m.id === pending.id ? { ...m, failed: true } : m)));
      setNotice(t.actionFailed);
    }
  }

  async function addPhoto(file: File | undefined) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { setNotice(t.tooBig); return; }
    const form = new FormData();
    form.append("file", file);
    setBusy("photo");
    try {
      const data = await call<{ id: string }>("/attachments", { method: "POST", body: form });
      setPhotos((items) => [...items, { id: data.id, preview: URL.createObjectURL(file) }]);
    } catch {
      setNotice(t.actionFailed);
    } finally {
      setBusy("");
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function act(body: Record<string, unknown>) {
    if (!selected) return;
    setBusy(String(body.action));
    try {
      await call(`/${encodeURIComponent(selected)}`, jsonInit("PATCH", body));
      await Promise.all([loadThread(selected, true), loadInbox()]);
    } catch {
      setNotice(t.actionFailed);
    } finally {
      setBusy("");
    }
  }

  async function enablePush() {
    if (!("Notification" in window) || !("serviceWorker" in navigator)) return;
    const permission = await Notification.requestPermission();
    if (permission !== "granted") { setPush("denied"); return; }
    try {
      const registration = await navigator.serviceWorker.register("/support-chat-sw.js");
      await navigator.serviceWorker.ready;
      const { publicKey } = await call<{ publicKey: string | null }>("/push");
      if (!publicKey || !("PushManager" in window)) { setPush("local"); return; }
      const subscription = (await registration.pushManager.getSubscription()) || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64Key(publicKey) });
      await call("/push", jsonInit("POST", { subscription: subscription.toJSON() }));
      setPush("on");
    } catch {
      setPush("local");
    }
  }

  const me = inbox?.me || null;
  const thread = detail?.thread || inbox?.threads.find((th) => th.id === selected) || null;
  const filters = Object.keys(t.filters) as Filter[];

  return (
    <section className="zx-support-page" style={{ display: "grid", gap: 14 }}>
      <PageHeader
        icon="help"
        title={<>{t.title2}{unread > 0 && <> <Badge tone="red">{unread}</Badge></>}</>}
        aside={
          <>
            {/* Icons only: the full wording sits in each button's tooltip, the page stays one screen of chat. */}
            {push !== "on" && (
              <Button tone="quiet" onClick={enablePush} disabled={push === "denied"} title={push === "denied" ? t.pushDenied : push === "local" ? t.pushLocal : t.pushOn} aria-label={t.pushOn}>
                <Art3D kind={push === "denied" ? "cancel" : "notifications"} size={18} />
              </Button>
            )}
            {inbox && (
              <Button
                tone="secondary"
                onClick={() => setSettingsOpen(true)}
                title={`${t.settings} · ${inbox.settings.chatEnabled ? t.chatOnShort : t.chatOffShort} · Zalo ${inbox.settings.zaloFallbackEnabled ? `${inbox.settings.zaloFallbackMinutes}′` : t.off}`}
                aria-label={t.settings}
              >
                <Art3D kind="gear" size={16} />
                <Badge tone={inbox.settings.chatEnabled ? "green" : "red"}>{inbox.settings.chatEnabled ? t.chatOnShort : t.chatOffShort}</Badge>
              </Button>
            )}
          </>
        }
      />

      {inbox && <SettingsCard open={settingsOpen} onClose={() => setSettingsOpen(false)} initial={inbox.settings} t={t} onSaved={loadInbox} />}

      {/* List and conversation side by side; on a phone one at a time (see .zx-support-desk). */}
      <div ref={deskRef} className="zx-support-desk" data-open={selected ? "true" : "false"}>
        <aside style={{ ...card, display: "grid", gridTemplateRows: "auto 1fr", gridTemplateColumns: "minmax(0, 1fr)", gap: 10, padding: 12, minHeight: 0 }}>
          {/* Six statuses do not fit as tabs in this column, so they sit in one select beside the search, with counts. */}
          <div className="zx-support-search">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.search} style={input} />
            <FilterSelect
              label={t.title}
              value={filter}
              onChange={setFilter}
              options={filters.map((key) => {
                const count = key === "all" || key === "resolved" ? 0 : inbox?.summary[key] || 0;
                return { value: key, label: count ? `${t.filters[key]} (${count})` : t.filters[key] };
              })}
            />
          </div>
          <div style={{ overflowY: "auto", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", alignContent: "start", gridAutoRows: "max-content", gap: 2, minHeight: 0, margin: "0 -4px", padding: "0 4px" }}>
            {inboxError && <small style={{ color: "#b45309" }}>{t.error}</small>}
            {inbox && !inbox.threads.length && <p style={{ color: "#94a3b8", textAlign: "center" }}>{t.empty}</p>}
            {inbox?.threads.map((th) => (
              <button key={th.id} onClick={() => setSelected(th.id)} title={th.subject} className="zx-support-row" style={{ ...row, ...(selected === th.id ? rowActive : {}) }}>
                <span style={avatar(th.topic === "emergency")}>{initialOf(who(th))}</span>
                <span style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 3, minWidth: 0 }}>
                  <span style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                    <b style={{ ...ellipsis, flex: 1, fontSize: 15 }}>{who(th)}</b>
                    <small style={{ color: "#94a3b8", flexShrink: 0, fontSize: 12 }}>{ago(th.lastMessageAt, now)}</small>
                  </span>
                  <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ ...ellipsis, flex: 1, fontSize: 13.5, color: th.unreadCount ? "#0f172a" : "#64748b", fontWeight: th.unreadCount ? 700 : 400 }}>{th.lastMessage || t.photoOnly}</span>
                    {th.unreadCount > 0 && <span style={pill("#ef4444")}>{th.unreadCount}</span>}
                  </span>
                  {(th.topic === "emergency" || th.status === "resolved" || (th.awaitingReplySince && th.status !== "resolved") || th.assignedAgent) && (
                    <span style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 2 }}>
                      {th.topic === "emergency" && <span style={tag("#fee2e2", "#b91c1c")}>{t.emergency}</span>}
                      {th.status === "resolved" && <span style={tag("#f1f5f9", "#475569")}>{t.closed}</span>}
                      {th.awaitingReplySince && th.status !== "resolved" && <span style={tag("#fef3c7", "#92400e")}>{t.waitingFor(ago(th.awaitingReplySince, now))}</span>}
                      {th.assignedAgent && <span style={tag("#f1f5f9", "#475569")}>{th.assignedAgent.name}</span>}
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>
        </aside>

        <article style={{ ...card, display: "grid", gridTemplateRows: "auto 1fr auto", minHeight: 0, overflow: "hidden" }}>
          {!thread ? (
            <div style={{ gridRow: "1 / 4", display: "grid", placeItems: "center", color: "#94a3b8", padding: 40 }}>{t.pick}</div>
          ) : (
            <>
              <div style={{ padding: "12px 16px", borderBottom: "1px solid #eef2f0", display: "grid", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                  <div style={{ minWidth: 0 }}>
                    <button type="button" className="zx-support-back" onClick={() => setSelected(null)}>‹ {t.back}</button>
                    <b style={{ fontSize: 17 }}>{thread.customer?.name}</b>
                    {thread.customer?.phone && <a href={`tel:${thread.customer.phone}`} style={{ marginLeft: 8, color: "#64748b" }}>{thread.customer.phone}</a>}
                    <div style={{ ...ellipsis, color: "#475569", fontSize: 13 }}>{thread.subject}</div>
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                    <select aria-label={t.assign} value={thread.assignedAgent?.id || ""} onChange={(e) => act({ action: "assign", agentUserId: e.target.value || null })} disabled={!!busy} style={{ ...input, width: "auto" }}>
                      <option value="">{t.nobody}</option>
                      {inbox?.agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                    {me && thread.assignedAgent?.id !== me && <button onClick={() => act({ action: "assign", agentUserId: me })} disabled={!!busy} style={ghost}>{t.me}</button>}
                    {thread.status === "resolved"
                      ? <button onClick={() => act({ action: "reopen" })} disabled={!!busy} style={ghost}>↺ {t.reopen}</button>
                      : <button onClick={() => act({ action: "close" })} disabled={!!busy} style={ghost}><Mark kind="check" />{t.close}</button>}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {thread.request && <span style={tag("#f1f5f9", "#334155")}>{t.order} #{thread.request.requestCode} · {statusLabels[locale][thread.request.status] ?? ""}</span>}
                  {thread.awaitingReplySince && thread.status !== "resolved" && <span style={tag("#fef3c7", "#92400e")}><Mark kind="hourglass" size={12} />{t.waitingFor(ago(thread.awaitingReplySince, now))}</span>}
                  {thread.zaloFallbackSentAt ? <span style={tag("#dbeafe", "#1d4ed8")}>{t.zaloSent} · {clock(thread.zaloFallbackSentAt)}</span>
                    : thread.zaloFallbackDueAt && <span style={tag("#fff7ed", "#9a3412")}>{t.zaloAt(clock(thread.zaloFallbackDueAt))}</span>}
                </div>
              </div>

              <div ref={listRef} style={{ overflowY: "auto", padding: 16, display: "grid", alignContent: "start", gridAutoRows: "max-content", gap: 4, background: "linear-gradient(180deg,#f8fbf9,#f3f7f5)", minHeight: 0 }}>
                {messages.map((m, i) => {
                  const prev = messages[i - 1];
                  const next = messages[i + 1];
                  const sameRun = (a?: Message, b?: Message) => !!a && !!b && a.senderRole === b.senderRole && a.senderName === b.senderName && Math.abs(new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) < 5 * 60_000;
                  return <Bubble key={m.id} m={m} t={t} first={!sameRun(prev, m)} last={!sameRun(m, next)} latestMine={m.id === lastMineId} onRetry={() => send(m)} />;
                })}
              </div>

              <div style={{ padding: 12, borderTop: "1px solid #eef2f0", display: "grid", gap: 8 }}>
                {notice && <small style={{ color: "#b91c1c" }}>{notice}</small>}
                {!!photos.length && (
                  <div style={{ display: "flex", gap: 6 }}>
                    {photos.map((p) => (
                      <span key={p.id} style={{ position: "relative" }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.preview} alt="" style={{ width: 56, height: 56, objectFit: "cover", borderRadius: 10 }} />
                        <button onClick={() => setPhotos((items) => items.filter((x) => x.id !== p.id))} style={{ position: "absolute", top: -6, right: -6, border: 0, borderRadius: 99, width: 20, height: 20, background: "#0f172a", color: "#fff", cursor: "pointer" }}>×</button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="zx-support-composer">
                  <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => addPhoto(e.target.files?.[0])} />
                  <button onClick={() => fileRef.current?.click()} disabled={busy === "photo" || photos.length >= 4} style={ghost} title={t.photo} aria-label={t.photo}><Art3D kind="camera" size={22} /></button>
                  <textarea
                    value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t.reply} rows={2} maxLength={4000}
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }}
                    style={{ ...input, resize: "vertical", minHeight: 44, fontFamily: "inherit" }}
                  />
                  <button onClick={() => send()} disabled={!draft.trim() && !photos.length} style={primary}>{t.send}</button>
                </div>
              </div>
            </>
          )}
        </article>
      </div>
    </section>
  );
}

type Copy = (typeof copy)[Locale];

function Bubble({ m, t, first, last, latestMine, onRetry }: { m: Message; t: Copy; first: boolean; last: boolean; latestMine: boolean; onRetry: () => void }) {
  if (m.senderRole === "system") {
    return (
      <div style={{ justifySelf: "center", maxWidth: "85%", textAlign: "center", padding: "8px 12px", borderRadius: 14, background: m.zalo ? "#e0f2fe" : "#eef2f0", color: "#334155", fontSize: 13 }}>
        <div style={{ whiteSpace: "pre-wrap" }}>{m.body}</div>
        {m.zalo && <a href={m.zalo.url} target="_blank" rel="noreferrer" style={{ fontWeight: 700, color: "#0068ff" }}>Zalo {m.zalo.display}</a>}
        <div style={{ color: "#94a3b8", fontSize: 13, marginTop: 2 }}>{t.system} · {clock(m.createdAt)}</div>
      </div>
    );
  }
  const mine = m.senderRole === "admin";
  return (
    <div style={{ justifySelf: mine ? "end" : "start", maxWidth: "72%", display: "grid", gap: 3, justifyItems: mine ? "end" : "start" }}>
      {mine && first && m.senderName && <small style={{ color: "#94a3b8" }}>{m.senderName}</small>}
      <div style={{ padding: "9px 12px", borderRadius: 16, borderBottomRightRadius: mine ? 4 : 16, borderBottomLeftRadius: mine ? 16 : 4, background: mine ? "#07c160" : "#fff", color: mine ? "#fff" : "#0f172a", boxShadow: "0 4px 14px rgba(15,23,42,.06)", opacity: m.pending && !m.failed ? 0.7 : 1 }}>
        {!!m.attachments.length && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: m.body ? 6 : 0 }}>
            {m.attachments.map((a) => (
              <a key={a.id} href={photoUrl(a.url)} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoUrl(a.url)} alt="" loading="lazy" style={{ maxWidth: 220, maxHeight: 220, borderRadius: 10, display: "block", objectFit: "cover" }} />
              </a>
            ))}
          </div>
        )}
        {m.body && <div style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{m.body}</div>}
      </div>
      {(last || m.failed || m.pending) && (
        <small style={{ color: m.failed ? "#b91c1c" : "#94a3b8", cursor: m.failed ? "pointer" : undefined }} onClick={m.failed ? onRetry : undefined}>
          {clock(m.createdAt)}{mine && (m.failed || m.pending || latestMine) ? ` · ${m.failed ? t.failed : m.pending ? t.sending : m.status === "seen" ? t.seen : t.sent}` : ""}
        </small>
      )}
    </div>
  );
}

function SettingsCard({ open, onClose, initial, t, onSaved }: { open: boolean; onClose: () => void; initial: Settings; t: Copy; onSaved: () => void }) {
  const [form, setForm] = useState<Settings>(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function save() {
    setMsg(null);
    try {
      const data = await call<Settings>("/settings", jsonInit("PATCH", { ...form, zaloFallbackMinutes: Number(form.zaloFallbackMinutes) }));
      setForm(data);
      setMsg({ ok: true, text: t.saved });
      onSaved();
    } catch (error) {
      setMsg({ ok: false, text: (error as Error).message === "ZALO_PHONE_INVALID" ? t.invalidPhone : t.saveFailed });
    }
  }
  return (
    <Drawer
      open={open}
      onClose={() => { setMsg(null); onClose(); }}
      title={t.settings}
      subtitle={t.hint}
      footer={
        <>
          {msg && <InlineStatus tone={msg.ok ? "ok" : "error"}>{msg.text}</InlineStatus>}
          <span className="zx-grow" />
          <Button tone="primary" onClick={() => void save()}>{t.save}</Button>
        </>
      }
    >
      <DrawerSection title={t.settings}>
        <label className="zx-check"><input type="checkbox" checked={form.chatEnabled} onChange={(e) => setForm((v) => ({ ...v, chatEnabled: e.target.checked }))} />{t.chatOn}</label>
        <label className="zx-check"><input type="checkbox" checked={form.zaloFallbackEnabled} onChange={(e) => setForm((v) => ({ ...v, zaloFallbackEnabled: e.target.checked }))} />{t.zaloOn}</label>
        <FormGrid>
          <Field label={t.phone}><input value={form.zaloFallbackPhone} inputMode="tel" maxLength={20} onChange={(e) => setForm((v) => ({ ...v, zaloFallbackPhone: e.target.value }))} /></Field>
          <Field label={t.minutes}><input type="number" min={1} max={1440} value={form.zaloFallbackMinutes} onChange={(e) => setForm((v) => ({ ...v, zaloFallbackMinutes: Number(e.target.value) }))} /></Field>
        </FormGrid>
      </DrawerSection>
    </Drawer>
  );
}

const card: CSSProperties = { background: "#fff", borderRadius: 20, boxShadow: "0 10px 30px rgba(15,23,42,.07)" };
const input: CSSProperties = { width: "100%", boxSizing: "border-box", padding: "10px 12px", borderRadius: 12, border: "1px solid #dbe4df", background: "#fff", fontSize: 14 };
const primary: CSSProperties = { border: 0, borderRadius: 12, padding: "11px 16px", background: "#07c160", color: "#fff", fontWeight: 800, cursor: "pointer" };
const ghost: CSSProperties = { border: "1px solid #dbe4df", borderRadius: 12, padding: "8px 12px", background: "#fff", color: "#0f172a", fontWeight: 700, cursor: "pointer" };
const row: CSSProperties = { gap: 12, alignItems: "start", minHeight: "auto", textAlign: "left", border: 0, borderRadius: 14, padding: "10px 10px", background: "transparent", boxShadow: "none", cursor: "pointer", color: "inherit", font: "inherit" };
const rowActive: CSSProperties = { background: "#ecfdf5" };
const avatar = (urgent: boolean): CSSProperties => ({ width: 40, height: 40, borderRadius: 999, display: "grid", placeItems: "center", background: urgent ? "#fee2e2" : "#e6f4ee", color: urgent ? "#b91c1c" : "#0f6b4b", fontWeight: 800, fontSize: 16 });
/** Guests all share one display name, so show their phone instead when there is one. */
const who = (th: Thread) => (th.customer?.phone && /guest/i.test(th.customer.name || "") ? th.customer.phone : th.customer?.name || "—");
const initialOf = (name: string) => (/^[\d+]/.test(name) ? "#" : name.trim().charAt(0).toUpperCase() || "?");
const ellipsis: CSSProperties = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 };
const pill = (bg: string): CSSProperties => ({ minWidth: 20, height: 20, padding: "0 6px", borderRadius: 99, background: bg, color: "#fff", fontSize: 12, fontWeight: 800, display: "inline-grid", placeItems: "center", boxSizing: "border-box" });
const tag = (bg: string, fg: string): CSSProperties => ({ display: "inline-flex", alignItems: "center", padding: "2px 8px", borderRadius: 8, background: bg, color: fg, fontSize: 13, fontWeight: 700 });
