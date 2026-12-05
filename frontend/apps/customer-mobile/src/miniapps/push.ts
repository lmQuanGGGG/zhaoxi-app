import AsyncStorage from "@react-native-async-storage/async-storage";
import type { MiniAppPushToken } from "@zhaoxi/miniapp-sdk";
import { useQuery } from "@tanstack/react-query";
import * as Application from "expo-application";
import { useEffect } from "react";
import { Platform } from "react-native";
import { ApiError, getAuth, isGuest, request } from "../api/client";
import { getAccountAccess } from "../api/endpoints";
import { useSession } from "../hooks";
import { getExpoPushToken, PARTNER_ORDER_CHANNEL } from "../notifications";
import { keys } from "../query";
import { isPartnerAccount } from "./access";
import { PARTNER_MINIAPP_ID } from "./registry";

/**
 * Push token của host cấp cho mini app (`bridge.getPushToken`, quyền `notifications.push`).
 *
 * Mini app đăng ký token với backend bằng phiên riêng của nó (Partner: `/api/partner-push/mobile` bằng phiên
 * partner), nên host không tự gỡ được qua phiên đó. Host ghi lại "token này đã giao cho mini app X, khi đang là
 * người dùng U" và gỡ đăng ký bằng phiên của chính host khi:
 * - người dùng đăng xuất (trước khi bỏ phiên, xem `ui/chrome.tsx`);
 * - phiên host đổi sang người khác / guest (đăng nhập tài khoản khác, refresh hỏng);
 * - `/api/account/me` cho thấy tài khoản không còn là đối tác.
 * Gỡ hỏng (mất mạng) thì giữ bản ghi, thử lại ở lần kế tiếp. Backend còn lọc thành viên gian hàng lúc gửi,
 * nên nhân viên bị gỡ khỏi gian hàng không nhận push dù máy chưa kịp gỡ.
 *
 * Host cũng tự đăng ký token đó bằng phiên của chính mình ngay khi biết tài khoản là thành viên gian hàng
 * (`claimPartnerPush`): chủ gian hàng đăng nhập ZhaoXi là nhận thông báo đơn, không cần mở mini app trước.
 */
const GRANT_KEY = "zhaoxi.miniapp.push.v1";
type PushGrant = { token: string; userId: string; miniapps: string[] };

/** Đường gỡ đăng ký của từng mini app (DELETE `{ expoPushToken }`, backend nhận phiên host). */
const RELEASE_PATH: Readonly<Record<string, string>> = { [PARTNER_MINIAPP_ID]: "/api/partner-push/mobile" };

const platform = (): MiniAppPushToken["platform"] => (Platform.OS === "android" ? "android" : "ios");

async function readGrant(): Promise<PushGrant | null> {
  try {
    const raw = await AsyncStorage.getItem(GRANT_KEY);
    const value = raw ? (JSON.parse(raw) as Partial<PushGrant>) : null;
    if (!value?.token || !value.userId || !Array.isArray(value.miniapps)) return null;
    return { token: value.token, userId: value.userId, miniapps: value.miniapps.filter((id): id is string => typeof id === "string") };
  } catch {
    return null;
  }
}

/** `bridge.getPushToken` cho mini app `miniappId` (quyền đã kiểm ở bridge). */
export async function getMiniAppPushToken(miniappId: string): Promise<MiniAppPushToken> {
  const auth = getAuth();
  if (!auth || isGuest(auth)) return { token: null, platform: platform(), reason: "signed-out" };
  const { token, status } = await getExpoPushToken(true);
  if (!token) return { token: null, platform: platform(), reason: status.reason || "error" };
  const previous = await readGrant();
  // Token đổi (cài lại app) hoặc người dùng khác: bản ghi cũ phải gỡ trước, không thì máy giữ đăng ký mồ côi.
  if (previous && (previous.token !== token || previous.userId !== auth.session.userId)) await releaseMiniAppPush();
  const current = await readGrant();
  const miniapps = current ? [...new Set([...current.miniapps, miniappId])] : [miniappId];
  await AsyncStorage.setItem(GRANT_KEY, JSON.stringify({ token, userId: auth.session.userId, miniapps } satisfies PushGrant));
  return { token, platform: platform(), reason: "" };
}

/**
 * Mã máy gửi kèm đăng ký, giống hệt mini app / app Partner gửi (`PartnerApp.tsx`): backend gộp theo mã này để
 * một iPhone cài cả hai app chỉ kêu một lần.
 */
async function vendorDeviceId() {
  try {
    return (Platform.OS === "android" ? Application.getAndroidId() : await Application.getIosIdForVendorAsync()) || "";
  } catch {
    return "";
  }
}

