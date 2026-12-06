"use client";
import { apiLocale, useZhaoXiAppLocale } from "@zhaoxi/i18n";
import { ZxIcon } from "@zhaoxi/ui/zx-icon";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CustomerPageHeader, CustomerShell } from "../_components/CustomerShell";
import { listTimeLabel, supportCopy } from "./copy";
import { SignInCard, SupportChat } from "./SupportChat";
import { SupportComposer } from "./SupportComposer";
import { MAX_PHOTOS, SupportApiError, newClientId, preparePhoto, supportApi, type DraftPhoto, type SupportThreadSummary } from "./support-api";
import { backendTopic, supportPageTopics, topicCopy, type SupportPageTopic } from "./topics";
import styles from "./support.module.css";

/**
 * "Hỗ trợ ZhaoXi" trên web khách: nhắn thẳng với nhân viên ZhaoXi, cùng thread với app native và
 * mini app zhaoxi.support. `/support?thread=support:<id>` mở một cuộc trò chuyện; không có thread thì
 * là màn bắt đầu + lịch sử. `?topic=` (Khẩn cấp, Thanh toán…) hiện hướng dẫn và điền sẵn câu hỏi.
 */
export default function SupportPage() {
  const q = useSearchParams();
  const thread = (q.get("thread") || "").trim();
  if (thread.startsWith("support:")) return <SupportChat key={thread} threadId={thread} />;
  return <SupportStart />;
}

function SupportStart() {
  const { locale } = useZhaoXiAppLocale();
  const t = supportCopy[locale];
  const router = useRouter();
  const q = useSearchParams();
  const raw = q.get("topic") as SupportPageTopic | null;
  const topic = raw && supportPageTopics.includes(raw) ? raw : null;
  const guide = topic ? topicCopy[locale][topic] : null;
  const query = (q.get("query") || "").trim();
  const initial = guide ? (query ? `${guide.prompt} ${query}` : guide.prompt) : query;

  const [threads, setThreads] = useState<SupportThreadSummary[] | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [listFailed, setListFailed] = useState(false);
  const [draft, setDraft] = useState(initial);
  const [drafts, setDrafts] = useState<DraftPhoto[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Đổi chủ đề/câu hỏi trên URL thì điền lại ô nhập (cập nhật trong lúc render thay vì effect).
  const [seed, setSeed] = useState(initial);
  if (seed !== initial) {
    setSeed(initial);
    setDraft(initial);
  }

  useEffect(() => {
    let alive = true;
    supportApi
      .threads(apiLocale(locale))
      .then((list) => alive && (setThreads(list), setListFailed(false)))
      .catch((e) => {
        if (!alive) return;
        if (e instanceof SupportApiError && e.status === 401) setSignedOut(true);
        else setListFailed(true);
        setThreads([]);
      });
    return () => {
      alive = false;
    };
  }, [locale]);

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

  const start = async () => {
    const message = draft.trim();
    if ((!message && !drafts.length) || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const attachmentIds: string[] = [];
      for (const photo of drafts) attachmentIds.push((await supportApi.upload(photo)).id);
      const created = await supportApi.create({
        message,
        subject: guide?.title,
        topic: topic ? backendTopic[topic] : undefined,
        attachmentIds,
        clientMessageId: newClientId(),
        locale: apiLocale(locale),
      });
      router.replace(`/support?thread=${encodeURIComponent(created.id)}`);
    } catch (e) {
      if (e instanceof SupportApiError && e.status === 401) setSignedOut(true);
      setNotice(e instanceof SupportApiError && e.code === "SUPPORT_CHAT_DISABLED" ? t.disabled : t.startFailed);
      setBusy(false);
    }
  };

  return (
    <CustomerShell>
      <CustomerPageHeader title={t.title} subtitle={t.subtitle} backHref="/messages" />
      {guide ? (
        <section className={styles.guidance}>
          <b>{guide.title}</b>
          <p>{guide.guide}</p>
        </section>
      ) : null}
      {signedOut ? (
        <SignInCard t={t} />
      ) : (
        <section className={styles.startCard}>
          <div className={styles.startHead}>
            <span className={styles.startMark} aria-hidden="true"><ZxIcon name="support" size={24} strokeWidth={2} /></span>
            <div>
              <b>{t.startTitle}</b>
              <p>{t.startHint}</p>
            </div>
          </div>
          {notice ? <button type="button" className={styles.toast} onClick={() => setNotice(null)}>{notice}</button> : null}
          <SupportComposer
            t={t}
            value={draft}
            onChange={setDraft}
            drafts={drafts}
            onAddFiles={(files) => void addFiles(files)}
            onRemoveDraft={(key) => setDrafts((list) => list.filter((photo) => photo.key !== key))}
            onSend={() => void start()}
            placeholder={t.describe}
            busy={busy}
            autoFocus={Boolean(guide)}
          />
        </section>
      )}
      {!signedOut ? (
        <section className={styles.history}>
          <h2>{t.history}</h2>
          {threads === null ? <p className={styles.muted}>{t.loading}</p> : null}
          {listFailed ? <p className={styles.muted}>{t.loadFailed}</p> : null}
          {threads && !threads.length && !listFailed ? <p className={styles.muted}>{t.historyEmpty}</p> : null}
          {threads?.map((thread) => (
            <Link key={thread.id} href={`/support?thread=${encodeURIComponent(thread.id)}`} className={styles.threadRow}>
              <span className={styles.threadMark} aria-hidden="true"><ZxIcon name="messages" size={20} strokeWidth={2} /></span>
              <span className={styles.threadText}>
                <b>{thread.title}</b>
                <small>{thread.lastMessage || "—"}</small>
              </span>
              <span className={styles.threadMeta}>
                <small>{listTimeLabel(thread.lastMessageAt, locale, t)}</small>
                {thread.unreadCount > 0 ? <em>{thread.unreadCount}</em> : thread.status === "resolved" ? <i>{t.closed}</i> : null}
              </span>
            </Link>
          ))}
        </section>
      ) : null}
    </CustomerShell>
  );
}
