import { after } from "next/server";
import { and, asc, desc, eq, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  customerSupportAttachments,
  customerSupportMessages,
  customerSupportThreads,
  serviceRequests,
  supportSlaPolicies,
  supportThreadEvents,
  userRoles,
  users,
} from "@/db/schema";
import { customerMobilePushService } from "@/lib/services/customer-mobile-push-service";
import { customerSupportSettingsService } from "@/lib/services/customer-support-settings-service";
import { supportAdminPushService } from "@/lib/services/support-admin-push-service";
import { publicGroupLinks, storedGroupLinks, type PublicSupportGroupLink } from "@/lib/services/support-group-links";
import {
  formatZaloPhone,
  preview,
  SUPPORT_MINIAPP_ID,
  SUPPORT_TOPICS,
  supportLocale,
  supportReplyTitle,
  supportSubject,
  supportTopic,
  waitingTurnAfterCustomerMessage,
  zaloFallbackCopy,
  zaloFallbackDueAt,
  zaloUrl,
  type SupportLocale,
} from "@/lib/services/support-chat-rules";

// ZhaoXi support chat: the "Hỗ trợ ZhaoXi" mini app (customer), the admin inbox (staff) and the
// Zalo fallback. Threads and messages are the existing customer_support_* tables, so the support
// threads also show in the customer's Messages tab and in the older admin Support Desk.
//
// Waiting turn: a customer message starts a turn (awaiting_reply_since) unless one is running; a staff
// reply or closing the thread ends it. When a turn has waited `zaloFallbackMinutes`, the sweep posts one
// message with the Zalo number and pushes it. The sweep claims the turn with a compare-and-set on
// zalo_fallback_sent_at inside the same transaction as the message, so overlapping runs (cron + the
// polling sweep on several instances) never send it twice.

type Thread = typeof customerSupportThreads.$inferSelect;
type MessageRow = typeof customerSupportMessages.$inferSelect;
type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

export type SupportChatAttachment = { id: string; url: string; mimeType: string; width: number | null; height: number | null; sizeBytes: number };
export type SupportChatMessage = {
  id: string;
  senderRole: "customer" | "admin" | "system";
  kind: string;
  body: string;
  createdAt: string;
  clientMessageId: string | null;
  /** Customer messages: "seen" once staff opened them. Staff/system messages: "seen" once the customer read them. */
  status: "sent" | "seen";
  customerReadAt: string | null;
  adminReadAt: string | null;
  senderName: string | null;
  attachments: SupportChatAttachment[];
  /** Zalo fallback message: the Zalo number, plus the "Tham gia nhóm hỗ trợ" links enabled when it was sent. */
  zalo: { phone: string; display: string; url: string; minutes: number; groupLinks: PublicSupportGroupLink[] } | null;
};
export type SupportUpload = { bytes: Uint8Array; width?: unknown; height?: unknown };

export class SupportChatError extends Error {
  constructor(readonly code: string, readonly status = 422) {
    super(code);
  }
}

const MAX_BODY = 2000;
const MAX_ATTACHMENTS = 5;
export const MAX_SUPPORT_ATTACHMENT_BYTES = 2 * 1024 * 1024;
const MAX_PENDING_UPLOADS = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHOTO_PREVIEW = "📷";

const clean = (value: unknown, max = MAX_BODY) => String(value ?? "").replace(/\r\n/g, "\n").trim().slice(0, max);
const iso = (value: Date | null | undefined) => (value ? value.toISOString() : null);
const cleanClientId = (value: unknown) => {
  const id = String(value ?? "").trim();
  return /^[A-Za-z0-9_.:-]{8,64}$/.test(id) ? id : null;
};

function uuidOrThrow(value: unknown, code = "SUPPORT_THREAD_NOT_FOUND") {
  const id = String(value ?? "").replace(/^support:/, "");
  if (!UUID.test(id)) throw new SupportChatError(code, 404);
  return id;
}

function attachmentIdsOf(value: unknown) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new SupportChatError("ATTACHMENT_INVALID");
  const ids = [...new Set(value.map((x) => String(x)))];
  if (ids.length > MAX_ATTACHMENTS) throw new SupportChatError("ATTACHMENT_LIMIT");
  if (ids.some((id) => !UUID.test(id))) throw new SupportChatError("ATTACHMENT_INVALID");
  return ids;
}

/** Real image type from the file's magic bytes; the client's MIME type is not trusted. */
function sniffImage(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

function dimension(value: unknown) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n > 0 && n <= 20000 ? n : null;
}

