import Constants from "expo-constants";

const configured = String(process.env.EXPO_PUBLIC_API_URL || Constants.expoConfig?.extra?.apiUrl || "https://api.zhaoxi.trieuhymedia.net");
export const API_URL = configured.replace(/\/+$/, "");
export const APP_VERSION = Constants.expoConfig?.version || "1.0.0";
/** Customer website, for the terms and privacy pages linked from sign-in. */
export const WEB_URL = String(process.env.EXPO_PUBLIC_CUSTOMER_WEB_URL || Constants.expoConfig?.extra?.webUrl || "https://zhaoxi.trieuhymedia.net").replace(/\/+$/, "");
export const GOOGLE_WEB_CLIENT_ID = String(Constants.expoConfig?.extra?.googleWebClientId || "");
export const GOOGLE_IOS_CLIENT_ID = String(Constants.expoConfig?.extra?.googleIosClientId || "");