/**
 * Host tự đăng ký nhận thông báo gian hàng cho máy này (POST `/api/partner-push/mobile` bằng phiên host; backend
 * chỉ nhận khi tài khoản là thành viên đang hoạt động của một gian hàng). Không hỏi quyền thông báo: chưa cấp
 * quyền thì bỏ qua, mini app sẽ hỏi khi được mở. Không ném lỗi; hỏng thì lần mở app sau thử lại.
 */
async function claimPartnerPush(userId: string) {
  const { token } = await getExpoPushToken(false);
  if (!token) return;
  const previous = await readGrant();
  if (previous && (previous.token !== token || previous.userId !== userId)) await releaseMiniAppPush();
  try {
    // `orderChannel`: bản host này có kênh Android chuông to (`notifications.ts`); backend gửi đơn mới vào đó thay vì
    // `new-orders` của bản cũ. Mini app đăng ký cùng token mà không ghi kênh thì backend giữ nguyên.
    const body = { expoPushToken: token, platform: platform(), deviceId: await vendorDeviceId(), orderChannel: PARTNER_ORDER_CHANNEL };
    await request("/api/partner-push/mobile", { method: "POST", body: JSON.stringify(body) });
  } catch {
    return;
  }
  // Phiên đã đổi trong lúc chờ mạng (đăng xuất, đổi tài khoản): đăng ký vừa tạo thuộc về người cũ, gỡ luôn bằng
  // phiên hiện tại (backend gỡ theo token); guard sẽ đăng ký lại nếu người mới cũng là thành viên gian hàng.
  const auth = getAuth();
  if (!auth || isGuest(auth) || auth.session.userId !== userId) {
    await request(RELEASE_PATH[PARTNER_MINIAPP_ID], { method: "DELETE", body: JSON.stringify({ expoPushToken: token }) }).catch(() => undefined);
    return;
  }
  const current = await readGrant();
  const miniapps = current ? [...new Set([...current.miniapps, PARTNER_MINIAPP_ID])] : [PARTNER_MINIAPP_ID];
  await AsyncStorage.setItem(GRANT_KEY, JSON.stringify({ token, userId, miniapps } satisfies PushGrant));
}

let releasing: Promise<void> | null = null;

/** Gỡ token của máy khỏi backend của mọi mini app đã nhận nó. Không ném lỗi; hỏng thì giữ phần còn lại để thử lại. */
export function releaseMiniAppPush(): Promise<void> {
  releasing ??= (async () => {
    const grant = await readGrant();
    if (!grant) return;
    const left: string[] = [];
    for (const miniappId of grant.miniapps) {
      const path = RELEASE_PATH[miniappId];
      if (!path) continue;
      try {
        await request(path, { method: "DELETE", body: JSON.stringify({ expoPushToken: grant.token }) });
      } catch (error) {
        // 4xx khác 401/408/429 không bao giờ thành công khi thử lại (token sai dạng…): coi như đã gỡ.
        const status = error instanceof ApiError ? error.status : 0;
        if (!(status >= 400 && status < 500 && ![401, 408, 429].includes(status))) left.push(miniappId);
      }
    }
    if (left.length) await AsyncStorage.setItem(GRANT_KEY, JSON.stringify({ ...grant, miniapps: left } satisfies PushGrant));
    else await AsyncStorage.removeItem(GRANT_KEY);
  })().finally(() => {
    releasing = null;
  });
  return releasing;
}

/**
 * Gắn ở gốc app: gỡ đăng ký push của mini app khi phiên đổi người hoặc tài khoản không còn là đối tác, và đăng ký
 * nhận thông báo gian hàng cho máy này khi tài khoản là thành viên gian hàng (mỗi lần mở app / đổi phiên một lần).
 */
export function useMiniAppPushGuard() {
  const { userId, guest } = useSession();
  const signedIn = Boolean(userId) && !guest;
  // Cùng khoá với `useMiniAppAccess`: không gọi thêm request.
  const account = useQuery({ queryKey: keys.accountAccess(userId), queryFn: getAccountAccess, enabled: signedIn, staleTime: 5 * 60_000 });
  const notPartner = signedIn && account.isSuccess && !isPartnerAccount(account.data);
  // Chỉ thành viên gian hàng đang hoạt động: backend từ chối người chỉ có vai trò partner mà chưa gắn gian hàng.
  const storeMember = signedIn && account.isSuccess && account.data.organizations.some((organization) => (organization.status ?? "active") === "active");
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    void readGrant().then(async (grant) => {
      if (!alive) return;
      if (grant && (grant.userId !== userId || guest || notPartner)) await releaseMiniAppPush();
      if (alive && storeMember) await claimPartnerPush(userId);
    });
    return () => {
      alive = false;
    };
  }, [userId, guest, notPartner, storeMember]);
}