async function settings() {
  const row = await customerSupportSettingsService.get();
  const phone = row.zaloFallbackPhone || "0961499943";
  return {
    chatEnabled: row.chatEnabled !== false,
    // Admin setting "Ưu tiên hỗ trợ khẩn cấp": emergency chats become urgent.
    emergencyPriority: row.emergencyPriority !== false,
    zaloFallbackEnabled: row.zaloFallbackEnabled !== false,
    zaloFallbackPhone: phone,
    zaloFallbackMinutes: row.zaloFallbackMinutes || 15,
    zalo: { phone, display: formatZaloPhone(phone), url: zaloUrl(phone), minutes: row.zaloFallbackMinutes || 15, enabled: row.zaloFallbackEnabled !== false },
    /** Admin: every configured "Tham gia nhóm hỗ trợ" link. Customers get `publicGroupLinks`. */
    groupLinks: storedGroupLinks(row.groupLinks),
    publicGroupLinks: publicGroupLinks(row.groupLinks),
  };
}
type Settings = Awaited<ReturnType<typeof settings>>;

/** The `settings` block customers get (GET /api/support-chat and a thread): only enabled group links. */
function customerSettings(config: Settings) {
  return { chatEnabled: config.chatEnabled, zalo: config.zalo, groupLinks: config.publicGroupLinks };
}

const attachmentColumns = {
  id: customerSupportAttachments.id,
  messageId: customerSupportAttachments.messageId,
  mimeType: customerSupportAttachments.mimeType,
  width: customerSupportAttachments.width,
  height: customerSupportAttachments.height,
  sizeBytes: customerSupportAttachments.sizeBytes,
};
type AttachmentRow = { id: string; messageId: string | null; mimeType: string; width: number | null; height: number | null; sizeBytes: number };

/** Customers fetch photos from this path, staff through the admin path (the admin web proxies it). */
function toAttachment(row: AttachmentRow, audience: "customer" | "admin"): SupportChatAttachment {
  const base = audience === "admin" ? "/api/admin-support-chat/attachments" : "/api/support-chat/attachments";
  return { id: row.id, url: `${base}/${row.id}`, mimeType: row.mimeType, width: row.width, height: row.height, sizeBytes: row.sizeBytes };
}

function toMessage(row: MessageRow, attachments: AttachmentRow[], names: Map<string, string>, audience: "customer" | "admin"): SupportChatMessage {
  const senderRole = row.senderRole === "customer" ? "customer" : row.senderRole === "admin" ? "admin" : "system";
  const seenAt = senderRole === "customer" ? row.adminReadAt : row.customerReadAt;
  const meta = (row.metadata || {}) as Record<string, unknown>;
  const zalo = row.kind === "zalo_fallback" && typeof meta.zaloPhone === "string"
    ? { phone: meta.zaloPhone, display: formatZaloPhone(meta.zaloPhone), url: String(meta.zaloUrl || zaloUrl(meta.zaloPhone)), minutes: Number(meta.minutes || 15), groupLinks: publicGroupLinks(meta.groupLinks) }
    : null;
  return {
    id: row.id,
    senderRole,
    kind: row.kind || "text",
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    clientMessageId: row.clientMessageId,
    status: seenAt ? "seen" : "sent",
    customerReadAt: iso(row.customerReadAt),
    adminReadAt: iso(row.adminReadAt),
    senderName: senderRole === "admin" && row.senderUserId ? names.get(row.senderUserId) || null : null,
    attachments: attachments.filter((a) => a.messageId === row.id).map((a) => toAttachment(a, audience)),
    zalo,
  };
}

function displayName(user: { nickname: string | null; email: string | null; phone: string | null; id: string } | undefined) {
  return user ? user.nickname || user.phone || user.email || user.id.slice(0, 8) : null;
}

export class SupportChatService {
  // ---------------------------------------------------------------------------
  // Shared reads
  // ---------------------------------------------------------------------------

  async settings() {
    return settings();
  }

