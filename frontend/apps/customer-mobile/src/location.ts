import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";
import type { Point } from "./api/types";

// Shared "where am I" state used for nearby services and delivery quotes.
export type LocationState = { point: Point | null; label: string; status: "idle" | "locating" | "ready" | "denied" };

const KEY = "zhaoxi.location.v1";
let state: LocationState = { point: null, label: "", status: "idle" };
const listeners = new Set<() => void>();

function set(next: Partial<LocationState>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

export function useLocationState() {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => state);
}

export function getLocationState() {
  return state;
}

export const pointKey = (point: Point | null) => (point ? `${point.latitude.toFixed(3)}_${point.longitude.toFixed(3)}` : "none");

export async function hydrateLocation() {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(KEY)) || "null") as { point: Point; label: string } | null;
    if (saved?.point) set({ point: saved.point, label: saved.label || "", status: "ready" });
  } catch {
    // ignore corrupt cache
  }
}

export function setManualLocation(point: Point, label: string) {
  set({ point, label, status: "ready" });
  void AsyncStorage.setItem(KEY, JSON.stringify({ point, label })).catch(() => undefined);
}

export async function formatAddress(point: Point) {
  // Android's on-device geocoder needs the location permission and Google Play services, and can hang
  // without either; there Photon (same OpenStreetMap source as the search and the web) goes first.
  if (Platform.OS === "android") return (await photonReverse(point).catch(() => "")) || deviceReverse(point);
  return (await deviceReverse(point)) || photonReverse(point).catch(() => "");
}

/** On-device reverse geocoder, bounded so a geocoder that never answers cannot block the address. */
async function deviceReverse(point: Point) {
  try {
    const places = await Promise.race([Location.reverseGeocodeAsync(point), new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500))]);
    const place = places?.[0];
    return place ? [place.name, place.street && place.street !== place.name ? place.street : null, place.district || place.subregion, place.city || place.region].filter(Boolean).join(", ") : "";
  } catch {
    return "";
  }
}

/** Reverse lookup on Photon (OpenStreetMap), the same source as the address search: no key, no Play services. */
async function photonReverse({ latitude, longitude }: Point) {
  const response = await fetch(`https://photon.komoot.io/reverse?limit=1&lat=${latitude}&lon=${longitude}`, { headers: PHOTON_HEADERS });
  if (!response.ok) return "";
  const data = (await response.json()) as { features?: PhotonFeature[] };
  const p = data.features?.[0]?.properties;
  if (!p) return "";
  const street = p.street ? [p.housenumber, p.street].filter(Boolean).join(" ") : "";
  return [p.name, street && street !== p.name ? street : null, p.district || p.locality, p.city || p.county].filter(Boolean).join(", ");
}

/** Reads the current GPS position. Prompts for permission only when `prompt` is true. */
export async function locate(prompt = true): Promise<Point | null> {
  const permission = await Location.getForegroundPermissionsAsync();
  let granted = permission.granted;
  if (!granted && prompt && permission.canAskAgain) granted = (await Location.requestForegroundPermissionsAsync()).granted;
  if (!granted) {
    if (prompt) set({ status: "denied" });
    return null;
  }
  set({ status: "locating" });
  try {
    const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 });
    const position = last || (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    const point = { latitude: position.coords.latitude, longitude: position.coords.longitude };
    set({ point, status: "ready" });
    const label = await formatAddress(point);
    setManualLocation(point, label);
    return point;
  } catch {
    set({ status: state.point ? "ready" : "idle" });
    return null;
  }
}

/**
 * Photon refuses Android's default "okhttp/x" User-Agent with 403 (iOS's CFNetwork one passes), which left
 * address search and map-pin addresses empty on Android: every request names the app.
 */
const PHOTON_HEADERS = { Accept: "application/json", "User-Agent": "ZhaoXi/1.0 (vn.zhaoxi.app)" };

type PhotonFeature = { geometry: { coordinates: [number, number] }; properties: Record<string, string | undefined> };

// Search covers all of Vietnam; results near the customer's saved point (Đà Nẵng until one is set) rank first.
const VIETNAM_BBOX = "102.1,8.2,109.7,23.5";
const DA_NANG: Point = { latitude: 16.0544, longitude: 108.2022 };
const inVietnam = ({ latitude, longitude }: Point) => latitude >= 8.2 && latitude <= 23.5 && longitude >= 102.1 && longitude <= 109.7;

/** One Photon (OpenStreetMap) request over Vietnam: named places + streets, ~1 s (same source as the PWA). */
async function photonSearch(query: string, signal?: AbortSignal) {
  const near = state.point || DA_NANG;
  const url = `https://photon.komoot.io/api/?limit=10&bbox=${VIETNAM_BBOX}&lat=${near.latitude}&lon=${near.longitude}&location_bias_scale=0.2&q=${encodeURIComponent(query)}`;
  const response = await fetch(url, { signal, headers: PHOTON_HEADERS });
  if (!response.ok) throw new Error(`photon ${response.status}`);
  const data = (await response.json()) as { features?: PhotonFeature[] };
  const seen = new Set<string>();
  // The box also clips Laos, Cambodia and southern China: keep Vietnamese places only.
  return (data.features || []).filter((feature) => !feature.properties.countrycode || feature.properties.countrycode === "VN").map((feature) => {
    const p = feature.properties;
    const [longitude, latitude] = feature.geometry.coordinates;
    const street = p.street ? [p.housenumber, p.street].filter(Boolean).join(" ") : "";
    const label = [p.name, street && street !== p.name ? street : null, p.district || p.locality, p.city || p.county, p.state].filter(Boolean).join(", ");
    return { latitude, longitude, label };
  }).filter((item) => item.label && !seen.has(item.label) && seen.add(item.label)).slice(0, 5);
}

/** Address search: Photon first (fast, POI-aware); the on-device geocoder is the fallback. */
export async function searchAddress(query: string, signal?: AbortSignal): Promise<Array<Point & { label: string }>> {
  if (!query.trim()) return [];
  try {
    const results = await photonSearch(query.trim(), signal);
    if (results.length) return results;
  } catch (error) {
    if (signal?.aborted) throw error;
  }
  try {
    const results = (await Location.geocodeAsync(`${query}, Việt Nam`)).filter(inVietnam);
    return Promise.all(results.slice(0, 3).map(async (result) => {
      const point = { latitude: result.latitude, longitude: result.longitude };
      return { ...point, label: (await formatAddress(point)) || query };
    }));
  } catch {
    return [];
  }
}
