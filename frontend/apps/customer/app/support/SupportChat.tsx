"use client";
import { useZhaoXiAppLocale } from "@zhaoxi/i18n";
import { ZxIcon } from "@zhaoxi/ui/zx-icon";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CustomerPageHeader, CustomerShell } from "../_components/CustomerShell";
import { clockLabel, dayKey, dayLabel, supportCopy, type SupportCopy } from "./copy";
import { SupportComposer } from "./SupportComposer";
import { MAX_PHOTOS, SupportApiError, newClientId, preparePhoto, supportApi, type DraftPhoto, type SupportMessage, type SupportThreadView } from "./support-api";
import styles from "./support.module.css";

// Gần thời gian thực như mini app: hỏi lại mỗi 4 giây khi tab đang hiện.
const POLL_MS = 4_000;
// Tin cùng người gửi cách nhau dưới 5 phút gom thành một nhóm (một chú thích tên + giờ).
const GROUP_GAP_MS = 5 * 60_000;
// Cách đáy trong khoảng này thì chat tự cuộn theo tin mới; cuộn lên xa hơn thì giữ chỗ đang đọc.
const FOLLOW_SLACK = 140;

type Local = { clientMessageId: string; body: string; photos: DraftPhoto[]; state: "pending" | "failed"; createdAt: string };
type Item = { key: string; side: string; createdAt: string; message?: SupportMessage; local?: Local };
type Row = { kind: "day"; key: string; label: string } | { kind: "item"; key: string; item: Item; first: boolean; last: boolean };

const isCustomer = (message: SupportMessage) => message.senderRole === "customer";

/** Ai gửi tin, để gom nhóm. Thẻ Zalo luôn đứng riêng. */
function sideOf(message: SupportMessage) {
  if (message.kind === "zalo_fallback") return `card:${message.id}`;
  return isCustomer(message) ? "customer" : `staff:${message.senderName ?? message.senderRole}`;
}

/** Tin theo thứ tự, chèn dải ngày khi sang ngày mới, đánh dấu tin đầu/cuối của mỗi nhóm. */
function buildRows(items: Item[], locale: Parameters<typeof dayLabel>[1], t: SupportCopy): Row[] {
  const sameGroup = (a: Item | undefined, b: Item | undefined) =>
    Boolean(a && b && a.side === b.side && dayKey(a.createdAt) === dayKey(b.createdAt) && Math.abs(Date.parse(b.createdAt) - Date.parse(a.createdAt)) < GROUP_GAP_MS);
  const rows: Row[] = [];
  items.forEach((item, index) => {
    const prev = items[index - 1];
    const next = items[index + 1];
    if (!prev || dayKey(prev.createdAt) !== dayKey(item.createdAt)) rows.push({ kind: "day", key: `day-${item.key}`, label: dayLabel(item.createdAt, locale, t) });
    rows.push({ kind: "item", key: item.key, item, first: !sameGroup(prev, item), last: !sameGroup(item, next) });
  });
  return rows;
}

const nearBottom = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - FOLLOW_SLACK;

