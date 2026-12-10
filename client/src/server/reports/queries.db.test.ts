import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createUser, resetDb, testDb as db, TEST_OWNER } from "../../../test/db";
import { ForbiddenError } from "../auth/permissions";
import type { SessionUser } from "../auth/session";
import { counterSale, returnDevice } from "../orders/service";
import { setOpeningLotCost } from "../catalog/lots";
import { getOrder } from "../orders/queries";
import { monthlySummary, returnedDevicesInMonth, revenueLedger, soldDevicesInMonth, stockSummary, vnMonth, vnMonthRange } from "./queries";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

const owner = TEST_OWNER as SessionUser;
let staff: SessionUser;
let variantId: string;
let accessoryId: string;
let openingLotId: string;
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
  // Lô tồn đầu kỳ 2 cái chưa có giá (cũ nhất → bán trước), rồi lô 8 cái giá 100k.
  openingLotId = (
    await db.accessoryLot.create({
      data: { variantId: accessoryId, receivedQty: 2, remainingQty: 2, isOpening: true, createdAt: new Date("2026-09-01T00:00:00Z") },
    })
  ).id;
  await db.accessoryLot.create({
    data: { variantId: accessoryId, receivedQty: 8, remainingQty: 8, unitCost: 100_000n, createdAt: new Date("2026-09-02T00:00:00Z") },
  });
});

