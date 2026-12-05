import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_PARTNER_ORDER_CHANNEL,
  partnerOrderChannelFromRequest,
  partnerOrderChannelOfDevice,
  pickPartnerPushTargets,
  storeAlertTitle,
  type PartnerPushDeviceRow,
} from "@/lib/services/partner-mobile-push-targets";

const at = (minute: number) => new Date(Date.UTC(2026, 10, 4, 8, minute));
const row = (id: string, token: string, deviceId: string | null, minute: number): PartnerPushDeviceRow => ({ id, token, deviceId, updatedAt: at(minute) });

describe("pickPartnerPushTargets", () => {
  it("sends once per token", () => {
    const picked = pickPartnerPushTargets([row("a", "T1", null, 1), row("b", "T1", null, 2), row("c", "T2", null, 3)]);
    assert.deepEqual(picked.map((x) => x.token).sort(), ["T1", "T2"]);
  });

  it("standalone Partner app and ZhaoXi host on one iPhone (same identifierForVendor): the newest registration wins", () => {
    const standalone = row("partner-app", "ExponentPushToken[partner]", "IDFV-1", 5);
    const host = row("host-app", "ExponentPushToken[host]", "IDFV-1", 9);
    assert.deepEqual(pickPartnerPushTargets([standalone, host]).map((x) => x.id), ["host-app"]);
    const reopened = { ...standalone, updatedAt: at(12) };
    assert.deepEqual(pickPartnerPushTargets([reopened, host]).map((x) => x.id), ["partner-app"]);
  });

  it("different devices, missing or generic device ids are never merged", () => {
    const picked = pickPartnerPushTargets([
      row("a", "T1", "IDFV-1", 1),
      row("b", "T2", "IDFV-2", 2),
      row("c", "T3", null, 3),
      row("d", "T4", null, 4),
      row("e", "T5", "partner-ios", 5),
      row("f", "T6", "partner-ios", 6),
      row("g", "T7", "  ", 7),
    ]);
    assert.equal(picked.length, 7);
  });
});

describe("Android channel of store alerts", () => {
  it("every app version before the field, and the standalone Partner app, ring on new-orders", () => {
    assert.equal(DEFAULT_PARTNER_ORDER_CHANNEL, "new-orders");
    const [old] = pickPartnerPushTargets([row("old", "T1", null, 1)]);
    assert.equal(old.orderChannel, "new-orders", "row read without the column");
    const [standalone] = pickPartnerPushTargets([{ ...row("partner", "T2", null, 1), orderChannel: "new-orders" }]);
    assert.equal(standalone.orderChannel, "new-orders");
  });

  it("a ZhaoXi host that ships the sound rings on its loud channel; the channel follows each device", () => {
    const picked = pickPartnerPushTargets([
      { ...row("new-host", "T1", "IDFV-1", 3), orderChannel: "new-orders-loud" },
      { ...row("old-host", "T2", "IDFV-2", 2), orderChannel: "new-orders" },
      { ...row("partner-app", "T3", "IDFV-3", 1), orderChannel: null },
    ]);
    assert.deepEqual(Object.fromEntries(picked.map((x) => [x.id, x.orderChannel])), {
      "new-host": "new-orders-loud",
      "old-host": "new-orders",
      "partner-app": "new-orders",
    });
  });

  it("a stored value no app creates falls back to new-orders (a push to a missing channel is never shown)", () => {
    for (const value of ["", "orders", "NEW-ORDERS-LOUD", "new-orders-loud ", undefined]) {
      assert.equal(partnerOrderChannelOfDevice(value), "new-orders", String(value));
    }
  });

  it("registration: only known channels are stored; absent or unknown leaves the device's channel as it is", () => {
    assert.equal(partnerOrderChannelFromRequest("new-orders-loud"), "new-orders-loud");
    assert.equal(partnerOrderChannelFromRequest("new-orders"), "new-orders");
    for (const value of [undefined, null, "", "messages", "orders", 1, ["new-orders-loud"], { channel: "new-orders-loud" }]) {
      assert.equal(partnerOrderChannelFromRequest(value), null, JSON.stringify(value));
    }
  });
});

describe("storeAlertTitle", () => {
  it("puts the store name after the leading emoji", () => {
    assert.equal(storeAlertTitle("ZhaoXi Car Đà Nẵng", "🔔 Có đơn hàng mới"), "🔔 ZhaoXi Car Đà Nẵng · Có đơn hàng mới");
    assert.equal(storeAlertTitle("Lẩu bò", "💳 Khách đã báo chuyển khoản"), "💳 Lẩu bò · Khách đã báo chuyển khoản");
    assert.equal(storeAlertTitle("Lẩu bò", "Có đơn"), "Lẩu bò · Có đơn");
    assert.equal(storeAlertTitle("", "🔔 Có đơn hàng mới"), "🔔 Có đơn hàng mới");
  });
});

