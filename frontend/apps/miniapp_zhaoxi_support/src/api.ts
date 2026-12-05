import type { MiniAppBridge } from "@zhaoxi/miniapp-sdk";
import type { Topic } from "./copy";

// Backend contract: backend/app/api/support-chat (see backend/docs/SUPPORT_CHAT.md).

export type Zalo = { phone: string; display: string; url: string; minutes: number; enabled: boolean };
/** "Tham gia nhóm hỗ trợ": enabled links only, in display order. `label` may be empty (show a default per kind). */
export type GroupLink = { id: string; kind: "zalo" | "telegram" | "other"; label: string; url: string; order: number };
/** `groupLinks` is missing on backends from before the group links. */
export type SupportSettings = { chatEnabled: boolean; zalo: Zalo; groupLinks?: GroupLink[] };
export type Attachment = { id: string; url: string; mimeType: string; width: number | null; height: number | null; sizeBytes: number };
export type Message = {
  id: string;
  senderRole: "customer" | "admin" | "system";
  kind: string;
  body: string;
  createdAt: string;
  clientMessageId: string | null;
  status: "sent" | "seen";
  senderName: string | null;
  attachments: Attachment[];
  zalo: { phone: string; display: string; url: string; minutes: number; groupLinks?: GroupLink[] } | null;
};
export type ThreadSummary = {
  id: string;
  threadKey: string;
  subject: string;
  topic: Topic;
  status: string;
  request: { id: string; requestCode: string; title: string; status: string } | null;
  assignedAgent: { id: string; name: string | null } | null;
  lastMessage: string;
  lastSenderRole: string | null;
  lastMessageAt: string;
  unreadCount: number;
  awaitingReplySince: string | null;
  zaloFallbackSentAt: string | null;
  zaloFallbackDueAt: string | null;
};
export type Order = { id: string; requestCode: string; title: string; status: string; createdAt: string };
export type Home = { threads: ThreadSummary[]; orders: Order[]; unread: number; settings: SupportSettings };
export type ThreadView = { thread: ThreadSummary; messages: Message[]; settings: SupportSettings };

export function supportApi(bridge: MiniAppBridge) {
  return {
    home: () => bridge.request<Home>("/api/support-chat"),
    thread: (id: string) => bridge.request<ThreadView>(`/api/support-chat/${encodeURIComponent(id)}`),
    create: (input: { topic: Topic; requestId?: string | null; subject?: string; message: string; attachmentIds: string[]; clientMessageId: string; locale: string }) =>
      bridge.request<{ id: string; thread: { id: string } }>("/api/support-chat", { method: "POST", body: { ...input, channel: "miniapp" } }),
    send: (id: string, input: { message: string; attachmentIds: string[]; clientMessageId: string }) =>
      bridge.request<Message>(`/api/support-chat/${encodeURIComponent(id)}`, { method: "POST", body: input }),
    read: (id: string) => bridge.request<{ read: boolean }>(`/api/support-chat/${encodeURIComponent(id)}`, { method: "PATCH", body: {} }),
    upload: (photo: { base64: string; width: number; height: number }) => bridge.request<Attachment>("/api/support-chat/attachments", { method: "POST", body: photo }),
  };
}
export type SupportApi = ReturnType<typeof supportApi>;

export const newClientId = () => `sc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
