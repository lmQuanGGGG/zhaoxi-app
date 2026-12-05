import assert from "node:assert/strict";
import { test } from "node:test";
import { formatFee, platformFeeCopy, platformFeeNeedsBanner, type PlatformFeeState } from "../src/platform-fee";

const base: PlatformFeeState = { status: "trial", acceptingOrders: true, trialStartedAt: null, trialEndsAt: null, daysLeft: 10, paidAt: null, paymentRef: null, amountDue: null, feeAmount: 1_000_000 };

test("platform fee copy exists in every app language with the same keys", () => {
  const keys = Object.keys(platformFeeCopy["vi-VN"]).sort();
  for (const [locale, copy] of Object.entries(platformFeeCopy)) {
    assert.deepEqual(Object.keys(copy).sort(), keys, locale);
    assert.ok(copy.pay(formatFee(1_000_000, "vi-VN")).length > 0, locale);
  }
});

test("fee is written the Vietnamese way in Vietnamese and as VND elsewhere", () => {
  assert.equal(formatFee(1_000_000, "vi-VN"), "1.000.000đ");
  assert.equal(formatFee(1_000_000, "en-US"), "1,000,000 VND");
});

test("banner only for trial, due soon and overdue stores", () => {
  for (const status of ["trial", "due_soon", "overdue"] as const) assert.equal(platformFeeNeedsBanner({ ...base, status }), true, status);
  for (const status of ["exempt", "paid"] as const) assert.equal(platformFeeNeedsBanner({ ...base, status }), false, status);
  assert.equal(platformFeeNeedsBanner(null), false);
});
