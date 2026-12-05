"use client";
import { useSyncExternalStore } from "react";

/**
 * New orders the partner has not handled yet, as last seen by PartnerOrderAlerts' polling.
 * The right-edge order tab (PartnerOrderSystemNotifications) shows it as a count on its bell.
 */
let count = 0;
const listeners = new Set<() => void>();

export function setNewOrderCount(next: number) {
  const value = Math.max(0, Math.floor(next) || 0);
  if (value === count) return;
  count = value;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useNewOrderCount() {
  return useSyncExternalStore(subscribe, () => count, () => 0);
}

/** Asks PartnerOrderAlerts to poll now (the tab was pressed), instead of waiting for the next interval. */
export const NEW_ORDER_POLL_EVENT = "zhaoxi:new-order-poll";
