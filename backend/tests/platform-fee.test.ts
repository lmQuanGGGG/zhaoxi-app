// Platform fee rules without a database: trial length, reminder window, suspension, paid/exempt stores.
import assert from "node:assert/strict";
import { test } from "node:test";
import { PLATFORM_FEE_VND, addMonths, platformFeeState } from "@/lib/services/platform-fee-service";

const day = 24 * 3600 * 1000;
const start = new Date("2026-12-05T03:00:00.000Z");
const ends = addMonths(start, 2);
const row = { platformTrialStartedAt: start, platformTrialEndsAt: ends, platformFeePaidAt: null };

test("the trial lasts two calendar months", () => {
  assert.equal(ends.toISOString(), "2027-02-05T03:00:00.000Z");
  assert.equal(addMonths(new Date("2026-12-31T00:00:00Z"), 2).toISOString(), "2027-02-28T00:00:00.000Z");
  assert.equal(addMonths(new Date("2027-12-31T00:00:00Z"), 2).toISOString(), "2028-02-29T00:00:00.000Z");
});

test("a store on trial takes orders and owes nothing yet", () => {
  const state = platformFeeState(row, new Date(start.getTime() + 10 * day));
  assert.equal(state.status, "trial");
  assert.equal(state.acceptingOrders, true);
  assert.equal(state.amountDue, null);
});

test("seven days before the end the fee is due", () => {
  const state = platformFeeState(row, new Date(ends.getTime() - 7 * day));
  assert.equal(state.status, "due_soon");
  assert.equal(state.amountDue, PLATFORM_FEE_VND);
  assert.equal(state.acceptingOrders, true);
  assert.equal(platformFeeState(row, new Date(ends.getTime() - 7 * day - 1)).status, "trial");
  assert.equal(platformFeeState(row, new Date(ends.getTime() - 1000)).daysLeft, 0);
});

test("after the end an unpaid store stops taking orders", () => {
  const state = platformFeeState(row, new Date(ends.getTime() + 1));
  assert.equal(state.status, "overdue");
  assert.equal(state.acceptingOrders, false);
  assert.equal(state.amountDue, PLATFORM_FEE_VND);
});

test("paid and exempt stores always take orders", () => {
  const later = new Date(ends.getTime() + 30 * day);
  assert.equal(platformFeeState({ ...row, platformFeePaidAt: start }, later).status, "paid");
  const exempt = platformFeeState({ platformTrialStartedAt: null, platformTrialEndsAt: null, platformFeePaidAt: null }, later);
  assert.equal(exempt.status, "exempt");
  assert.equal(exempt.acceptingOrders, true);
});
