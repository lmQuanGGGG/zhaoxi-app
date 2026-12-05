import { and, eq, gt, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { organizations } from "@/db/schema";
import { partnerWebPushService } from "@/lib/services/partner-web-push-service";
import type { PartnerPushLanguage } from "@/lib/services/partner-push-copy";

/**
 * Platform fee of stores opened from a sign-up (onboarding):
 * - Admin approval starts a free trial of PLATFORM_TRIAL_MONTHS months (dates on the organization);
 * - PLATFORM_FEE_REMINDER_DAYS days before it ends the store is reminded once (push + banner in Partner);
 * - when it ends unpaid, the store stops taking new orders (nothing is deleted) until the fee is paid
 *   or Admin extends the trial;
 * - `markPlatformFeePaid` is what a payment confirmation (PayOS webhook) calls.
 * Stores with no trial dates (every store that existed before this, stores made by Admin) are exempt.
 */
export const PLATFORM_FEE_VND = 1_000_000;
export const PLATFORM_TRIAL_MONTHS = 2;
export const PLATFORM_FEE_REMINDER_DAYS = 7;
const DAY_MS = 24 * 3600 * 1000;

/** The database or a transaction of it: the PayOS webhook records a paid fee inside its own transaction. */
type Db = ReturnType<typeof getDb>;
export type PlatformFeeDb = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

export type PlatformFeeStatus = "exempt" | "trial" | "due_soon" | "overdue" | "paid";

export type PlatformFeeRow = {
  platformTrialStartedAt: Date | null;
  platformTrialEndsAt: Date | null;
  platformFeePaidAt: Date | null;
  platformFeeAmount?: number | null;
  platformFeePaymentRef?: string | null;
  platformFeeReminderSentAt?: Date | null;
};

export type PlatformFeeState = {
  status: PlatformFeeStatus;
  /** False only when overdue: the store keeps its data but takes no new orders. */
  acceptingOrders: boolean;
  trialStartedAt: string | null;
  trialEndsAt: string | null;
  /** Whole days until the trial ends (0 on the last day, negative once overdue); null when not on a trial. */
  daysLeft: number | null;
  paidAt: string | null;
  paymentRef: string | null;
  /** Fee to pay now (null when nothing is due). */
  amountDue: number | null;
  feeAmount: number;
};

export class PlatformFeeError extends Error {
  constructor(readonly code: string, readonly status = 422) {
    super(code);
    this.name = "PlatformFeeError";
  }
}

/** `start` plus whole calendar months; a day that does not exist in the target month becomes its last day (31 Jan + 1 → 28/29 Feb). */
export function addMonths(start: Date, months: number): Date {
  const out = new Date(start.getTime());
  const day = out.getUTCDate();
  out.setUTCDate(1);
  out.setUTCMonth(out.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(out.getUTCFullYear(), out.getUTCMonth() + 1, 0)).getUTCDate();
  out.setUTCDate(Math.min(day, lastDay));
  return out;
}

const iso = (value: Date | null | undefined) => (value ? new Date(value).toISOString() : null);

export function platformFeeState(row: PlatformFeeRow, now = new Date()): PlatformFeeState {
  const base = {
    trialStartedAt: iso(row.platformTrialStartedAt),
    trialEndsAt: iso(row.platformTrialEndsAt),
    paidAt: iso(row.platformFeePaidAt),
    paymentRef: row.platformFeePaymentRef ?? null,
    feeAmount: PLATFORM_FEE_VND,
  };
  if (row.platformFeePaidAt) return { ...base, status: "paid", acceptingOrders: true, daysLeft: null, amountDue: null };
  if (!row.platformTrialEndsAt) return { ...base, status: "exempt", acceptingOrders: true, daysLeft: null, amountDue: null };
  const remaining = new Date(row.platformTrialEndsAt).getTime() - now.getTime();
  const daysLeft = remaining > 0 ? Math.ceil(remaining / DAY_MS) - 1 : Math.floor(remaining / DAY_MS);
  if (remaining <= 0) return { ...base, status: "overdue", acceptingOrders: false, daysLeft, amountDue: PLATFORM_FEE_VND };
  const status = remaining <= PLATFORM_FEE_REMINDER_DAYS * DAY_MS ? "due_soon" : "trial";
  return { ...base, status, acceptingOrders: true, daysLeft, amountDue: status === "due_soon" ? PLATFORM_FEE_VND : null };
}

const feeColumns = {
  platformTrialStartedAt: organizations.platformTrialStartedAt,
  platformTrialEndsAt: organizations.platformTrialEndsAt,
  platformFeePaidAt: organizations.platformFeePaidAt,
  platformFeeAmount: organizations.platformFeeAmount,
  platformFeePaymentRef: organizations.platformFeePaymentRef,
  platformFeeReminderSentAt: organizations.platformFeeReminderSentAt,
};

/* ---------------------------------------------------------------- partner notices */

const money = PLATFORM_FEE_VND.toLocaleString("vi-VN");
const date = (value: Date) => value.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric" });

const NOTICE: Record<"reminder" | "overdue", Record<PartnerPushLanguage, { title: string; body: (ends: string) => string }>> = {
  reminder: {
    vi: { title: "⏰ Sắp hết thời gian dùng thử", body: (ends) => `Gian hàng dùng thử miễn phí đến ${ends}. Thanh toán phí sàn ${money} đ để tiếp tục nhận đơn.` },
    en: { title: "⏰ Your free trial ends soon", body: (ends) => `Your store's free trial ends on ${ends}. Pay the ${money} VND platform fee to keep taking orders.` },
    zh: { title: "⏰ 免费试用即将结束", body: (ends) => `店铺免费试用至 ${ends}。请支付平台费 ${money} 越南盾以继续接单。` },
    ko: { title: "⏰ 무료 체험이 곧 끝나요", body: (ends) => `매장 무료 체험이 ${ends}에 끝납니다. 계속 주문을 받으려면 플랫폼 이용료 ${money} VND를 결제하세요.` },
  },
  overdue: {
    vi: { title: "⛔ Gian hàng tạm ngưng nhận đơn", body: () => `Thời gian dùng thử đã hết. Thanh toán phí sàn ${money} đ để mở lại gian hàng, dữ liệu vẫn được giữ nguyên.` },
    en: { title: "⛔ Your store has stopped taking orders", body: () => `The free trial has ended. Pay the ${money} VND platform fee to reopen your store; all your data is kept.` },
    zh: { title: "⛔ 店铺已暂停接单", body: () => `免费试用已结束。支付平台费 ${money} 越南盾即可重新开店，数据完整保留。` },
    ko: { title: "⛔ 매장 주문 접수가 중지되었어요", body: () => `무료 체험이 끝났습니다. 플랫폼 이용료 ${money} VND를 결제하면 매장이 다시 열리며 데이터는 그대로 유지됩니다.` },
  },
};

const PAID_NOTICE: Record<PartnerPushLanguage, { title: string; body: string }> = {
  vi: { title: "✅ Đã nhận phí sàn", body: `ZhaoXi đã nhận ${money} đ phí sàn. Gian hàng tiếp tục nhận đơn bình thường.` },
  en: { title: "✅ Platform fee received", body: `ZhaoXi received the ${money} VND platform fee. Your store keeps taking orders.` },
  zh: { title: "✅ 已收到平台费", body: `赵喜已收到 ${money} 越南盾平台费，店铺继续正常接单。` },
  ko: { title: "✅ 플랫폼 이용료 결제 완료", body: `ZhaoXi가 플랫폼 이용료 ${money} VND를 받았어요. 매장은 계속 주문을 받습니다.` },
};

/** Push to the store once its fee is recorded as paid (after the payment transaction commits). */
export async function notifyPlatformFeePaid(organizationId: string) {
  await partnerWebPushService.sendStoreNotice(organizationId, {
    kind: "platform_fee_paid",
    title: (language) => PAID_NOTICE[language].title,
    body: (language) => PAID_NOTICE[language].body,
    tag: `zhaoxi-platform-fee-paid-${organizationId}`,
  });
}

async function notifyStore(organizationId: string, kind: "reminder" | "overdue", trialEndsAt: Date) {
  const copy = NOTICE[kind];
  const ends = date(trialEndsAt);
  await partnerWebPushService.sendStoreNotice(organizationId, {
    kind: kind === "reminder" ? "platform_fee_reminder" : "platform_fee_overdue",
    title: (language) => copy[language].title,
    body: (language) => copy[language].body(ends),
    tag: `zhaoxi-platform-fee-${kind}-${organizationId}`,
  });
}

/* ---------------------------------------------------------------- service */

export class PlatformFeeService {
  /** Starts the free trial of a store just created from an approved sign-up. Never restarts or shortens one. */
  async startTrial(organizationId: string, start = new Date()) {
    const [row] = await getDb().update(organizations)
      .set({ platformTrialStartedAt: start, platformTrialEndsAt: addMonths(start, PLATFORM_TRIAL_MONTHS), updatedAt: new Date() })
      .where(and(eq(organizations.id, organizationId), isNull(organizations.platformTrialEndsAt), isNull(organizations.platformFeePaidAt)))
      .returning(feeColumns);
    return row ? platformFeeState(row, start) : this.state(organizationId, start);
  }

  async state(organizationId: string, now = new Date(), db: PlatformFeeDb = getDb()): Promise<PlatformFeeState> {
    const [row] = await db.select(feeColumns).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
    if (!row) throw new PlatformFeeError("ORGANIZATION_NOT_FOUND", 404);
    return platformFeeState(row, now);
  }

  /** Order intake gate: an overdue store keeps its catalogue visible but refuses new orders. */
  async assertAcceptingOrders(organizationId: string, now = new Date()) {
    const state = await this.state(organizationId, now);
    if (!state.acceptingOrders) throw new PlatformFeeError("STORE_PLATFORM_FEE_OVERDUE", 409);
    return state;
  }

  /**
   * Sweep (lib/background-sweeps.ts and GET /api/platform-fee/cron). Each notice is claimed with one
   * conditional UPDATE … RETURNING, so overlapping runs and instances send it once; a failed push is not
   * retried (Partner still shows the banner from GET /api/partner-platform-fee).
   */
  async evaluate(now = new Date()) {
    const db = getDb();
    const soon = new Date(now.getTime() + PLATFORM_FEE_REMINDER_DAYS * DAY_MS);
    const reminders = await db.update(organizations)
      .set({ platformFeeReminderSentAt: now })
      .where(and(isNotNull(organizations.platformTrialEndsAt), isNull(organizations.platformFeePaidAt), isNull(organizations.platformFeeReminderSentAt), lte(organizations.platformTrialEndsAt, soon), gt(organizations.platformTrialEndsAt, now)))
      .returning({ id: organizations.id, trialEndsAt: organizations.platformTrialEndsAt });
    const overdue = await db.update(organizations)
      .set({ platformFeeOverdueNotifiedAt: now })
      .where(and(isNotNull(organizations.platformTrialEndsAt), isNull(organizations.platformFeePaidAt), isNull(organizations.platformFeeOverdueNotifiedAt), lte(organizations.platformTrialEndsAt, now)))
      .returning({ id: organizations.id, trialEndsAt: organizations.platformTrialEndsAt });
    for (const [kind, rows] of [["reminder", reminders], ["overdue", overdue]] as const) {
      for (const row of rows) {
        await notifyStore(row.id, kind, row.trialEndsAt!).catch((error) => console.error(`platform fee ${kind} push failed`, row.id, error));
      }
    }
    return { reminded: reminders.length, suspended: overdue.length };
  }

  /**
   * Records a paid platform fee (payment provider webhook, or Admin for a payment taken by hand). Idempotent:
   * a store already paid is left as it is, so a webhook delivered twice changes nothing.
   */
  async markPlatformFeePaid(organizationId: string, paymentRef: string, amount = PLATFORM_FEE_VND, paidAt = new Date(), db: PlatformFeeDb = getDb()) {
    const ref = String(paymentRef || "").trim().slice(0, 120);
    if (!ref) throw new PlatformFeeError("PLATFORM_FEE_PAYMENT_REF_REQUIRED");
    if (!Number.isInteger(amount) || amount < PLATFORM_FEE_VND) throw new PlatformFeeError("PLATFORM_FEE_AMOUNT_TOO_LOW");
    const [row] = await db.update(organizations)
      .set({ platformFeePaidAt: paidAt, platformFeePaymentRef: ref, platformFeeAmount: amount, updatedAt: new Date() })
      .where(and(eq(organizations.id, organizationId), isNull(organizations.platformFeePaidAt)))
      .returning(feeColumns);
    if (row) return { changed: true, state: platformFeeState(row, paidAt) };
    return { changed: false, state: await this.state(organizationId, paidAt, db) };
  }

  /**
   * Admin extends a trial by `days` from its end (or from today when it already ended). Clears the sent
   * notices so the store is reminded again before the new end. Exempt and paid stores have nothing to extend.
   */
  async extendTrial(organizationId: string, days: number, now = new Date()) {
    if (!Number.isInteger(days) || days < 1 || days > 366) throw new PlatformFeeError("PLATFORM_FEE_EXTEND_DAYS_INVALID");
    const current = await this.state(organizationId, now);
    if (current.status === "exempt") throw new PlatformFeeError("PLATFORM_FEE_EXEMPT");
    if (current.status === "paid") throw new PlatformFeeError("PLATFORM_FEE_ALREADY_PAID");
    const from = Math.max(now.getTime(), new Date(current.trialEndsAt!).getTime());
    const [row] = await getDb().update(organizations)
      .set({ platformTrialEndsAt: new Date(from + days * DAY_MS), platformFeeReminderSentAt: null, platformFeeOverdueNotifiedAt: null, updatedAt: new Date() })
      .where(and(eq(organizations.id, organizationId), isNull(organizations.platformFeePaidAt)))
      .returning(feeColumns);
    if (!row) throw new PlatformFeeError("PLATFORM_FEE_ALREADY_PAID");
    return platformFeeState(row, now);
  }

  /** Stores on the platform fee scheme for Admin, ending soonest first (exempt stores are left out). */
  async adminList(now = new Date()) {
    const rows = await getDb().select({ id: organizations.id, name: organizations.name, code: organizations.code, type: organizations.type, status: organizations.status, applicationId: sql<string | null>`${organizations.metadata}->>'onboardingApplicationId'`, ...feeColumns })
      .from(organizations)
      .where(isNotNull(organizations.platformTrialEndsAt))
      .orderBy(organizations.platformTrialEndsAt)
      .limit(500);
    return rows.map(({ platformTrialStartedAt, platformTrialEndsAt, platformFeePaidAt, platformFeeAmount, platformFeePaymentRef, platformFeeReminderSentAt, ...store }) => ({
      ...store,
      fee: platformFeeState({ platformTrialStartedAt, platformTrialEndsAt, platformFeePaidAt, platformFeeAmount, platformFeePaymentRef }, now),
      reminderSentAt: iso(platformFeeReminderSentAt),
    }));
  }
}

export const platformFeeService = new PlatformFeeService();
