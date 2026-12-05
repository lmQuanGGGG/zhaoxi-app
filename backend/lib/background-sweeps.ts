import { after } from "next/server";
import { completeExpiredOrders } from "@/lib/order-timers";
import { housingAppointmentReminderService } from "@/lib/services/housing-appointment-reminder-service";
import { travelReminderService } from "@/lib/services/travel-reminder-service";
import { paymentNotificationAutomationService } from "@/lib/services/payment-notification-automation-service";
import { platformFeeService } from "@/lib/services/platform-fee-service";
import { sweepPayosLinks, sweepUnpaidPayosOrders } from "@/lib/payments/payos";
import { supportChatService } from "@/lib/services/support-chat-service";

// Customer, partner and admin apps poll notifications every few seconds. The
// timer and reminder sweeps scan service_requests, so they run after the
// response is sent and at most once per interval per instance; the events they
// create show up on the next poll. Each sweep is idempotent (CAS updates and
// advisory locks), so overlapping instances stay safe.
const SWEEP_INTERVAL_MS = 15_000;

function throttled(task: () => Promise<void>) {
  let lastStartedAt = 0;
  let running: Promise<void> | null = null;
  return async () => {
    if (running || Date.now() - lastStartedAt < SWEEP_INTERVAL_MS) return;
    lastStartedAt = Date.now();
    running = task().finally(() => { running = null; });
    await running;
  };
}

const sweeps: Array<[name: string, run: () => Promise<unknown>]> = [
  ["order timer", () => completeExpiredOrders()],
  ["housing appointment reminder", () => housingAppointmentReminderService.evaluate()],
  ["travel reminder", () => travelReminderService.evaluate()],
  ["payment notification automation", () => paymentNotificationAutomationService.evaluate()],
  ["platform fee", () => platformFeeService.evaluate()],
  ["payos expiry", () => runPayosSweep()],
  ["support zalo fallback", () => supportChatService.sweepZaloFallback()],
];

// Expired QR orders are cancelled and late webhooks reconciled even when nobody has the order open.
async function runPayosSweep() {
  await sweepPayosLinks();
  await sweepUnpaidPayosOrders();
}

const runNotificationSweeps = throttled(async () => {
  for (const [name, run] of sweeps) {
    await run().catch((error) => console.error(`${name} sweep failed`, error));
  }
});

const runOrderTimerSweep = throttled(async () => {
  await completeExpiredOrders().catch((error) => console.error("order timer sweep failed", error));
  await runPayosSweep().catch((error) => console.error("payos sweep failed", error));
});

// After the response inside a request; outside one (scripts, tests) start it right away.
function schedule(task: () => Promise<void>) {
  try { after(task); } catch { void task(); }
}

export function scheduleNotificationSweeps() {
  schedule(runNotificationSweeps);
}

// Support chat pages (mini app, admin inbox, unread badge) poll too: they run the Zalo fallback sweep
// so a waiting customer gets the Zalo number on time even when nobody has the notification feed open.
// /api/support-chat/cron runs the same sweep for a scheduler.
const runSupportSweep = throttled(() =>
  supportChatService.sweepZaloFallback().then(() => undefined).catch((error) => console.error("support zalo fallback sweep failed", error)));

export function scheduleSupportSweep() {
  try {
    after(runSupportSweep);
  } catch {
    // Outside a request (scripts, tests) there is no response to run after; the cron route covers it.
  }
}

export function scheduleOrderTimerSweep() {
  schedule(runOrderTimerSweep);
}
