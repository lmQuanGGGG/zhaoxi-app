import crypto from "node:crypto";

// PayOS signs with HMAC-SHA256 (hex) keyed by the channel's checksum key.
//
// - Payment request: "amount=..&cancelUrl=..&description=..&orderCode=..&returnUrl=.." (fixed order).
// - Webhook / response `data`: keys sorted alphabetically, "key=value" joined with "&";
//   null/undefined become "", arrays are JSON with each element's keys sorted.
// This mirrors PayOS's own SDK (`createSignatureFromObj`) so both sides build the same string.

type Json = Record<string, unknown>;

function hmac(message: string, checksumKey: string) {
  return crypto.createHmac("sha256", checksumKey).update(message, "utf8").digest("hex");
}

function sortByKey<T>(value: T): T {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  return Object.keys(value as Json).sort().reduce<Json>((sorted, key) => {
    sorted[key] = (value as Json)[key];
    return sorted;
  }, {}) as T;
}

/** The exact "key=value&..." string PayOS signs for a data object. */
export function payosDataQueryString(data: Json): string {
  const sorted = sortByKey(data);
  return Object.keys(sorted)
    .filter((key) => sorted[key] !== undefined)
    .map((key) => {
      let value: unknown = sorted[key];
      if (Array.isArray(value)) value = JSON.stringify(value.map((item) => sortByKey(item)));
      if (value === null || value === undefined || value === "undefined" || value === "null") value = "";
      return `${key}=${value}`;
    })
    .join("&");
}

export function signPayosData(data: Json, checksumKey: string) {
  return hmac(payosDataQueryString(data), checksumKey);
}

export function signPayosPaymentRequest(
  input: { amount: number; cancelUrl: string; description: string; orderCode: number; returnUrl: string },
  checksumKey: string,
) {
  const message = `amount=${input.amount}&cancelUrl=${input.cancelUrl}&description=${input.description}&orderCode=${input.orderCode}&returnUrl=${input.returnUrl}`;
  return hmac(message, checksumKey);
}

function constantTimeEqualHex(a: string, b: string) {
  if (!/^[0-9a-f]+$/i.test(a) || !/^[0-9a-f]+$/i.test(b)) return false;
  const left = Buffer.from(a.toLowerCase(), "hex");
  const right = Buffer.from(b.toLowerCase(), "hex");
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

/** True only when `signature` is PayOS's HMAC of `data` under this checksum key. */
export function verifyPayosDataSignature(data: unknown, signature: unknown, checksumKey: string) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  if (typeof signature !== "string" || !signature) return false;
  return constantTimeEqualHex(signPayosData(data as Json, checksumKey), signature);
}
