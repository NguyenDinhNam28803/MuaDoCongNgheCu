import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createUser, resetDb, testDb as db, TEST_OWNER } from "../../../test/db";
import { ForbiddenError } from "../auth/permissions";
import type { SessionUser } from "../auth/session";
import { counterSale, returnDevice } from "../orders/service";
import { monthlySummary, revenueLedger, soldDevicesInMonth, stockSummary, vnMonth, vnMonthRange } from "./queries";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

const owner = TEST_OWNER as SessionUser;
let staff: SessionUser;
let variantId: string;
let accessoryId: string;
let seq = 0;
const NOW = new Date("2026-12-20T05:00:00Z");
const DAY = 86_400_000;

beforeEach(async () => {
  const u = await createUser({ role: "STAFF" });
  staff = { id: u.id, name: u.name, phone: u.phone, role: u.role };
  const p = await db.product.create({
    data: { slug: "ip13", name: "iPhone 13", brand: "Apple", category: "PHONE", variants: { create: { sku: "IP13", storage: "128GB" } } },
    include: { variants: true },
  });
  variantId = p.variants[0].id;
  const a = await db.product.create({
    data: { slug: "sac", name: "Củ sạc", brand: "OEM", category: "ACCESSORY", variants: { create: { sku: "SAC", isSerialized: false, newPrice: 250_000n, stockQty: 10 } } },
    include: { variants: true },
  });
  accessoryId = a.variants[0].id;
});

async function device(cost: bigint, price: bigint, extra = 0n, startedAt?: Date) {
  const d = await db.device.create({
    data: { variantId, imei: String(490154203237518 + 10 * ++seq), condition: "USED", grade: "A", costPrice: cost, listPrice: price, status: "LISTED" },
  });
  const cycle = await db.deviceCycle.findFirstOrThrow({ where: { deviceId: d.id } });
  if (startedAt) await db.deviceCycle.update({ where: { id: cycle.id }, data: { startedAt } });
  if (extra) await db.deviceCost.create({ data: { deviceId: d.id, cycleId: cycle.id, type: "REFURBISH", amount: extra } });
  return d;
}

const sell = (deviceIds: string[], now: Date, accessories: { variantId: string; quantity: number }[] = []) =>
  counterSale(db, staff, { customerName: "Khách", customerPhone: "0912345678", paymentMethod: "CASH", deviceIds, accessories }, { now });

/** Shop mua lại máy đã bán: đóng vòng cũ, mở vòng mới với giá nhập mới (như intakeDevices). */
async function buyBack(deviceId: string, cost: bigint, extra: bigint, at: Date) {
  await db.deviceCycle.updateMany({ where: { deviceId, endedAt: null }, data: { endedAt: at } });
  const c = await db.deviceCycle.create({ data: { deviceId, seq: 2, costPrice: cost, startedAt: at } });
  await db.deviceCost.create({ data: { deviceId, cycleId: c.id, type: "REFURBISH", amount: extra } });
  await db.orderItem.updateMany({ where: { deviceId, releasedAt: null }, data: { releasedAt: at } });
  await db.device.update({ where: { id: deviceId }, data: { status: "LISTED", costPrice: cost, listPrice: 6_000_000n } });
}

describe("vnMonth / vnMonthRange", () => {
  it("uses Vietnam time for month boundaries", () => {
    expect(vnMonth(new Date("2026-11-30T16:59:59Z"))).toBe("2026-11");
    expect(vnMonth(new Date("2026-11-30T17:00:00Z"))).toBe("2026-12");
    expect(vnMonthRange("2026-12")).toEqual({ from: new Date("2026-11-30T17:00:00Z"), to: new Date("2026-12-31T17:00:00Z") });
    expect(vnMonthRange("2026-13")).toBeNull();
  });
});