async function device(cost: bigint, price: bigint, extra = 0n, startedAt?: Date) {
  const d = await db.device.create({
    data: { variantId, imei: String(490154203237518 + 10 * ++seq), condition: "USED", grade: "A", costPrice: cost, listPrice: price, status: "LISTED" },
  });
  const cycle = await db.deviceCycle.findFirstOrThrow({ where: { deviceId: d.id } });
  if (startedAt) await db.deviceCycle.update({ where: { id: cycle.id }, data: { startedAt } });
  // Chi phí ghi lúc vào kho (trước mọi lần bán/trả trong test), không theo đồng hồ máy chạy test.
  if (extra) await db.deviceCost.create({ data: { deviceId: d.id, cycleId: cycle.id, type: "REFURBISH", amount: extra, createdAt: startedAt ?? new Date("2026-08-01T00:00:00Z") } });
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
  it("revenue, cost of the sold cycle, profit per VN month; same-month return nets to 0; accessory from an unpriced lot = uncosted", async () => {
    // Bán 23:30 ngày 30/11 giờ VN → tháng 11; bán 00:30 ngày 1/12 giờ VN → tháng 12.
    const lateNov = await device(5_000_000n, 7_000_000n);
    await sell([lateNov.id], new Date("2026-11-30T16:30:00Z"));
    const earlyDec = await device(6_000_000n, 9_000_000n, 500_000n);
    await sell([earlyDec.id], new Date("2026-11-30T17:30:00Z"), [{ variantId: accessoryId, quantity: 2 }]);

    // Máy tháng 11 được shop mua lại rồi bán lần 2 trong tháng 12: lãi tháng 12 tính theo vòng 2.
    await buyBack(lateNov.id, 4_000_000n, 300_000n, new Date("2026-12-05T03:00:00Z"));
    await sell([lateNov.id], new Date("2026-12-10T03:00:00Z"));

    // Máy bán rồi khách trả trong cùng tháng: bán +4tr và bút toán âm −4tr → không đổi doanh thu/lãi thuần.
    const returned = await device(3_000_000n, 4_000_000n);
    const r = await sell([returned.id], new Date("2026-12-12T03:00:00Z"));
    await returnDevice(db, staff, r.orderId, returned.id, "lỗi", { now: new Date("2026-12-13T03:00:00Z") });

    const [dec, nov, oct] = await monthlySummary(db, owner, { months: 3, now: NOW });
    expect(dec).toEqual({
      month: "2026-12",
      devicesSold: 3,
      devicesReturned: 1,
      deviceRevenue: 15_000_000n,
      returnRevenue: 4_000_000n,
      accessoryRevenue: 500_000n,
      deviceCost: 6_500_000n + 4_300_000n,
      returnCost: 3_000_000n,
      accessoryCostedRevenue: 0n,
      accessoryCost: 0n,
      accessoryProfit: 0n,
      accessoryUncostedRevenue: 500_000n,
      grossProfit: 15_000_000n - 10_800_000n,
    });
    expect(nov).toMatchObject({ month: "2026-11", devicesSold: 1, deviceRevenue: 7_000_000n, deviceCost: 5_000_000n, grossProfit: 2_000_000n });
    expect(oct).toMatchObject({ month: "2026-10", devicesSold: 0, deviceRevenue: 0n, grossProfit: 0n });
  });

  it("lãi phụ kiện FIFO: dòng lấy cả lô chưa giá + lô có giá chưa tính lãi; nhập giá lô đầu kỳ thì tháng cũ tự cập nhật", async () => {
    // Tháng 11: 3 cái = 2 từ lô đầu kỳ (chưa giá) + 1 từ lô 100k → cả dòng chưa có giá vốn.
    await sell([], new Date("2026-11-10T03:00:00Z"), [{ variantId: accessoryId, quantity: 3 }]);
    // Tháng 12: 2 cái từ lô 100k → doanh thu 500k, giá vốn 200k, lãi 300k cộng vào lãi gộp.
    await sell([], new Date("2026-12-05T03:00:00Z"), [{ variantId: accessoryId, quantity: 2 }]);

    let [dec, nov] = await monthlySummary(db, owner, { months: 2, now: NOW });
    expect(nov).toMatchObject({ accessoryRevenue: 750_000n, accessoryCostedRevenue: 0n, accessoryUncostedRevenue: 750_000n, grossProfit: 0n });
    expect(dec).toMatchObject({ accessoryRevenue: 500_000n, accessoryCost: 200_000n, accessoryProfit: 300_000n, grossProfit: 300_000n });
    expect(await stockSummary(db, owner, 30, NOW)).toMatchObject({ accessoryCapital: 500_000n, unpricedLots: 1 });

    await setOpeningLotCost(db, owner, openingLotId, 50_000n);
    [dec, nov] = await monthlySummary(db, owner, { months: 2, now: NOW });
    expect(nov).toMatchObject({ accessoryCostedRevenue: 750_000n, accessoryCost: 200_000n, accessoryProfit: 550_000n, accessoryUncostedRevenue: 0n });
    expect(dec).toMatchObject({ accessoryProfit: 300_000n });
    expect(await stockSummary(db, owner, 30, NOW)).toMatchObject({ unpricedLots: 0 });
  });

  it("khách trả ở tháng sau: tháng bán giữ nguyên, tháng trả ghi bút toán âm đúng bằng lần bán", async () => {
    const d = await device(5_000_000n, 7_000_000n, 200_000n);
    const r = await sell([d.id], new Date("2026-11-10T03:00:00Z"));
    const before = await monthlySummary(db, owner, { months: 2, now: NOW });
    await returnDevice(db, staff, r.orderId, d.id, "Khách đổi ý", { now: new Date("2026-12-02T03:00:00Z") });

    const [dec, nov] = await monthlySummary(db, owner, { months: 2, now: NOW });
    expect(nov).toEqual(before[1]); // sổ tháng 11 không đổi lùi
    expect(nov).toMatchObject({ devicesSold: 1, devicesReturned: 0, deviceRevenue: 7_000_000n, deviceCost: 5_200_000n, grossProfit: 1_800_000n });
    expect(dec).toMatchObject({
      devicesSold: 0,
      devicesReturned: 1,
      deviceRevenue: -7_000_000n,
      returnRevenue: 7_000_000n,
      deviceCost: -5_200_000n,
      returnCost: 5_200_000n,
      grossProfit: -1_800_000n,
    });
  });

  it("trả → tân trang thêm → bán lại: giá vốn lần bán cũ không đổi, tổng lãi = lãi lần bán sau", async () => {
    const d = await device(5_000_000n, 7_000_000n, 200_000n);
    const first = await sell([d.id], new Date("2026-11-10T03:00:00Z"));
    await returnDevice(db, staff, first.orderId, d.id, "Lỗi loa", { now: new Date("2026-12-02T03:00:00Z") });
    // Máy trả về dùng tiếp vòng cũ: chi phí thay loa ghi vào cùng vòng, SAU lúc trả.
    const cycle = await db.deviceCycle.findFirstOrThrow({ where: { deviceId: d.id } });
    await db.deviceCost.create({ data: { deviceId: d.id, cycleId: cycle.id, type: "REFURBISH", amount: 300_000n, createdAt: new Date("2026-12-03T03:00:00Z") } });
    await db.device.update({ where: { id: d.id }, data: { status: "LISTED", listPrice: 8_000_000n } });
    await sell([d.id], new Date("2026-12-10T03:00:00Z"));

    const [dec, nov] = await monthlySummary(db, owner, { months: 2, now: NOW });
    expect(nov).toMatchObject({ deviceRevenue: 7_000_000n, deviceCost: 5_200_000n, grossProfit: 1_800_000n });
    expect(dec).toMatchObject({
      devicesSold: 1,
      devicesReturned: 1,
      deviceRevenue: 1_000_000n,
      deviceCost: 300_000n, // 5,5tr (bán lại) − 5,2tr (đảo lần bán cũ)
      returnCost: 5_200_000n,
      grossProfit: 700_000n,
    });
    expect(nov.grossProfit + dec.grossProfit).toBe(8_000_000n - 5_500_000n);

    const sold = await soldDevicesInMonth(db, owner, "2026-11");
    expect(sold.rows.map((x) => [x.cost, x.returnedAt])).toEqual([[5_200_000n, new Date("2026-12-02T03:00:00Z")]]);
    expect((await soldDevicesInMonth(db, owner, "2026-12")).rows.map((x) => [x.cost, x.returnedAt])).toEqual([[5_500_000n, null]]);
    expect((await returnedDevicesInMonth(db, owner, "2026-12")).rows.map((x) => [x.orderId, x.salePrice, x.cost])).toEqual([
      [first.orderId, 7_000_000n, 5_200_000n],
    ]);
    expect((await returnedDevicesInMonth(db, owner, "2026-11")).rows).toEqual([]);

    // Trang đơn dùng cùng quy ước: lãi dòng đã trả không tăng lùi vì tân trang sau trả.
    const order = await getOrder(db, owner, first.orderId);
    expect(order?.lines[0]).toMatchObject({ cost: 5_200_000n, profit: 1_800_000n });
  });

  it("máy bán trước cửa sổ báo cáo, trả trong cửa sổ: vẫn có bút toán âm", async () => {
    const d = await device(5_000_000n, 7_000_000n);
    const r = await sell([d.id], new Date("2026-08-10T03:00:00Z"));
    await returnDevice(db, staff, r.orderId, d.id, "Bảo hành", { now: new Date("2026-12-05T03:00:00Z") });
    const [dec, nov] = await monthlySummary(db, owner, { months: 2, now: NOW });
    expect(dec).toMatchObject({ devicesSold: 0, devicesReturned: 1, deviceRevenue: -7_000_000n, grossProfit: -2_000_000n });
    expect(nov).toMatchObject({ devicesReturned: 0, deviceRevenue: 0n });
  });

  it("staff cannot read profit reports", async () => {
    await expect(monthlySummary(db, staff, { now: NOW })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(stockSummary(db, staff, 30, NOW)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(revenueLedger(db, staff, "2026-12", "2026-12")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(returnedDevicesInMonth(db, staff, "2026-12")).rejects.toBeInstanceOf(ForbiddenError);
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
    expect(await stockSummary(db, owner, 30, NOW)).toEqual({
      devices: 0,
      capital: 0n,
      listedValue: 0n,
      accessoryCapital: 800_000n, // lô 8 × 100k; lô đầu kỳ chưa giá không tính
      unpricedLots: 1,
      stale: [],
    });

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

  it("máy khách trả: thêm dòng âm ở ngày trả, cùng mã đơn; tổng thành tiền = doanh thu thuần", async () => {
    const d = await device(5_000_000n, 7_000_000n);
    const soldAt = new Date("2026-11-10T03:00:00Z");
    const returnedAt = new Date("2026-12-02T03:00:00Z");
    const r = await sell([d.id], soldAt);
    await returnDevice(db, staff, r.orderId, d.id, "Khách đổi ý", { now: returnedAt });

    expect((await revenueLedger(db, owner, "2026-11", "2026-11"))?.map((x) => [x.kind, x.date, x.quantity, x.amount])).toEqual([
      ["sale", soldAt, 1, 7_000_000n],
    ]);
    const dec = await revenueLedger(db, owner, "2026-12", "2026-12");
    expect(dec?.map((x) => [x.kind, x.code, x.date, x.quantity, x.unitPrice, x.amount])).toEqual([
      ["return", r.code, returnedAt, -1, 7_000_000n, -7_000_000n],
    ]);
    const both = await revenueLedger(db, owner, "2026-11", "2026-12");
    expect(both?.map((x) => x.kind)).toEqual(["sale", "return"]);
    expect(both?.reduce((s, x) => s + x.amount, 0n)).toBe(0n);
  });
});
