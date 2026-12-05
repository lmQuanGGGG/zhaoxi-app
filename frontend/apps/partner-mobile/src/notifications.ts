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
  return record.screen === "orders" || record.screen === "messages" || record.screen === "platform-fee";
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

/** Gọi lại khi đổi ngôn ngữ: nút trên thông báo và tên kênh Android (cùng id) được đặt lại theo ngôn ngữ mới. */
export async function configureNotifications(t: Copy) {
  await Notifications.setNotificationCategoryAsync("ORDER_ACTIONS", [
    { identifier: "OPEN_ORDER", buttonTitle: t.push.openOrder, options: { opensAppToForeground: true } },
  ]);
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("new-orders", {
      name: t.push.ordersChannel,
      description: t.push.ordersChannelDesc,
      importance: Notifications.AndroidImportance.MAX,
      sound: "order_alert.wav",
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

/** `customSound: false` trong host ZhaoXi: bản build của host không có order_alert.wav, dùng âm mặc định. */
export async function notifyNewOrder(order: { requestId: string; requestCode: string; customerName: string; kind?: PartnerOrderKind }, t: Copy, options: { customSound?: boolean; organizationId?: string } = {}) {
  await Notifications.scheduleNotificationAsync({
    content: {
      title: t.push.newOrder[order.kind || "food_delivery"],
      body: `${order.requestCode} · ${order.customerName}`,
      sound: options.customSound === false ? "default" : "order_alert.wav",
      categoryIdentifier: "ORDER_ACTIONS",
      // `organizationId`: chuông cục bộ của gian hàng vừa rời đi (đổi gian hàng theo push) không mở đơn ở gian hàng mới.
      data: { orderId: order.requestId, screen: "orders", ...(options.organizationId ? { organizationId: options.organizationId } : {}) },
    },
    trigger: Platform.OS === "android" ? { channelId: "new-orders" } : null,
  });
}