describe("monthlySummary", () => {
  it("revenue, cost of the sold cycle, profit per VN month; excludes returns; accessories revenue only", async () => {
    // Bán 23:30 ngày 30/11 giờ VN → tháng 11; bán 00:30 ngày 1/12 giờ VN → tháng 12.
    const lateNov = await device(5_000_000n, 7_000_000n);
    await sell([lateNov.id], new Date("2026-11-30T16:30:00Z"));
    const earlyDec = await device(6_000_000n, 9_000_000n, 500_000n);
    await sell([earlyDec.id], new Date("2026-11-30T17:30:00Z"), [{ variantId: accessoryId, quantity: 2 }]);

    // Máy tháng 11 được shop mua lại rồi bán lần 2 trong tháng 12: lãi tháng 12 tính theo vòng 2.
    await buyBack(lateNov.id, 4_000_000n, 300_000n, new Date("2026-12-05T03:00:00Z"));
    await sell([lateNov.id], new Date("2026-12-10T03:00:00Z"));

    // Máy bán rồi khách trả: không tính.
    const returned = await device(3_000_000n, 4_000_000n);
    const r = await sell([returned.id], new Date("2026-12-12T03:00:00Z"));
    await returnDevice(db, staff, r.orderId, returned.id, "lỗi", { now: new Date("2026-12-13T03:00:00Z") });

    const [dec, nov, oct] = await monthlySummary(db, owner, { months: 3, now: NOW });
    expect(dec).toEqual({
      month: "2026-12",
      devicesSold: 2,
      deviceRevenue: 15_000_000n,
      accessoryRevenue: 500_000n,
      deviceCost: 6_500_000n + 4_300_000n,
      grossProfit: 15_000_000n - 10_800_000n,
    });
    expect(nov).toMatchObject({ month: "2026-11", devicesSold: 1, deviceRevenue: 7_000_000n, deviceCost: 5_000_000n, grossProfit: 2_000_000n });
    expect(oct).toMatchObject({ month: "2026-10", devicesSold: 0, deviceRevenue: 0n, grossProfit: 0n });
  });

  it("staff cannot read profit reports", async () => {
    await expect(monthlySummary(db, staff, { now: NOW })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(stockSummary(db, staff, 30, NOW)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(revenueLedger(db, staff, "2026-12", "2026-12")).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("soldDevicesInMonth", () => {
  it("lists each sold device with its profit, losses first", async () => {
    const win = await device(6_000_000n, 9_000_000n, 500_000n, new Date(NOW.getTime() - 20 * DAY));
    const loss = await device(8_000_000n, 7_500_000n);
    await sell([win.id, loss.id], NOW);
    const { rows, truncated } = await soldDevicesInMonth(db, owner, "2026-12");
    expect(truncated).toBe(false);
    expect(rows.map((r) => [r.profit, r.cost])).toEqual([
      [-500_000n, 8_000_000n],
      [2_500_000n, 6_500_000n],
    ]);
    expect(rows[1].daysInStock).toBe(20);
    expect(await soldDevicesInMonth(db, owner, "2026-11")).toEqual({ rows: [], truncated: false });
  });
});

describe("stockSummary", () => {
  it("capital in stock and devices older than the threshold", async () => {
    await device(5_000_000n, 7_000_000n, 200_000n, new Date(NOW.getTime() - 40 * DAY));
    await device(3_000_000n, 4_000_000n, 0n, new Date(NOW.getTime() - 10 * DAY));
    const sold = await device(1_000_000n, 2_000_000n);
    await sell([sold.id], NOW);
    const s = await stockSummary(db, owner, 30, NOW);
    expect(s).toMatchObject({ devices: 2, capital: 8_200_000n, listedValue: 11_000_000n });
    expect(s.stale.map((x) => [x.ageDays, x.cost])).toEqual([[40, 5_200_000n]]);
  });

  it("máy mua lại: chỉ tính vốn vòng hiện tại; máy loại/chưa giá không làm sai tổng; kho rỗng = 0", async () => {
    expect(await stockSummary(db, owner, 30, NOW)).toEqual({ devices: 0, capital: 0n, listedValue: 0n, stale: [] });

    const back = await device(1_000_000n, 2_000_000n, 300_000n);
    await sell([back.id], new Date(NOW.getTime() - 20 * DAY));
    await buyBack(back.id, 4_000_000n, 100_000n, new Date(NOW.getTime() - 35 * DAY));
    const intake = await device(2_000_000n, 9_000_000n);
    await db.device.update({ where: { id: intake.id }, data: { status: "INTAKE", listPrice: null } });
    const rejected = await device(7_000_000n, 8_000_000n);
    await db.device.update({ where: { id: rejected.id }, data: { status: "REJECTED" } });

    const s = await stockSummary(db, owner, 30, NOW);
    expect(s).toMatchObject({ devices: 2, capital: 6_100_000n, listedValue: 6_000_000n });
    expect(s.stale.map((x) => [x.id, x.ageDays, x.cost])).toEqual([[back.id, 35, 4_100_000n]]);
  });
});

describe("revenueLedger", () => {
  it("one row per order line in the month range; rejects bad or too-long ranges", async () => {
    const d = await device(6_000_000n, 9_000_000n);
    const { code } = await sell([d.id], NOW, [{ variantId: accessoryId, quantity: 3 }]);
    const rows = await revenueLedger(db, owner, "2026-12", "2026-12");
    expect(rows?.map((r) => [r.code, r.item, r.quantity, r.amount])).toEqual([
      [code, "iPhone 13 128GB", 1, 9_000_000n],
      [code, "Củ sạc Mặc định", 3, 750_000n],
    ]);
    expect(await revenueLedger(db, owner, "2026-11", "2026-11")).toEqual([]);
    expect(await revenueLedger(db, owner, "2026-12", "2026-01")).toBeNull();
    expect(await revenueLedger(db, owner, "2023-01", "2026-12")).toBeNull();
  });
});
