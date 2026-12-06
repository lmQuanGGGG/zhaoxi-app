// Chat "Hỗ trợ ZhaoXi" trên web khách: cùng thread với app native (/chat/support:<id>) và mini app
// zhaoxi.support. Đọc, gửi, đánh dấu đã đọc qua /api/customer-messages; ảnh qua /api/support-chat/attachments
// (route proxy của web gắn cookie phiên thành Bearer, như các route customer-* khác).

export type SupportAttachment = { id: string; url: string; mimeType: string; width: number | null; height: number | null; sizeBytes: number };
export type SupportMessage = {
  id: string;
  senderRole: string;
  kind?: string;
  body: string;
  createdAt: string;
  clientMessageId?: string | null;
  status?: "sent" | "seen";
  senderName?: string | null;
  attachments?: SupportAttachment[];
  zalo?: { phone: string; display: string; url: string; minutes: number } | null;
};
export type SupportThreadView = { thread: { id: string; kind: string; title: string; status: string }; messages: SupportMessage[] };
export type SupportThreadSummary = { id: string; kind: string; title: string; lastMessage: string; lastMessageAt: string; unreadCount: number; status: string };

/** Lỗi API kèm mã của backend (vd. `SUPPORT_CHAT_DISABLED`) và HTTP status (401 = chưa đăng nhập). */
export class SupportApiError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: "no-store", ...init });
  const body = (await response.json().catch(() => null)) as { ok?: boolean; data?: T; error?: { code?: string } } | null;
  if (!response.ok || !body?.ok) throw new SupportApiError(response.status, body?.error?.code || `HTTP_${response.status}`);
  return body.data as T;
}

const json = (value: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(value) });
const threadPath = (threadId: string) => `/api/customer-messages/${encodeURIComponent(threadId)}`;

export const newClientId = () => `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const supportApi = {
  /** Các thread hỗ trợ của khách, mới nhất trước. */
  async threads(locale: string) {
    const data = await call<{ threads: SupportThreadSummary[] }>(`/api/customer-messages?locale=${encodeURIComponent(locale)}`);
    return (data.threads || []).filter((thread) => thread.kind === "support").sort((a, b) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt));
  },
  thread: (threadId: string) => call<SupportThreadView>(threadPath(threadId)),
  read: (threadId: string) => call<unknown>(threadPath(threadId), { method: "PATCH" }),
  /** Mở thread mới; trả `support:<uuid>`. */
  create: (input: { message: string; subject?: string; topic?: string; attachmentIds: string[]; clientMessageId: string; locale: string }) =>
    call<{ id: string }>("/api/customer-messages", json({ ...input, channel: "web" })),
  send(threadId: string, input: { message: string; attachmentIds: string[]; clientMessageId: string }) {
    // Tin chỉ có ảnh: /api/customer-messages trên backend hiện tại vẫn đòi chữ (bản sửa nằm ở nhánh
    // support-chat-photos chưa gộp), nên gửi thẳng vào route chat hỗ trợ — cùng service, cùng thread.
    if (!input.message.trim() && input.attachmentIds.length) {
      return call<SupportMessage>(`/api/support-chat/${encodeURIComponent(threadId.replace(/^support:/, ""))}`, json(input));
    }
    return call<SupportMessage>(threadPath(threadId), json(input));
  },
  upload(photo: { blob: Blob; width: number; height: number }) {
    const form = new FormData();
    form.append("file", photo.blob, "photo.jpg");
    form.append("width", String(photo.width));
    form.append("height", String(photo.height));
    return call<SupportAttachment>("/api/support-chat/attachments", { method: "POST", body: form });
  },
};

export const MAX_PHOTOS = 5;
const MAX_EDGE = 1600;

export type DraftPhoto = { key: string; blob: Blob; url: string; width: number; height: number };

/** Thu ảnh về JPEG cạnh dài ≤ 1600 px (backend nhận ≤ 2 MB, proxy Vercel ≤ 4,5 MB). */
export async function preparePhoto(file: File): Promise<DraftPhoto> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("CANVAS_UNAVAILABLE");
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("ENCODE_FAILED"))), "image/jpeg", 0.85));
  return { key: newClientId(), blob, url: URL.createObjectURL(blob), width, height };
}
