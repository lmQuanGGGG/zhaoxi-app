import crypto from "node:crypto";

// PayOS identifies a payment by `orderCode`: a positive integer, unique per payment channel,
// at most Number.MAX_SAFE_INTEGER. Ours is milliseconds since epoch × 1000 + 3 random digits
// (~1.8e15 today, safe until year 2255). The database enforces uniqueness on our side
// (payos_payment_links.order_code) and PayOS code 231 makes the creator retry with a new one,
// which also covers a channel shared with another project.

export function newPayosOrderCode(now = Date.now(), random = crypto.randomInt(0, 1000)) {
  const code = Math.floor(now) * 1000 + random;
  if (!Number.isSafeInteger(code) || code <= 0) throw new Error("PAYOS_ORDER_CODE_OVERFLOW");
  return code;
}

export function isPayosOrderCode(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

/**
 * Transfer content shown in the banking app. PayOS allows 25 characters, but accounts not linked
 * through PayOS's bank partners only carry 9, so stay within 9: ASCII letters and digits only.
 */
export function payosDescription(prefix: string, reference: string) {
  const clean = (value: string) => value.replace(/đ/g, "d").replace(/Đ/g, "D").normalize("NFD").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const head = clean(prefix).slice(0, 4);
  const tail = clean(reference).slice(-(9 - head.length));
  return `${head}${tail}`.slice(0, 9) || "ZHAOXI";
}
