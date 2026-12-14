import Constants from "expo-constants";
import { NativeModules, Platform, TurboModuleRegistry } from "react-native";

// Giống app ZhaoXi (customer-mobile/src/google-sign-in.ts). Chỉ App.tsx (app Partner độc lập) import file này:
// mini app Partner chạy trong host ZhaoXi không được kèm thư viện native ngoài danh sách shared.
type GoogleModule = typeof import("@react-native-google-signin/google-signin");

const extra = (Constants.expoConfig?.extra ?? {}) as { googleWebClientId?: string; googleIosClientId?: string };
const GOOGLE_WEB_CLIENT_ID = String(extra.googleWebClientId || "");
const GOOGLE_IOS_CLIENT_ID = String(extra.googleIosClientId || "");

let loaded: GoogleModule | null | undefined;
let configured = false;

// Bản build thiếu module native (Expo Go, bản cũ) thì React Native báo lỗi nặng thay vì ném lỗi: kiểm tra trước.
function nativeModulePresent() {
  return Boolean(TurboModuleRegistry.get("RNGoogleSignin") ?? NativeModules.RNGoogleSignin);
}

function load(): GoogleModule | null {
  if (loaded !== undefined) return loaded;
  if (!nativeModulePresent()) {
    loaded = null;
    return loaded;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    loaded = require("@react-native-google-signin/google-signin") as GoogleModule;
  } catch {
    loaded = null;
  }
  return loaded;
}

/** iOS cần client iOS riêng của app Partner (vn.zhaoxi.partner); chưa có thì ẩn nút Google trên iOS. */
export function googleSignInAvailable() {
  if (Platform.OS === "web" || !GOOGLE_WEB_CLIENT_ID) return false;
  if (Platform.OS === "ios" && !GOOGLE_IOS_CLIENT_ID) return false;
  return Boolean(load());
}

/** Mở bảng chọn tài khoản Google, trả ID token cho backend; người dùng đóng bảng thì trả null. */
export async function getGoogleIdToken(): Promise<string | null> {
  const google = load();
  if (!google) throw new Error("GOOGLE_UNAVAILABLE");
  const { GoogleSignin, isCancelledResponse, isErrorWithCode, statusCodes } = google;
  if (!configured) {
    // webClientId: audience của ID token là web client trên cả hai hệ (backend đã chấp nhận client này).
    GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID, iosClientId: GOOGLE_IOS_CLIENT_ID || undefined, scopes: ["email", "profile"] });
    configured = true;
  }
  try {
    if (Platform.OS === "android") await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    // Luôn cho chọn tài khoản, không tự dùng lại tài khoản lần trước.
    await GoogleSignin.signOut().catch(() => null);
    const response = await GoogleSignin.signIn();
    if (isCancelledResponse(response)) return null;
    const idToken = response.data.idToken;
    if (!idToken) throw new Error("GOOGLE_NO_ID_TOKEN");
    return idToken;
  } catch (error) {
    if (isErrorWithCode(error) && (error.code === statusCodes.SIGN_IN_CANCELLED || error.code === statusCodes.IN_PROGRESS)) return null;
    throw error;
  }
}