export function SupportChat({ threadId }: { threadId: string }) {
  const { locale } = useZhaoXiAppLocale();
  const t = supportCopy[locale];
  const [view, setView] = useState<SupportThreadView | null>(null);
  const [error, setError] = useState<"auth" | "load" | null>(null);
  const [draft, setDraft] = useState("");
  const [drafts, setDrafts] = useState<DraftPhoto[]>([]);
  const [locals, setLocals] = useState<Local[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [viewer, setViewer] = useState<string | null>(null);
  // Ảnh đã tải lên của một tin đang gửi, để gửi lại chỉ tải phần còn thiếu.
  const uploaded = useRef(new Map<string, Record<string, string>>());
  const lastIncoming = useRef<string | null>(null);
  const following = useRef(true);
  const scrolledOnce = useRef(false);

  const load = useCallback(async () => {
    try {
      const next = await supportApi.thread(threadId);
      setView(next);
      setError(null);
      // Bỏ bản tạm khi server đã có tin cùng clientMessageId.
      setLocals((list) => list.filter((local) => !next.messages.some((m) => m.clientMessageId === local.clientMessageId)));
      const incoming = [...next.messages].reverse().find((m) => !isCustomer(m));
      if (incoming && incoming.id !== lastIncoming.current) {
        lastIncoming.current = incoming.id;
        void supportApi.read(threadId).catch(() => undefined);
      }
    } catch (e) {
      setError(e instanceof SupportApiError && e.status === 401 ? "auth" : "load");
    }
  }, [threadId]);

  useEffect(() => {
    // load() chỉ đặt state sau `await` (đồng bộ hoá với server), không gây render dây chuyền.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const timer = window.setInterval(() => document.visibilityState === "visible" && void load(), POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  useEffect(() => {
    const onScroll = () => {
      following.current = nearBottom();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const rows = useMemo(() => {
    if (!view) return [];
    const saved = view.messages.slice().sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    return buildRows(
      [
        ...saved.map((message): Item => ({ key: message.id, side: sideOf(message), createdAt: message.createdAt, message })),
        ...locals.map((local): Item => ({ key: local.clientMessageId, side: "customer", createdAt: local.createdAt, local })),
      ],
      locale,
      t,
    );
  }, [view, locals, locale, t]);

  // Lần đầu nhảy thẳng xuống tin mới nhất; sau đó chỉ theo tin mới khi người đọc đang ở đáy.
  useLayoutEffect(() => {
    if (!rows.length || !following.current) return;
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: scrolledOnce.current ? "smooth" : "auto" });
    scrolledOnce.current = true;
  }, [rows.length]);

  // Ô nhập cao lên (ảnh nháp, nhiều dòng) thì giữ tin cuối ngay trên nó.
  const dock = useRef<HTMLDivElement>(null);
  const hasView = Boolean(view);
  useEffect(() => {
    const el = dock.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      if (following.current) window.scrollTo({ top: document.documentElement.scrollHeight });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasView]);

  const deliver = async (local: Local) => {
    setLocals((list) => list.map((l) => (l.clientMessageId === local.clientMessageId ? { ...l, state: "pending" } : l)));
    const done = uploaded.current.get(local.clientMessageId) || {};
    uploaded.current.set(local.clientMessageId, done);
    try {
      for (const photo of local.photos) {
        if (done[photo.key]) continue;
        done[photo.key] = (await supportApi.upload(photo)).id;
      }
      await supportApi.send(threadId, { message: local.body, attachmentIds: local.photos.map((photo) => done[photo.key]), clientMessageId: local.clientMessageId });
      uploaded.current.delete(local.clientMessageId);
      await load();
    } catch (e) {
      // Ảnh đã tải mà không gắn được nữa thì lần gửi lại tải lại từ đầu.
      if (e instanceof SupportApiError && e.code.startsWith("ATTACHMENT")) uploaded.current.set(local.clientMessageId, {});
      if (e instanceof SupportApiError && e.code === "SUPPORT_CHAT_DISABLED") setNotice(t.disabled);
      setLocals((list) => list.map((l) => (l.clientMessageId === local.clientMessageId ? { ...l, state: "failed" } : l)));
    }
  };

  const send = () => {
    const body = draft.trim();
    if (!body && !drafts.length) return;
    const local: Local = { clientMessageId: newClientId(), body, photos: drafts, state: "pending", createdAt: new Date().toISOString() };
    following.current = true;
    setDraft("");
    setDrafts([]);
    setLocals((list) => [...list, local]);
    void deliver(local);
  };

  const discard = (local: Local) => {
    uploaded.current.delete(local.clientMessageId);
    local.photos.forEach((photo) => URL.revokeObjectURL(photo.url));
    setLocals((list) => list.filter((l) => l.clientMessageId !== local.clientMessageId));
  };

  const addFiles = async (files: File[]) => {
    const room = MAX_PHOTOS - drafts.length;
    if (files.length > room) setNotice(t.photoLimit);
    const picked: DraftPhoto[] = [];
    for (const file of files.slice(0, Math.max(0, room))) {
      try {
        picked.push(await preparePhoto(file));
      } catch {
        setNotice(t.photoFailed);
      }
    }
    if (picked.length) setDrafts((list) => [...list, ...picked].slice(0, MAX_PHOTOS));
  };

  const closed = view?.thread.status === "resolved";
  const lastCustomerId = view ? [...view.messages].reverse().find(isCustomer)?.id : undefined;

  return (
    <CustomerShell>
      <CustomerPageHeader title={view?.thread.title || t.title} subtitle={closed ? `${t.title} · ${t.closed}` : t.title} backHref="/support" />
      {error === "auth" ? (
        <SignInCard t={t} />
      ) : !view ? (
        <div className={styles.stateCard}>
          {error ? (
            <>
              <p>{t.loadFailed}</p>
              <button type="button" className={styles.primaryButton} onClick={() => void load()}>{t.retry}</button>
            </>
          ) : <p className={styles.muted}>{t.loading}</p>}
        </div>
      ) : (
        <section className={styles.chat}>
          <div className={styles.thread} aria-live="polite">
            {rows.map((row) => {
              if (row.kind === "day") return <div key={row.key} className={styles.dayRow}><span>{row.label}</span></div>;
              const { item, first, last } = row;
              const gap = first ? styles.groupStart : styles.groupNext;
              if (item.local) return <LocalBubble key={row.key} local={item.local} last={last} className={gap} t={t} onRetry={deliver} onDiscard={discard} />;
              return (
                <div key={row.key} className={gap}>
                  <Bubble message={item.message!} last={last} t={t} showStatus={item.message!.id === lastCustomerId} onOpenPhoto={setViewer} />
                </div>
              );
            })}
            {closed ? <p className={styles.notice}>{t.reopenHint}</p> : null}
          </div>
          <div ref={dock} className={styles.composerDock}>
            {notice ? (
              <button type="button" className={styles.toast} onClick={() => setNotice(null)}>{notice}</button>
            ) : null}
            <SupportComposer
              t={t}
              value={draft}
              onChange={setDraft}
              drafts={drafts}
              onAddFiles={(files) => void addFiles(files)}
              onRemoveDraft={(key) => setDrafts((list) => list.filter((photo) => photo.key !== key))}
              onSend={send}
              placeholder={t.message}
            />
          </div>
        </section>
      )}
      {viewer ? (
        <div className={styles.viewer} role="dialog" aria-modal="true" onClick={() => setViewer(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- ảnh riêng tư qua proxy có phiên */}
          <img src={viewer} alt="" />
          <button type="button" aria-label={t.close} onClick={() => setViewer(null)}><ZxIcon name="close" size={20} /></button>
        </div>
      ) : null}
    </CustomerShell>
  );
}

function Bubble({ message, last, t, showStatus, onOpenPhoto }: { message: SupportMessage; last: boolean; t: SupportCopy; showStatus: boolean; onOpenPhoto: (url: string) => void }) {
  const time = clockLabel(message.createdAt);
  if (message.kind === "zalo_fallback" && message.zalo) return <ZaloCard zalo={message.zalo} time={time} t={t} />;
  const mine = isCustomer(message);
  const photos = message.attachments || [];
  return (
    <div className={mine ? styles.mineWrap : styles.theirsWrap}>
      {photos.length ? (
        <div className={styles.photos}>
          {photos.map((photo) => (
            <button key={photo.id} type="button" className={styles.photo} onClick={() => onOpenPhoto(photo.url)} aria-label={t.photo}>
              {/* eslint-disable-next-line @next/next/no-img-element -- ảnh riêng tư qua proxy có phiên, không qua next/image */}
              <img src={photo.url} alt="" loading="lazy" style={photo.width && photo.height ? { aspectRatio: `${photo.width} / ${photo.height}` } : undefined} />
            </button>
          ))}
        </div>
      ) : null}
      {message.body ? <div className={`${styles.bubble} ${mine ? styles.mine : styles.theirs} ${last ? (mine ? styles.mineTail : styles.theirsTail) : ""}`}>{message.body}</div> : null}
      {mine && (last || showStatus) ? (
        <small className={styles.caption}>
          {t.you} {time}
          {showStatus ? ` · ${message.status === "seen" ? t.seen : t.sent}` : ""}
        </small>
      ) : null}
      {!mine && last ? <small className={styles.caption}>{message.senderName || t.staff} {time}</small> : null}
    </div>
  );
}

function LocalBubble({ local, last, className, t, onRetry, onDiscard }: { local: Local; last: boolean; className: string; t: SupportCopy; onRetry: (local: Local) => void; onDiscard: (local: Local) => void }) {
  const failed = local.state === "failed";
  return (
    <div className={`${className} ${styles.mineWrap} ${styles.sending}`}>
      {local.photos.length ? (
        <div className={styles.photos}>
          {local.photos.map((photo) => (
            <span key={photo.key} className={styles.photo}>
              {/* eslint-disable-next-line @next/next/no-img-element -- blob: URL của ảnh đang gửi */}
              <img src={photo.url} alt="" style={{ aspectRatio: `${photo.width} / ${photo.height}` }} />
            </span>
          ))}
        </div>
      ) : null}
      {local.body ? <div className={`${styles.bubble} ${styles.mine} ${last ? styles.mineTail : ""}`}>{local.body}</div> : null}
      {failed ? (
        <small className={`${styles.caption} ${styles.failed}`}>
          {t.failed} · <button type="button" onClick={() => onRetry(local)}>{t.resend}</button> · <button type="button" onClick={() => onDiscard(local)}>{t.discard}</button>
        </small>
      ) : (
        <small className={styles.caption}>{t.you} {t.pending}…</small>
      )}
    </div>
  );
}

function ZaloCard({ zalo, time, t }: { zalo: NonNullable<SupportMessage["zalo"]>; time: string; t: SupportCopy }) {
  return (
    <article className={styles.zaloCard}>
      <header>
        <span className={styles.zaloMark} aria-hidden="true">Zalo</span>
        <div>
          <b>{t.zaloFallbackTitle}</b>
          <small>{time}</small>
        </div>
      </header>
      <p>{t.zaloFallbackBody(zalo.display, zalo.minutes)}</p>
      <a className={styles.zaloCta} href={zalo.url} target="_blank" rel="noopener noreferrer">
        <ZxIcon name="messages" size={18} strokeWidth={2.1} />
        {t.openZalo} · {zalo.display}
      </a>
    </article>
  );
}

export function SignInCard({ t }: { t: SupportCopy }) {
  const redirect = typeof window === "undefined" ? "/support" : window.location.pathname + window.location.search;
  return (
    <div className={styles.stateCard}>
      <b>{t.signIn}</b>
      <p className={styles.muted}>{t.signInHint}</p>
      <Link className={styles.primaryButton} href={`/login?redirect=${encodeURIComponent(redirect)}`}>{t.signInButton}</Link>
    </div>
  );
}
