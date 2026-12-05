import webpush from "web-push";
import { eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { partnerMobilePushDevices, partnerPushSubscriptions } from "@/db/schema";
import { sendExpoPush } from "@/lib/services/expo-push";
import { partnerMobilePushTargets, partnerPushData, partnerPushStore, storeAlertTitle } from "@/lib/services/partner-mobile-push-targets";

// Push for a new customer message in an order chat, to every device of the
// store: the partner mobile app (Expo) and the partner web (Web Push). Kept apart
// from the new-order alerts so a chat message never rings the loud order bell.

const publicKey = process.env.ZHAOXI_WEB_PUSH_PUBLIC_KEY;
const privateKey = process.env.ZHAOXI_WEB_PUSH_PRIVATE_KEY;
const webEnabled = Boolean(publicKey && privateKey);
if (webEnabled) webpush.setVapidDetails("mailto:admin@zhaoxi.vn", publicKey!, privateKey!);

type OrderMessagePush = { requestId: string; title: string; body: string };

async function sendMobile(organizationId: string, message: OrderMessagePush) {
  const db = getDb();
  // Active members only, one per token and per physical device (see partner-mobile-push-targets.ts).
  const [unique, store] = await Promise.all([partnerMobilePushTargets(organizationId), partnerPushStore(organizationId)]);
  if (!unique.length) return 0;
  const title = storeAlertTitle(store.name, message.title);
  // One request per Expo project: the Partner app and the ZhaoXi host have different ones (see expo-push.ts).
  const tickets = await sendExpoPush(unique.map((device) => ({
    to: device.token,
    title,
    body: message.body,
    sound: "default",
    priority: "high",
    channelId: "messages",
    data: partnerPushData(store, { orderId: message.requestId, kind: "order_message", screen: "messages" }),
  })));
  const stale = tickets.flatMap((ticket, index) => (ticket?.details?.error === "DeviceNotRegistered" && unique[index] ? [unique[index].id] : []));
  if (stale.length) await db.update(partnerMobilePushDevices).set({ enabled: false, updatedAt: new Date() }).where(inArray(partnerMobilePushDevices.id, stale));
  return tickets.filter((ticket) => ticket.status === "ok").length;
}

async function sendWeb(organizationId: string, message: OrderMessagePush) {
  if (!webEnabled) return 0;
  const db = getDb();
  const subscriptions = await db.select().from(partnerPushSubscriptions).where(eq(partnerPushSubscriptions.organizationId, organizationId));
  const payload = JSON.stringify({ title: message.title, body: message.body, url: `/messages?order=${message.requestId}`, tag: `zhaoxi-chat-${message.requestId}`, renotify: true, requireInteraction: false });
  let sent = 0;
  await Promise.all(subscriptions.map(async (subscription) => {
    try {
      await webpush.sendNotification({ endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } }, payload);
      sent++;
    } catch (error) {
      const code = Number((error as { statusCode?: number })?.statusCode || 0);
      if (code === 404 || code === 410) await db.delete(partnerPushSubscriptions).where(eq(partnerPushSubscriptions.id, subscription.id));
    }
  }));
  return sent;
}

export const partnerOrderMessagePushService = {
  async send(organizationId: string, message: OrderMessagePush) {
    const [mobile, web] = await Promise.all([sendMobile(organizationId, message), sendWeb(organizationId, message)]);
    return { sent: mobile + web };
  },
};