  private async summaries(threads: Thread[], audience: "customer" | "admin", config: Settings) {
    const db = getDb();
    const ids = threads.map((t) => t.id);
    if (!ids.length) return [];
    const [counts, lastRows, requests, people] = await Promise.all([
      db.select({
        threadId: customerSupportMessages.threadId,
        customerUnread: sql<number>`count(*) filter (where ${customerSupportMessages.senderRole} <> 'customer' and ${customerSupportMessages.customerReadAt} is null)::int`,
        adminUnread: sql<number>`count(*) filter (where ${customerSupportMessages.senderRole} = 'customer' and ${customerSupportMessages.adminReadAt} is null)::int`,
      }).from(customerSupportMessages).where(inArray(customerSupportMessages.threadId, ids)).groupBy(customerSupportMessages.threadId),
      db.selectDistinctOn([customerSupportMessages.threadId], { threadId: customerSupportMessages.threadId, body: customerSupportMessages.body, senderRole: customerSupportMessages.senderRole, kind: customerSupportMessages.kind, createdAt: customerSupportMessages.createdAt })
        .from(customerSupportMessages).where(inArray(customerSupportMessages.threadId, ids))
        .orderBy(customerSupportMessages.threadId, desc(customerSupportMessages.createdAt)),
      (() => {
        const requestIds = [...new Set(threads.map((t) => t.requestId).filter(Boolean) as string[])];
        return requestIds.length
          ? db.select({ id: serviceRequests.id, requestCode: serviceRequests.requestCode, title: serviceRequests.title, status: serviceRequests.status }).from(serviceRequests).where(inArray(serviceRequests.id, requestIds))
          : Promise.resolve([]);
      })(),
      (() => {
        const userIds = [...new Set(threads.flatMap((t) => [t.customerId, t.assignedAdminUserId]).filter(Boolean) as string[])];
        return userIds.length ? db.select({ id: users.id, nickname: users.nickname, email: users.email, phone: users.phone }).from(users).where(inArray(users.id, userIds)) : Promise.resolve([]);
      })(),
    ]);
    return threads.map((t) => {
      const count = counts.find((c) => c.threadId === t.id);
      const last = lastRows.find((m) => m.threadId === t.id);
      const request = requests.find((r) => r.id === t.requestId) || null;
      const customer = people.find((p) => p.id === t.customerId);
      const agent = people.find((p) => p.id === t.assignedAdminUserId);
      return {
        id: t.id,
        threadKey: `support:${t.id}`,
        subject: t.subject,
        topic: t.topic,
        status: t.status,
        priority: t.priority,
        request,
        assignedAgent: agent ? { id: agent.id, name: displayName(agent) } : null,
        ...(audience === "admin" ? { customer: { id: t.customerId, name: displayName(customer) || t.customerId, phone: customer?.phone || "" } } : {}),
        lastMessage: last ? (last.body || PHOTO_PREVIEW) : "",
        lastSenderRole: last?.senderRole || null,
        lastMessageAt: (last?.createdAt || t.lastMessageAt).toISOString(),
        createdAt: t.createdAt.toISOString(),
        unreadCount: audience === "admin" ? Number(count?.adminUnread || 0) : Number(count?.customerUnread || 0),
        awaitingReplySince: iso(t.awaitingReplySince),
        zaloFallbackSentAt: iso(t.zaloFallbackSentAt),
        zaloFallbackDueAt: iso(zaloFallbackDueAt(t, config)),
      };
    });
  }

  private async messages(threadId: string, audience: "customer" | "admin") {
    const db = getDb();
    const rows = await db.select().from(customerSupportMessages).where(eq(customerSupportMessages.threadId, threadId)).orderBy(asc(customerSupportMessages.createdAt)).limit(500);
    const [attachments, staff] = await Promise.all([
      rows.length ? db.select(attachmentColumns).from(customerSupportAttachments).where(inArray(customerSupportAttachments.messageId, rows.map((m) => m.id))) : Promise.resolve([]),
      (() => {
        const ids = [...new Set(rows.filter((m) => m.senderRole === "admin" && m.senderUserId).map((m) => m.senderUserId as string))];
        return ids.length ? db.select({ id: users.id, nickname: users.nickname, email: users.email, phone: users.phone }).from(users).where(inArray(users.id, ids)) : Promise.resolve([]);
      })(),
    ]);
    // Customers see the first name of the staff member only, never their email or phone.
    const names = new Map(staff.map((s) => [s.id, audience === "admin" ? displayName(s) || "" : String(s.nickname || "ZhaoXi").split(/\s+/)[0]]));
    return rows.map((row) => toMessage(row, attachments, names, audience));
  }

  private async customerThreadRow(userId: string, threadId: unknown) {
    const id = uuidOrThrow(threadId);
    const [thread] = await getDb().select().from(customerSupportThreads).where(and(eq(customerSupportThreads.id, id), eq(customerSupportThreads.customerId, userId))).limit(1);
    if (!thread) throw new SupportChatError("SUPPORT_THREAD_NOT_FOUND", 404);
    return thread;
  }

  private async threadRow(threadId: unknown) {
    const id = uuidOrThrow(threadId);
    const [thread] = await getDb().select().from(customerSupportThreads).where(eq(customerSupportThreads.id, id)).limit(1);
    if (!thread) throw new SupportChatError("SUPPORT_THREAD_NOT_FOUND", 404);
    return thread;
  }

  private async event(tx: Tx | ReturnType<typeof getDb>, threadId: string, actorUserId: string | null, action: string, metadata: Record<string, unknown>, fromAgent: string | null = null, toAgent: string | null = null) {
    await tx.insert(supportThreadEvents).values({ threadId, actorUserId, action, fromAgentUserId: fromAgent, toAgentUserId: toAgent, metadata });
  }

