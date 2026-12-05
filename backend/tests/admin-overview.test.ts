import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { overviewPeriod, overviewWindows, summarizePlatformOverview, type OverviewModuleRow, type OverviewOrderRow } from "@/lib/services/admin-overview";

// 2026-12-05 10:00 in Vietnam (UTC+7).
const NOW = new Date("2026-12-05T03:00:00Z");
const windows = overviewWindows(7, NOW);
const FOOD = "m-food";
const CAR = "m-car";
const modules: OverviewModuleRow[] = [
  { id: FOOD, code: "food", sortOrder: 1, names: { "vi-VN": "Đặt món" } },
  { id: CAR, code: "car-rental", sortOrder: 4, names: { "vi-VN": "Thuê xe" } },
  { id: "m-visa", code: "visa", sortOrder: 3, names: {} },
];
const organizations = [
  { id: "o1", code: "ZX-FOOD-001", type: "restaurant", name: "Quán A", status: "active", createdAt: new Date("2026-12-02T05:00:00Z") },
  { id: "o2", code: "ZX-CAR-001", type: "life-service", name: "Xe B", status: "active", createdAt: new Date("2026-11-25T05:00:00Z") },
  { id: "o3", code: "ZX-NEW-001", type: "restaurant", name: "Chờ duyệt", status: "pending", createdAt: new Date("2026-12-04T05:00:00Z") },
];
function order(o: Partial<OverviewOrderRow> & { id: string }): OverviewOrderRow {
  return { moduleId: FOOD, organizationId: "o1", status: "completed", details: { totalAmount: 100000 }, createdAt: new Date("2026-12-03T02:00:00Z"), updatedAt: new Date("2026-12-03T03:00:00Z"), ...o };
}

function run(orders: OverviewOrderRow[]) {
  return summarizePlatformOverview({
    periodDays: 7, windows, now: NOW, customerTotal: 42, organizations, modules, orders,
    customers: [{ createdAt: new Date("2026-12-04T01:00:00Z") }, { createdAt: new Date("2026-12-01T01:00:00Z") }, { createdAt: new Date("2026-11-27T01:00:00Z") }],
  });
}

describe("admin overview", () => {
  it("accepts only 7, 30 or 90 days", () => {
    assert.equal(overviewPeriod("30"), 30);
    assert.equal(overviewPeriod("90"), 90);
    assert.equal(overviewPeriod("365"), 7);
    assert.equal(overviewPeriod(null), 7);
  });

  it("uses Vietnam calendar days and an equally long previous period", () => {
    assert.equal(windows.current.dayKeys.length, 7);
    assert.equal(windows.current.dayKeys[0], "2026-11-29");
    assert.equal(windows.current.dayKeys[6], "2026-12-05");
    assert.equal(windows.current.start.toISOString(), "2026-11-28T17:00:00.000Z");
    assert.equal(windows.previous.dayKeys[0], "2026-11-22");
    assert.equal(windows.previous.end.getTime(), windows.current.start.getTime() - 1);
  });

  it("returns zeros, not invented numbers, when nothing happened", () => {
    const data = summarizePlatformOverview({ periodDays: 7, windows, now: NOW, customerTotal: 0, customers: [], organizations: [], orders: [], modules });
    assert.equal(data.customers.value, 0);
    assert.equal(data.partners.total, 0);
    assert.equal(data.transactions.value, 0);
    assert.equal(data.gmv.value, 0);
    assert.deepEqual(data.topPartners, []);
    assert.deepEqual(data.modules, []);
    assert.deepEqual(data.gmv.daily, [0, 0, 0, 0, 0, 0, 0]);
  });

  it("counts customers, partners, transactions and GMV against the previous period", () => {
    const data = run([
      order({ id: "a" }),
      order({ id: "b", details: { itemSubtotal: 50000, deliveryFee: 15000 } }),
      order({ id: "c", status: "cancelled" }),
      order({ id: "d", moduleId: CAR, organizationId: "o2", details: { unitPrice: 400000, quantity: 2 } }),
      // Created in the previous period and completed in it.
      order({ id: "e", createdAt: new Date("2026-11-24T02:00:00Z"), updatedAt: new Date("2026-11-24T04:00:00Z"), details: { totalAmount: 70000 } }),
      // Created in the previous period, completed in this one: GMV now, transaction then.
      order({ id: "f", createdAt: new Date("2026-11-27T02:00:00Z"), updatedAt: new Date("2026-12-01T04:00:00Z"), details: { totalAmount: 30000, completedAt: "2026-11-30T02:00:00Z" } }),
    ]);
    assert.equal(data.customers.total, 42);
    assert.equal(data.customers.value, 2);
    assert.equal(data.customers.previous, 1);
    assert.equal(data.partners.total, 2);
    assert.equal(data.partners.pending, 1);
    assert.equal(data.partners.value, 2);
    assert.equal(data.partners.previous, 1);
    assert.equal(data.transactions.value, 4);
    assert.equal(data.transactions.previous, 2);
    assert.equal(data.transactions.completed, 4);
    assert.equal(data.gmv.value, 100000 + 65000 + 800000 + 30000);
    assert.equal(data.gmv.previous, 70000);
    // 3/12 Vietnam time holds a, b and d; f was completed on 30/11.
    assert.equal(data.gmv.daily[data.days.indexOf("2026-12-03")], 965000);
    assert.equal(data.gmv.daily[data.days.indexOf("2026-11-30")], 30000);
    assert.equal(data.gmv.daily.reduce((s, x) => s + x, 0), data.gmv.value);
    assert.deepEqual(data.topPartners.map((p) => [p.code, p.gmv, p.orders]), [["ZX-CAR-001", 800000, 1], ["ZX-FOOD-001", 195000, 3]]);
    assert.deepEqual(data.modules.map((m) => [m.code, m.orders, m.previousOrders, m.gmv, m.previousGmv]), [["car-rental", 1, 0, 800000, 0], ["food", 3, 2, 195000, 70000]]);
    assert.equal(data.modules[1].names["vi-VN"], "Đặt món");
  });

  it("leaves out unknown partners and orders outside both periods", () => {
    const data = run([order({ id: "x", organizationId: "ghost" }), order({ id: "old", createdAt: new Date("2026-10-01T00:00:00Z"), updatedAt: new Date("2026-10-01T00:00:00Z") })]);
    assert.equal(data.topPartners.length, 0);
    assert.equal(data.transactions.value, 1);
    assert.equal(data.transactions.previous, 0);
    assert.equal(data.gmv.previous, 0);
  });
});
