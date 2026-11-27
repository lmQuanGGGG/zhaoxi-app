import Constants from "expo-constants";
import { Linking, Platform } from "react-native";
import type { Point } from "./api/types";

/**
 * Whether this build can draw a native map. iOS uses Apple Maps (no key). On Android react-native-maps
 * draws Google Maps, whose SDK crashes the app as soon as a map mounts when the build has no API key, so
 * every map checks this first and shows {@link MapFallback} instead (see app.config.ts `androidMaps`).
 */
export const NATIVE_MAP = Platform.OS !== "android" || Constants.expoConfig?.extra?.androidMaps === true;

/** Opens a point in the phone's own maps app (Apple Maps / Google Maps / any geo: handler), web as a last resort. */
export async function openInMaps(point: Point, label?: string | null) {
  const at = `${point.latitude},${point.longitude}`;
  const name = encodeURIComponent(label || at);
  const native = Platform.OS === "ios" ? `http://maps.apple.com/?ll=${at}&q=${name}` : `geo:${at}?q=${at}(${name})`;
  try {
    await Linking.openURL(native);
  } catch {
    await Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${at}`).catch(() => undefined);
  }
}
