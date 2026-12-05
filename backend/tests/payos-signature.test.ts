import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";
import { newPayosOrderCode, payosDescription } from "@/lib/payments/payos/order-code";
import { payosDataQueryString, signPayosData, signPayosPaymentRequest, verifyPayosDataSignature } from "@/lib/payments/payos/signature";

const KEY = "test-checksum-key-not-real";
const hmac = (message: string) => crypto.createHmac("sha256", KEY).update(message).digest("hex");

// Shape of a real PayOS webhook `data` object.
const webhookData = {
  orderCode: 1733385600123456,
  amount: 50000,
  description: "ZXAB12CD3",
  accountNumber: "12345678",
  reference: "FT24340123456",
  transactionDateTime: "2026-12-05 10:15:00",
  currency: "VND",
  paymentLinkId: "f1b2c3",
  code: "00",
  desc: "success",
  counterAccountBankId: "",
  counterAccountBankName: "Vietcombank",
  counterAccountName: null,
  counterAccountNumber: "0011001",
  virtualAccountName: null,
  virtualAccountNumber: "",
};

describe("PayOS signatures", () => {
  it("builds the data string PayOS signs: keys sorted, null as empty", () => {
    assert.equal(
      payosDataQueryString({ b: 2, a: "x", c: null, d: undefined, e: "" }),
      "a=x&b=2&c=&e=",
    );
    assert.equal(
      payosDataQueryString({ items: [{ quantity: 1, name: "Phở" }], amount: 1 }),
      'amount=1&items=[{"name":"Phở","quantity":1}]',
    );
  });

  it("signs a webhook body the way PayOS does and verifies it", () => {
    const expected = hmac(
      "accountNumber=12345678&amount=50000&code=00&counterAccountBankId=&counterAccountBankName=Vietcombank&counterAccountName=" +
        "&counterAccountNumber=0011001&currency=VND&desc=success&description=ZXAB12CD3&orderCode=1733385600123456" +
        "&paymentLinkId=f1b2c3&reference=FT24340123456&transactionDateTime=2026-12-05 10:15:00&virtualAccountName=&virtualAccountNumber=",
    );
    assert.equal(signPayosData(webhookData, KEY), expected);
    assert.equal(verifyPayosDataSignature(webhookData, expected, KEY), true);
    assert.equal(verifyPayosDataSignature(webhookData, expected.toUpperCase(), KEY), true);
  });

  it("rejects a tampered body, a wrong key and malformed signatures", () => {
    const signature = signPayosData(webhookData, KEY);
    assert.equal(verifyPayosDataSignature({ ...webhookData, amount: 5_000_000 }, signature, KEY), false);
    assert.equal(verifyPayosDataSignature({ ...webhookData, orderCode: 1 }, signature, KEY), false);
    assert.equal(verifyPayosDataSignature(webhookData, signature, "another-key"), false);
    assert.equal(verifyPayosDataSignature(webhookData, "", KEY), false);
    assert.equal(verifyPayosDataSignature(webhookData, "not-hex-zz", KEY), false);
    assert.equal(verifyPayosDataSignature(webhookData, signature.slice(0, 40), KEY), false);
    assert.equal(verifyPayosDataSignature(webhookData, undefined, KEY), false);
    assert.equal(verifyPayosDataSignature(null, signature, KEY), false);
    assert.equal(verifyPayosDataSignature([webhookData], signature, KEY), false);
  });

  it("signs a payment request in PayOS's fixed field order", () => {
    const input = { amount: 50000, cancelUrl: "https://x/c", description: "ZXAB12CD3", orderCode: 42, returnUrl: "https://x/r" };
    assert.equal(
      signPayosPaymentRequest(input, KEY),
      hmac("amount=50000&cancelUrl=https://x/c&description=ZXAB12CD3&orderCode=42&returnUrl=https://x/r"),
    );
  });
});

describe("PayOS order codes and descriptions", () => {
  it("draws positive safe integers, distinct per millisecond and draw", () => {
    const now = Date.UTC(2026, 11, 5);
    assert.equal(newPayosOrderCode(now, 7), now * 1000 + 7);
    assert.ok(Number.isSafeInteger(newPayosOrderCode()));
    assert.ok(newPayosOrderCode() > 0);
    const codes = new Set(Array.from({ length: 200 }, () => newPayosOrderCode()));
    assert.ok(codes.size > 150);
  });

  it("keeps the transfer content within 9 ASCII letters and digits", () => {
    assert.equal(payosDescription("ZX", "ZX-20261205-AB12CD34"), "ZXB12CD34");
    assert.equal(payosDescription("Phí", "đơn-1"), "PHIDON1");
    for (const value of [payosDescription("ZX", "ZX-20261205-AB12CD34"), payosDescription("ZHAOXI", "x"), payosDescription("", "")]) {
      assert.match(value, /^[A-Z0-9]{1,9}$/);
    }
  });
});
