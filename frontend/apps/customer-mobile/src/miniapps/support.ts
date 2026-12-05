import { useCallback } from "react";
import { useMiniAppAccess } from "./access";
import { findMiniApp, isMiniAppRunnable, SUPPORT_MINIAPP_ID } from "./registry";

/**
 * Lối vào mini app "Hỗ trợ ZhaoXi". `available` false khi mini app chưa được phát hành cho nền tảng này
 * (hoặc bị tắt / ngoài quyền): khi đó các màn dùng chat native (`/support`, `/chat/support:<id>`), vẫn nói
 * chuyện với cùng backend `customer_support_threads`.
 */
export function useSupportMiniApp() {
  const access = useMiniAppAccess();
  const entry = findMiniApp(SUPPORT_MINIAPP_ID);
  const available = access.ready && isMiniAppRunnable(entry) && access.canOpen(entry);
  const href = useCallback((params: Record<string, string | undefined> = {}) => supportMiniAppHref(params), []);
  return { ready: access.ready, available, href };
}

/** `/miniapp/zhaoxi.support?thread=…` (tham số rỗng bị bỏ). */
export function supportMiniAppHref(params: Record<string, string | undefined> = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  const text = query.toString();
  return `/miniapp/${SUPPORT_MINIAPP_ID}${text ? `?${text}` : ""}`;
}

/** Không phải hook: cho push. Danh mục backend đã áp (cache persister) thì mục có `release`. */
export function supportMiniAppRunnable() {
  return isMiniAppRunnable(findMiniApp(SUPPORT_MINIAPP_ID));
}
