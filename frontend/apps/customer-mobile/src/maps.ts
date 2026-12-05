import { Platform } from "react-native";

/**
 * Android draws maps with MapLibre + OpenFreeMap in a WebView (src/components/WebMap.tsx), like the web:
 * react-native-maps on Android is Google Maps, whose SDK needs an API key and crashes the app without one
 * (and does not run on phones without Google Play services). iOS keeps react-native-maps (Apple Maps).
 */
export const WEB_MAP = Platform.OS === "android";
