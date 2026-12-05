import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { Copy } from "./i18n";
import type { PartnerOrderKind } from "./types";

/** Chỉ app độc lập gọi: trong host ZhaoXi, handler toàn cục là của host (mini app đặt lại sẽ ghi đè). */
export function installNotificationHandler() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: true }),
  });
}

/** Mini app id backend ghi vào `data.miniappId` của push Partner (host dùng để mở đúng mini app). */
export const PARTNER_MINIAPP_ID = "zhaoxi.partner";

/**
 * Push Partner (đơn mới `screen: "orders"`, tin nhắn `screen: "messages"`); push của host có `url`.
 * Backend mới ghi thêm `miniappId: "zhaoxi.partner"`; push của mini app khác mang `miniappId` khác thì bỏ qua.
 */
export function isPartnerPush(data: unknown) {
  const record = data && typeof data === "object" ? data as Record<string, unknown> : null;
  if (!record || record.url) return false;
  if (record.miniappId !== undefined && record.miniappId !== PARTNER_MINIAPP_ID) return false;
  return record.screen === "orders" || record.screen === "messages";
}

/** Lý do không có token từ `bridge.getPushToken` của host → câu hiển thị ở tab Cài đặt (cùng giọng `getPushToken`). */
export function hostPushReason(reason: string, t: Copy) {
  switch (reason) {
    case "simulator": return t.push.simulator;
    case "denied": return t.push.deniedHost;
    case "no-project": return t.push.noProjectHost;
    case "signed-out": return t.push.signedOut;
    default: return t.push.failed;
  }
}

/** Kênh Android chuông đơn mới của app độc lập (và của host ZhaoXi bản cũ, ở đó là âm mặc định). */
export const ORDER_CHANNEL = "new-orders";
/** Kênh Android chuông to của host ZhaoXi đã đóng gói order_alert.wav (customer-mobile `PARTNER_ORDER_CHANNEL`). */
export const HOST_LOUD_ORDER_CHANNEL = "new-orders-loud";
export const ORDER_SOUND = "order_alert.wav";

/**
 * Kênh Android cho chuông đơn mới. App độc lập: luôn `new-orders` (kênh này đã phát order_alert.wav, bản build mới
 * chỉ thay file). Trong host: `new-orders-loud` nếu host đã tạo kênh đó, tức là bản host có chuông; host cũ thì
 * `new-orders` (Android bỏ thông báo gửi vào kênh không tồn tại, nên không đoán theo phiên bản).
 * iOS không có kênh: trả `new-orders`, âm do tên file quyết định.
 */
export async function orderAlertChannel(inHost: boolean): Promise<string> {
  if (!inHost || Platform.OS !== "android") return ORDER_CHANNEL;
  try {
    return (await Notifications.getNotificationChannelAsync(HOST_LOUD_ORDER_CHANNEL)) ? HOST_LOUD_ORDER_CHANNEL : ORDER_CHANNEL;
  } catch {
    return ORDER_CHANNEL;
  }
}

/** Gọi lại khi đổi ngôn ngữ: nút trên thông báo và tên kênh Android (cùng id) được đặt lại theo ngôn ngữ mới. */
export async function configureNotifications(t: Copy) {
  await Notifications.setNotificationCategoryAsync("ORDER_ACTIONS", [
    { identifier: "OPEN_ORDER", buttonTitle: t.push.openOrder, options: { opensAppToForeground: true } },
  ]);
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(ORDER_CHANNEL, {
      name: t.push.ordersChannel,
      description: t.push.ordersChannelDesc,
      importance: Notifications.AndroidImportance.MAX,
      sound: ORDER_SOUND,
      vibrationPattern: [0, 500, 180, 500, 180, 900],
      enableVibrate: true,
      enableLights: true,
      lightColor: "#16a36a",
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      bypassDnd: false,
    });
    await Notifications.setNotificationChannelAsync("messages", {
      name: t.push.messagesChannel,
      description: t.push.messagesChannelDesc,
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: "#16a36a",
    });
  }
}

export async function getPushToken(t: Copy) {
  if (!Device.isDevice) return { token: null, reason: t.push.simulator };
  const current = await Notifications.getPermissionsAsync();
  const permission = current.status === "granted" ? current : await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: true, allowSound: true },
  });
  if (permission.status !== "granted") return { token: null, reason: t.push.denied };
  const projectId = String(Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId || "");
  if (!projectId) return { token: null, reason: t.push.noProject };
  const result = await Notifications.getExpoPushTokenAsync({ projectId });
  return { token: result.data, reason: "" };
}

/**
 * Chuông cục bộ khi chưa có push. `inHost`: Partner chạy trong host ZhaoXi, kênh Android theo `orderAlertChannel`.
 * iOS luôn xin order_alert.wav: host đã đóng gói file thì phát chuông to, host cũ không có file thì iOS phát âm mặc định
 * (như push từ backend, vốn luôn ghi `sound: "order_alert.wav"`).
 */
export async function notifyNewOrder(order: { requestId: string; requestCode: string; customerName: string; kind?: PartnerOrderKind }, t: Copy, options: { inHost?: boolean; organizationId?: string } = {}) {
  const channelId = await orderAlertChannel(Boolean(options.inHost));
  await Notifications.scheduleNotificationAsync({
    content: {
      title: t.push.newOrder[order.kind || "food_delivery"],
      body: `${order.requestCode} · ${order.customerName}`,
      sound: ORDER_SOUND,
      categoryIdentifier: "ORDER_ACTIONS",
      // `organizationId`: chuông cục bộ của gian hàng vừa rời đi (đổi gian hàng theo push) không mở đơn ở gian hàng mới.
      data: { orderId: order.requestId, screen: "orders", ...(options.organizationId ? { organizationId: options.organizationId } : {}) },
    },
    trigger: Platform.OS === "android" ? { channelId } : null,
  });
}