  /** Inserts a message and binds the sender's pending photos to it; reuses the message on a client retry. */
  private async insertMessage(tx: Tx, input: { threadId: string; senderRole: "customer" | "admin"; senderUserId: string; body: string; attachmentIds: string[]; clientMessageId: string | null; now: Date }) {
    if (input.clientMessageId) {
      const [existing] = await tx.select().from(customerSupportMessages).where(and(eq(customerSupportMessages.threadId, input.threadId), eq(customerSupportMessages.clientMessageId, input.clientMessageId))).limit(1);
      if (existing) return { message: existing, duplicate: true };
    }
    const [message] = await tx.insert(customerSupportMessages).values({
      threadId: input.threadId,
      senderRole: input.senderRole,
      senderUserId: input.senderUserId,
      body: input.body,
      clientMessageId: input.clientMessageId,
      ...(input.senderRole === "customer" ? { customerReadAt: input.now } : { adminReadAt: input.now }),
      createdAt: input.now,
    }).returning();
    if (input.attachmentIds.length) {
      const bound = await tx.update(customerSupportAttachments)
        .set({ messageId: message.id, threadId: input.threadId })
        .where(and(inArray(customerSupportAttachments.id, input.attachmentIds), eq(customerSupportAttachments.uploaderUserId, input.senderUserId), isNull(customerSupportAttachments.messageId)))
        .returning({ id: customerSupportAttachments.id });
      if (bound.length !== input.attachmentIds.length) throw new SupportChatError("ATTACHMENT_INVALID");
    }
    return { message, duplicate: false };
  }

  // ---------------------------------------------------------------------------
  // Customer (mini app "Hỗ trợ ZhaoXi" and the native Messages tab)
  // ---------------------------------------------------------------------------

  async customerHome(userId: string) {
    const db = getDb();
    const config = await settings();
    const [threads, orders] = await Promise.all([
      db.select().from(customerSupportThreads).where(eq(customerSupportThreads.customerId, userId)).orderBy(desc(customerSupportThreads.lastMessageAt)).limit(50),
      db.select({ id: serviceRequests.id, requestCode: serviceRequests.requestCode, title: serviceRequests.title, status: serviceRequests.status, createdAt: serviceRequests.createdAt })
        .from(serviceRequests).where(eq(serviceRequests.customerId, userId)).orderBy(desc(serviceRequests.createdAt)).limit(15),
    ]);
    const rows = await this.summaries(threads, "customer", config);
    return {
      threads: rows,
      orders: orders.map((o) => ({ ...o, createdAt: o.createdAt.toISOString() })),
      topics: SUPPORT_TOPICS,
      unread: rows.reduce((n, t) => n + t.unreadCount, 0),
      settings: customerSettings(config),
    };
  }

  async customerThread(userId: string, threadId: unknown) {
    const thread = await this.customerThreadRow(userId, threadId);
    const config = await settings();
    const [summary] = await this.summaries([thread], "customer", config);
    return { thread: summary, messages: await this.messages(thread.id, "customer"), settings: customerSettings(config) };
  }

