"use client";

import { fetchWithSWR, setCached } from "./client-cache";

export type NotificationPreferences = {
  orderEnabled?: boolean;
  housingEnabled?: boolean;
  travelEnabled?: boolean;
  paymentEnabled?: boolean;
  savedSearchEnabled?: boolean;
  [key: string]: unknown;
};

const CACHE_KEY = "customer_notification_preferences";

/**
 * Preferences change only from the notification center, yet every page's background
 * alert pollers need them. Share one cached, deduplicated copy instead of re-fetching
 * on every poll.
 */
export async function loadNotificationPreferences(): Promise<NotificationPreferences> {
  const { data } = await fetchWithSWR<NotificationPreferences>(
    CACHE_KEY,
    async () => {
      const response = await fetch("/api/customer-notifications/preferences", { cache: "no-store" });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) throw new Error("NOTIFICATION_PREFERENCES_UNAVAILABLE");
      return (payload.data || {}) as NotificationPreferences;
    },
    { ttlMs: 5 * 60_000 },
  );
  return data;
}

export function rememberNotificationPreferences(preferences: NotificationPreferences) {
  setCached(CACHE_KEY, preferences);
}
