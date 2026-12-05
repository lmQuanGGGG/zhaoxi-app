import webpush from "web-push";
import { after } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { adminSupportPushSubscriptions, userRoles } from "@/db/schema";

// Browser push for ZhaoXi staff on the admin web (service worker `support-chat-sw.js`).
// Uses the same VAPID keys as partner web push; without them it does nothing.
// New customer messages go to the thread's assignee, or to all staff (admins and support agents) while unassigned.

const publicKey = process.env.ZHAOXI_WEB_PUSH_PUBLIC_KEY || "";
const privateKey = process.env.ZHAOXI_WEB_PUSH_PRIVATE_KEY || "";
const vapidDetails = publicKey && privateKey ? { subject: "mailto:admin@zhaoxi.vn", publicKey, privateKey } : null;

export type AdminSupportPush = { threadId: string; title: string; body: string; assignedAdminUserId: string | null };
type Subscription = { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };

export class SupportAdminPushService {
  publicKey() {
    return vapidDetails ? publicKey : null;
  }

  async subscribe(userId: string, subscription: Subscription) {
    const endpoint = String(subscription?.endpoint || "");
    const p256dh = String(subscription?.keys?.p256dh || "");
    const auth = String(subscription?.keys?.auth || "");
    if (!/^https:\/\//.test(endpoint) || !p256dh || !auth) throw new Error("PUSH_SUBSCRIPTION_INVALID");
    await getDb().insert(adminSupportPushSubscriptions).values({ userId, endpoint, p256dh, auth })
      .onConflictDoUpdate({ target: adminSupportPushSubscriptions.endpoint, set: { userId, p256dh, auth, updatedAt: new Date() } });
    return { subscribed: true };
  }

  async unsubscribe(userId: string, endpoint: unknown) {
    const value = String(endpoint || "");
    if (value) await getDb().delete(adminSupportPushSubscriptions).where(and(eq(adminSupportPushSubscriptions.userId, userId), eq(adminSupportPushSubscriptions.endpoint, value)));
    return { subscribed: false };
  }

  /** Who gets a new-message push: the assignee if still staff, otherwise every admin and support agent. */
  async recipients(assignedAdminUserId: string | null) {
    // Staff = admins and active support agents (a demoted agent stops getting pushes).
    const staff = await getDb().select({ userId: userRoles.userId }).from(userRoles).where(and(inArray(userRoles.role, ["admin", "support_agent"]), eq(userRoles.isActive, true)));
    const staffIds = new Set(staff.map((row) => row.userId));
    return assignedAdminUserId && staffIds.has(assignedAdminUserId) ? [assignedAdminUserId] : [...staffIds];
  }

  async notify(message: AdminSupportPush) {
    if (!vapidDetails) return { sent: 0, enabled: false };
    const db = getDb();
    const targets = await this.recipients(message.assignedAdminUserId);
    if (!targets.length) return { sent: 0, enabled: true };
    const subscriptions = await db.select().from(adminSupportPushSubscriptions).where(inArray(adminSupportPushSubscriptions.userId, targets));
    const payload = JSON.stringify({ title: message.title, body: message.body, url: `/support-chat?thread=${message.threadId}`, tag: `zhaoxi-support-${message.threadId}` });
    let sent = 0;
    await Promise.all(subscriptions.map(async (subscription) => {
      try {
        await webpush.sendNotification({ endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } }, payload, { vapidDetails, TTL: 3600 });
        sent++;
      } catch (error) {
        const status = Number((error as { statusCode?: number })?.statusCode || 0);
        if (status === 404 || status === 410) await db.delete(adminSupportPushSubscriptions).where(eq(adminSupportPushSubscriptions.id, subscription.id));
        else console.error("[support-admin-push]", status || error);
      }
    }));
    return { sent, enabled: true };
  }

  /** Runs after the HTTP response when called inside a request, otherwise immediately. Never throws. */
  notifyAfterResponse(message: AdminSupportPush) {
    const run = () => this.notify(message).catch((error) => console.error("[support-admin-push]", error));
    try {
      after(run);
    } catch {
      void run();
    }
  }
}

export const supportAdminPushService = new SupportAdminPushService();