  async customerCreate(userId: string, input: Record<string, unknown>, localeHint?: string | null) {
    const config = await settings();
    if (!config.chatEnabled) throw new SupportChatError("SUPPORT_CHAT_DISABLED", 403);
    const body = clean(input.message);
    const attachmentIds = attachmentIdsOf(input.attachmentIds);
    if (!body && !attachmentIds.length) throw new SupportChatError("SUPPORT_THREAD_FIELDS_REQUIRED");
    const db = getDb();
    const topic = supportTopic(input.topic);
    let request: { id: string; requestCode: string } | null = null;
    if (input.requestId) {
      const requestId = uuidOrThrow(input.requestId, "SUPPORT_ORDER_NOT_FOUND");
      [request] = await db.select({ id: serviceRequests.id, requestCode: serviceRequests.requestCode }).from(serviceRequests).where(and(eq(serviceRequests.id, requestId), eq(serviceRequests.customerId, userId))).limit(1);
      if (!request) throw new SupportChatError("SUPPORT_ORDER_NOT_FOUND", 404);
    }
    const [customer] = await db.select({ preferredLocale: users.preferredLocale, nickname: users.nickname, phone: users.phone, email: users.email, id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
    const locale = supportLocale(localeHint || customer?.preferredLocale);
    const subject = supportSubject({ subject: input.subject, topic, requestCode: request?.requestCode, message: body, locale });
    const priority = topic === "emergency" && config.emergencyPriority ? "urgent" : "normal";
    const [policy] = await db.select().from(supportSlaPolicies).where(eq(supportSlaPolicies.priority, priority)).limit(1);
    const now = new Date();
    const clientMessageId = cleanClientId(input.clientMessageId);
    const thread = await db.transaction(async (tx) => {
      const [created] = await tx.insert(customerSupportThreads).values({
        customerId: userId,
        subject,
        topic,
        requestId: request?.id ?? null,
        priority,
        lastMessageAt: now,
        awaitingReplySince: now,
        firstResponseDueAt: new Date(now.getTime() + (policy?.firstResponseMinutes || 240) * 60_000),
        resolutionDueAt: new Date(now.getTime() + (policy?.resolutionMinutes || 1440) * 60_000),
        createdAt: now,
      }).returning();
      await this.insertMessage(tx, { threadId: created.id, senderRole: "customer", senderUserId: userId, body, attachmentIds, clientMessageId, now });
      await this.event(tx, created.id, userId, "customer_opened", { topic, requestId: request?.id ?? null, channel: String(input.channel || "app").slice(0, 24) });
      return created;
    });
    supportAdminPushService.notifyAfterResponse({ threadId: thread.id, title: `🆕 ${displayName(customer) || "Khách"} · ${subject}`, body: preview(body || PHOTO_PREVIEW), assignedAdminUserId: null });
    return { id: `support:${thread.id}`, thread };
  }

  async customerSend(userId: string, threadId: unknown, input: Record<string, unknown>) {
    const thread = await this.customerThreadRow(userId, threadId);
    const config = await settings();
    if (!config.chatEnabled) throw new SupportChatError("SUPPORT_CHAT_DISABLED", 403);
    const body = clean(input.message);
    const attachmentIds = attachmentIdsOf(input.attachmentIds);
    if (!body && !attachmentIds.length) throw new SupportChatError("MESSAGE_REQUIRED");
    const now = new Date();
    const { message, duplicate } = await getDb().transaction(async (tx) => {
      const result = await this.insertMessage(tx, { threadId: thread.id, senderRole: "customer", senderUserId: userId, body, attachmentIds, clientMessageId: cleanClientId(input.clientMessageId), now });
      if (result.duplicate) return result;
      // Re-read under the row lock so a concurrent staff reply is not overwritten.
      const [current] = await tx.select().from(customerSupportThreads).where(eq(customerSupportThreads.id, thread.id)).for("update");
      const turn = waitingTurnAfterCustomerMessage(current, now);
      await tx.update(customerSupportThreads).set({
        ...turn,
        lastMessageAt: now,
        updatedAt: now,
        status: current.status === "resolved" ? "open" : current.status,
        resolvedAt: current.status === "resolved" ? null : current.resolvedAt,
      }).where(eq(customerSupportThreads.id, thread.id));
      if (current.status === "resolved") await this.event(tx, thread.id, userId, "customer_reopened", {});
      return result;
    });
    if (!duplicate) {
      const [customer] = await getDb().select({ id: users.id, nickname: users.nickname, phone: users.phone, email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
      supportAdminPushService.notifyAfterResponse({ threadId: thread.id, title: `💬 ${displayName(customer) || "Khách"} · ${thread.subject}`, body: preview(body || PHOTO_PREVIEW), assignedAdminUserId: thread.assignedAdminUserId });
    }
    const [dto] = await this.messagesById([message.id], "customer");
    return dto;
  }

  async customerRead(userId: string, threadId: unknown) {
    const thread = await this.customerThreadRow(userId, threadId);
    const updated = await getDb().update(customerSupportMessages).set({ customerReadAt: new Date() })
      .where(and(eq(customerSupportMessages.threadId, thread.id), ne(customerSupportMessages.senderRole, "customer"), isNull(customerSupportMessages.customerReadAt)))
      .returning({ id: customerSupportMessages.id });
    return { read: true, updated: updated.length };
  }

  private async messagesById(ids: string[], audience: "customer" | "admin") {
    const db = getDb();
    const rows = await db.select().from(customerSupportMessages).where(inArray(customerSupportMessages.id, ids));
    const attachments = await db.select(attachmentColumns).from(customerSupportAttachments).where(inArray(customerSupportAttachments.messageId, ids));
    return rows.map((row) => toMessage(row, attachments, new Map(), audience));
  }

  // ---------------------------------------------------------------------------
  // Photos
  // ---------------------------------------------------------------------------

  async upload(uploader: { userId: string; role: "customer" | "admin" }, file: SupportUpload) {
    if (!file.bytes.length) throw new SupportChatError("ATTACHMENT_REQUIRED");
    if (file.bytes.length > MAX_SUPPORT_ATTACHMENT_BYTES) throw new SupportChatError("IMAGE_TOO_LARGE", 413);
    const type = sniffImage(file.bytes);
    if (!type) throw new SupportChatError("IMAGE_TYPE_UNSUPPORTED", 415);
    const db = getDb();
    const [pending] = await db.select({ count: sql<number>`count(*)::int` }).from(customerSupportAttachments)
      .where(and(eq(customerSupportAttachments.uploaderUserId, uploader.userId), isNull(customerSupportAttachments.messageId), sql`${customerSupportAttachments.createdAt} > now() - interval '24 hours'`));
    if (Number(pending?.count || 0) >= MAX_PENDING_UPLOADS) throw new SupportChatError("TOO_MANY_PENDING_UPLOADS", 429);
    const [row] = await db.insert(customerSupportAttachments).values({
      uploaderRole: uploader.role, uploaderUserId: uploader.userId, mimeType: type, sizeBytes: file.bytes.length,
      width: dimension(file.width), height: dimension(file.height), data: Buffer.from(file.bytes),
    }).returning(attachmentColumns);
    return toAttachment(row, uploader.role);
  }

  /** Photo bytes: staff see every sent photo; customers the photos of their own threads; unsent ones only their uploader. */
  async attachment(viewer: { userId: string; role: string }, attachmentId: unknown) {
    const id = uuidOrThrow(attachmentId, "ATTACHMENT_NOT_FOUND");
    const [row] = await getDb().select({
      mimeType: customerSupportAttachments.mimeType, data: customerSupportAttachments.data, messageId: customerSupportAttachments.messageId,
      uploaderUserId: customerSupportAttachments.uploaderUserId, customerId: customerSupportThreads.customerId,
    }).from(customerSupportAttachments)
      .leftJoin(customerSupportThreads, eq(customerSupportThreads.id, customerSupportAttachments.threadId))
      .where(eq(customerSupportAttachments.id, id)).limit(1);
    if (!row) throw new SupportChatError("ATTACHMENT_NOT_FOUND", 404);
    const own = row.uploaderUserId === viewer.userId;
    const allowed = !row.messageId ? own : viewer.role === "admin" || (viewer.role === "customer" && row.customerId === viewer.userId);
    if (!allowed) throw new SupportChatError("ATTACHMENT_NOT_FOUND", 404);
    return { mimeType: row.mimeType, data: row.data };
  }

  // ---------------------------------------------------------------------------
  // Staff (admin web inbox)
  // ---------------------------------------------------------------------------

  async adminInbox(adminUserId: string, input: { filter?: string | null; q?: string | null } = {}) {
    const db = getDb();
    const config = await settings();
    const filter = String(input.filter || "active");
    const conditions = [];
    if (filter === "mine") conditions.push(eq(customerSupportThreads.assignedAdminUserId, adminUserId), ne(customerSupportThreads.status, "resolved"));
    else if (filter === "unassigned") conditions.push(isNull(customerSupportThreads.assignedAdminUserId), ne(customerSupportThreads.status, "resolved"));
    else if (filter === "waiting") conditions.push(isNotNull(customerSupportThreads.awaitingReplySince), ne(customerSupportThreads.status, "resolved"));
    else if (filter === "resolved") conditions.push(eq(customerSupportThreads.status, "resolved"));
    else if (filter === "active") conditions.push(ne(customerSupportThreads.status, "resolved"));
    const q = clean(input.q, 80);
    if (q) conditions.push(or(sql`${customerSupportThreads.subject} ilike ${"%" + q + "%"}`, sql`exists (select 1 from users u where u.id = ${customerSupportThreads.customerId} and (u.nickname ilike ${"%" + q + "%"} or u.phone ilike ${"%" + q + "%"}))`)!);
    const [threads, agents, counts] = await Promise.all([
      db.select().from(customerSupportThreads).where(conditions.length ? and(...conditions) : undefined).orderBy(sql`case when ${customerSupportThreads.priority} in ('urgent', 'critical') and ${customerSupportThreads.status} <> 'resolved' then 0 else 1 end`, desc(customerSupportThreads.lastMessageAt)).limit(200),
      this.agents(),
      db.select({
        active: sql<number>`count(*) filter (where ${customerSupportThreads.status} <> 'resolved')::int`,
        waiting: sql<number>`count(*) filter (where ${customerSupportThreads.status} <> 'resolved' and ${customerSupportThreads.awaitingReplySince} is not null)::int`,
        unassigned: sql<number>`count(*) filter (where ${customerSupportThreads.status} <> 'resolved' and ${customerSupportThreads.assignedAdminUserId} is null)::int`,
        mine: sql<number>`count(*) filter (where ${customerSupportThreads.status} <> 'resolved' and ${customerSupportThreads.assignedAdminUserId} = ${adminUserId})::int`,
        zaloSent: sql<number>`count(*) filter (where ${customerSupportThreads.status} <> 'resolved' and ${customerSupportThreads.zaloFallbackSentAt} is not null)::int`,
      }).from(customerSupportThreads),
    ]);
    const rows = await this.summaries(threads, "admin", config);
    const [unread] = await db.select({ count: sql<number>`count(*)::int` }).from(customerSupportMessages)
      .where(and(eq(customerSupportMessages.senderRole, "customer"), isNull(customerSupportMessages.adminReadAt)));
    return { me: adminUserId, threads: rows, agents, summary: { ...counts[0], unread: Number(unread?.count || 0) }, settings: config };
  }

  async agents() {
    const db = getDb();
    const roles = await db.select({ userId: userRoles.userId }).from(userRoles).where(and(eq(userRoles.role, "admin"), eq(userRoles.isActive, true)));
    const ids = roles.map((r) => r.userId);
    const rows = ids.length ? await db.select({ id: users.id, nickname: users.nickname, email: users.email, phone: users.phone }).from(users).where(inArray(users.id, ids)) : [];
    return rows.map((u) => ({ id: u.id, name: displayName(u) || u.id }));
  }

  /** Opening a thread in the inbox marks the customer's messages seen ("Đã xem" in the app). */
  async adminThread(threadId: unknown, options: { markRead?: boolean } = {}) {
    const thread = await this.threadRow(threadId);
    const db = getDb();
    if (options.markRead !== false) {
      await db.update(customerSupportMessages).set({ adminReadAt: new Date() })
        .where(and(eq(customerSupportMessages.threadId, thread.id), eq(customerSupportMessages.senderRole, "customer"), isNull(customerSupportMessages.adminReadAt)));
    }
    const config = await settings();
    const [[summary], messages, events, orders] = await Promise.all([
      this.summaries([thread], "admin", config),
      this.messages(thread.id, "admin"),
      db.select().from(supportThreadEvents).where(eq(supportThreadEvents.threadId, thread.id)).orderBy(desc(supportThreadEvents.createdAt)).limit(30),
      db.select({ id: serviceRequests.id, requestCode: serviceRequests.requestCode, title: serviceRequests.title, status: serviceRequests.status, createdAt: serviceRequests.createdAt })
        .from(serviceRequests).where(eq(serviceRequests.customerId, thread.customerId)).orderBy(desc(serviceRequests.createdAt)).limit(5),
    ]);
    return { thread: summary, messages, events, recentOrders: orders };
  }

  async adminReply(adminUserId: string, threadId: unknown, input: Record<string, unknown>) {
    const thread = await this.threadRow(threadId);
    const body = clean(input.message);
    const attachmentIds = attachmentIdsOf(input.attachmentIds);
    if (!body && !attachmentIds.length) throw new SupportChatError("SUPPORT_MESSAGE_REQUIRED");
    const now = new Date();
    const { message, duplicate } = await getDb().transaction(async (tx) => {
      const result = await this.insertMessage(tx, { threadId: thread.id, senderRole: "admin", senderUserId: adminUserId, body, attachmentIds, clientMessageId: cleanClientId(input.clientMessageId), now });
      if (result.duplicate) return result;
      const [current] = await tx.select().from(customerSupportThreads).where(eq(customerSupportThreads.id, thread.id)).for("update");
      await tx.update(customerSupportThreads).set({
        assignedAdminUserId: current.assignedAdminUserId || adminUserId,
        firstRespondedAt: current.firstRespondedAt || now,
        lastMessageAt: now,
        updatedAt: now,
        // A staff answer ends the waiting turn: no Zalo fallback until the customer writes again.
        awaitingReplySince: null,
        zaloFallbackSentAt: null,
        status: current.status === "resolved" ? "open" : current.status,
        resolvedAt: current.status === "resolved" ? null : current.resolvedAt,
      }).where(eq(customerSupportThreads.id, thread.id));
      // Staff answering also reads what the customer wrote.
      await tx.update(customerSupportMessages).set({ adminReadAt: now })
        .where(and(eq(customerSupportMessages.threadId, thread.id), eq(customerSupportMessages.senderRole, "customer"), isNull(customerSupportMessages.adminReadAt)));
      await this.event(tx, thread.id, adminUserId, "admin_reply", { messageId: result.message.id }, current.assignedAdminUserId, current.assignedAdminUserId || adminUserId);
      return result;
    });
    if (!duplicate) this.pushCustomerAfterResponse(thread.customerId, thread.id, (locale) => ({ title: supportReplyTitle(locale), body: preview(body || PHOTO_PREVIEW) }));
    return message;
  }

  async adminAssign(adminUserId: string, threadId: unknown, agentUserId: unknown) {
    const thread = await this.threadRow(threadId);
    const next = agentUserId ? String(agentUserId) : null;
    if (next && !(await this.agents()).some((a) => a.id === next)) throw new SupportChatError("SUPPORT_AGENT_INVALID");
    const db = getDb();
    const [updated] = await db.update(customerSupportThreads).set({ assignedAdminUserId: next, updatedAt: new Date() }).where(eq(customerSupportThreads.id, thread.id)).returning();
    await this.event(db, thread.id, adminUserId, "assignment_changed", { previous: thread.assignedAdminUserId, next }, thread.assignedAdminUserId, next);
    return updated;
  }

  /** Close ("resolved") ends any waiting turn; reopening does not start one: the customer's next message does. */
  async adminSetStatus(adminUserId: string, threadId: unknown, status: "resolved" | "open") {
    const thread = await this.threadRow(threadId);
    const now = new Date();
    const db = getDb();
    const [updated] = await db.update(customerSupportThreads).set({
      status,
      resolvedAt: status === "resolved" ? now : null,
      updatedAt: now,
      ...(status === "resolved" ? { awaitingReplySince: null, zaloFallbackSentAt: null } : {}),
    }).where(eq(customerSupportThreads.id, thread.id)).returning();
    await this.event(db, thread.id, adminUserId, status === "resolved" ? "closed" : "reopened", { from: thread.status, to: status });
    return updated;
  }

  // ---------------------------------------------------------------------------
  // Zalo fallback
  // ---------------------------------------------------------------------------

  /**
   * Posts the Zalo number into every thread whose waiting turn reached the configured wait, once per turn.
   * Safe to run concurrently and repeatedly: the claim is a CAS on zalo_fallback_sent_at in the same
   * transaction as the message.
   */
  async sweepZaloFallback(now = new Date()) {
    const config = await settings();
    if (!config.chatEnabled || !config.zaloFallbackEnabled) return { checked: 0, sent: 0, skipped: "disabled" as const };
    const db = getDb();
    const cutoff = new Date(now.getTime() - config.zaloFallbackMinutes * 60_000);
    const due = and(isNotNull(customerSupportThreads.awaitingReplySince), lte(customerSupportThreads.awaitingReplySince, cutoff), isNull(customerSupportThreads.zaloFallbackSentAt), ne(customerSupportThreads.status, "resolved"));
    const candidates = await db.select({ id: customerSupportThreads.id }).from(customerSupportThreads).where(due).orderBy(asc(customerSupportThreads.awaitingReplySince)).limit(100);
    let sent = 0;
    for (const { id } of candidates) {
      const claimed = await db.transaction(async (tx) => {
        const [thread] = await tx.update(customerSupportThreads).set({ zaloFallbackSentAt: now, lastMessageAt: now, updatedAt: now })
          .where(and(eq(customerSupportThreads.id, id), due)).returning();
        if (!thread) return null;
        const [customer] = await tx.select({ preferredLocale: users.preferredLocale }).from(users).where(eq(users.id, thread.customerId)).limit(1);
        const copy = zaloFallbackCopy(supportLocale(customer?.preferredLocale), config.zaloFallbackPhone, config.zaloFallbackMinutes);
        await tx.insert(customerSupportMessages).values({
          threadId: thread.id, senderRole: "system", kind: "zalo_fallback", body: copy.body, createdAt: now,
          metadata: { zaloPhone: config.zaloFallbackPhone, zaloUrl: zaloUrl(config.zaloFallbackPhone), minutes: config.zaloFallbackMinutes, groupLinks: config.publicGroupLinks, awaitingReplySince: iso(thread.awaitingReplySince) },
        });
        await this.event(tx, thread.id, null, "zalo_fallback_sent", { zaloPhone: config.zaloFallbackPhone, minutes: config.zaloFallbackMinutes });
        return thread;
      });
      if (!claimed) continue;
      sent++;
      await this.pushCustomer(claimed.customerId, claimed.id, (locale) => zaloFallbackCopy(locale, config.zaloFallbackPhone, config.zaloFallbackMinutes))
        .catch((error) => console.error("[support-chat] zalo fallback push failed", error));
    }
    return { checked: candidates.length, sent };
  }

  // ---------------------------------------------------------------------------
  // Customer push
  // ---------------------------------------------------------------------------

  /**
   * Push to the customer's ZhaoXi app. `url` opens the native chat on hosts without the mini app;
   * newer hosts read `miniappId` + `thread` and open the support mini app on that thread.
   * `badge` is the customer's unread total, so the app icon shows it.
   */
  async pushCustomer(customerId: string, threadId: string, build: (locale: SupportLocale) => { title: string; body: string }) {
    const { customerUnifiedUnreadService } = await import("@/lib/services/customer-unified-unread-service");
    const badge = await customerUnifiedUnreadService.summary(customerId).then((s) => s.total).catch(() => undefined);
    return customerMobilePushService.sendToUser(
      customerId,
      "message",
      (_locale, deviceLocale) => build(supportLocale(deviceLocale)),
      { url: `/messages/support:${threadId}`, threadId: `support:${threadId}`, miniappId: SUPPORT_MINIAPP_ID, thread: threadId },
      { badge },
    );
  }

  private pushCustomerAfterResponse(customerId: string, threadId: string, build: (locale: SupportLocale) => { title: string; body: string }) {
    const run = () => this.pushCustomer(customerId, threadId, build).catch((error) => console.error("[support-chat] push failed", error));
    try {
      after(run);
    } catch {
      void run();
    }
  }
}

export const supportChatService = new SupportChatService();

export function supportChatErrorResponse(error: unknown): { status: number; code: string } {
  if (error instanceof SupportChatError) return { status: error.status, code: error.code };
  console.error("[support-chat]", error);
  return { status: 500, code: "SUPPORT_CHAT_FAILED" };
}
