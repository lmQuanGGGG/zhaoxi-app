"use client";
import { ZxIcon } from "@zhaoxi/ui/zx-icon";
import { useEffect, useRef, type KeyboardEvent } from "react";
import type { SupportCopy } from "./copy";
import { MAX_PHOTOS, type DraftPhoto } from "./support-api";
import styles from "./support.module.css";

type Props = {
  t: SupportCopy;
  value: string;
  onChange: (value: string) => void;
  drafts: DraftPhoto[];
  onAddFiles: (files: File[]) => void;
  onRemoveDraft: (key: string) => void;
  onSend: () => void;
  placeholder: string;
  busy?: boolean;
  autoFocus?: boolean;
};

/**
 * Ô nhập như chat native và mini app: một viên thuốc trắng bóng mềm, nút ảnh bên trái,
 * nút gửi tròn xanh bên phải. Enter gửi, Shift+Enter xuống dòng.
 */
export function SupportComposer({ t, value, onChange, drafts, onAddFiles, onRemoveDraft, onSend, placeholder, busy, autoFocus }: Props) {
  const input = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const canSend = !busy && (Boolean(value.trim()) || drafts.length > 0);

  // Ô tự cao theo nội dung (tối đa ~6 dòng), như TextInput multiline của app.
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [value]);

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (canSend) onSend();
  };

  return (
    <div className={styles.composerPill}>
      {drafts.length ? (
        <div className={styles.draftStrip}>
          {drafts.map((photo) => (
            <span key={photo.key} className={styles.draft}>
              {/* eslint-disable-next-line @next/next/no-img-element -- blob: URL của ảnh chưa gửi */}
              <img src={photo.url} alt="" />
              <button type="button" aria-label={t.removePhoto} onClick={() => onRemoveDraft(photo.key)}>
                <ZxIcon name="close" size={12} strokeWidth={2.6} />
              </button>
            </span>
          ))}
        </div>
      ) : null}
      <div className={styles.composerRow}>
        <button type="button" className={styles.tool} aria-label={t.addPhoto} title={t.addPhoto} disabled={busy || drafts.length >= MAX_PHOTOS} onClick={() => picker.current?.click()}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="4.5" width="18" height="15" rx="3.5" />
            <circle cx="8.5" cy="9.5" r="1.7" />
            <path d="m4 17 4.6-4.6a1.6 1.6 0 0 1 2.2 0L15 16.6M13.5 15l1.9-1.9a1.6 1.6 0 0 1 2.2 0L20.5 16" />
          </svg>
        </button>
        <input
          ref={picker}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          multiple
          hidden
          onChange={(event) => {
            const files = Array.from(event.target.files || []);
            event.target.value = "";
            if (files.length) onAddFiles(files);
          }}
        />
        <textarea
          ref={input}
          className={styles.input}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          rows={1}
          maxLength={2000}
          autoFocus={autoFocus}
          aria-label={placeholder}
        />
        <button type="button" className={styles.send} aria-label={t.send} title={t.send} disabled={!canSend} onClick={onSend}>
          <ZxIcon name="send" size={20} strokeWidth={2.1} />
        </button>
      </div>
    </div>
  );
}
