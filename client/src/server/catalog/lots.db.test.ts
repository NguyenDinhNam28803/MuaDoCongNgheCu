import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createUser, resetDb, testDb as db, TEST_OWNER } from "../../../test/db";
import type { SessionUser } from "../auth/session";
import { getOrder } from "../orders/queries";
import { counterSale } from "../orders/service";
import { CatalogRuleError } from "./errors";
import { listAccessoryLots, receiveAccessoryLot, setOpeningLotCost, writeOffAccessory } from "./lots";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

const T0 = new Date("2026-12-01T03:00:00Z");
const at = (days: number) => new Date(T0.getTime() + days * 86_400_000);
let staff: SessionUser;
let accessoryId: string;

beforeEach(async () => {
  const u = await createUser({ role: "STAFF" });
  staff = { id: u.id, name: u.name, phone: u.phone, role: "STAFF" };
  const p = await db.product.create({
    data: {
      slug: "sac",
      name: "Củ sạc 20W",
      brand: "OEM",
      category: "ACCESSORY",
      variants: { create: { sku: "SAC", isSerialized: false, newPrice: 250_000n } },
    },
    include: { variants: true },
  });
  accessoryId = p.variants[0].id;
});

const sell = (quantity: number, now = at(10)) =>
  counterSale(
    db,
    staff,
    { customerName: "Khách", customerPhone: "0912345678", paymentMethod: "CASH", deviceIds: [], accessories: [{ variantId: accessoryId, quantity }] },
    { now },
  );

/** Bất biến: tồn trên biến thể = tổng còn lại của các lô. */
async function expectStockMatchesLots(expected: number) {
  const v = await db.productVariant.findUniqueOrThrow({ where: { id: accessoryId } });
  const lots = await db.accessoryLot.aggregate({ where: { variantId: accessoryId }, _sum: { remainingQty: true } });
  expect(v.stockQty).toBe(expected);
  expect(lots._sum.remainingQty ?? 0).toBe(expected);
}

describe("receiveAccessoryLot + bán theo FIFO", () => {
  it("bán 15 cái từ 2 lô: hết lô cũ rồi mới sang lô mới; giá vốn = 10×40k + 5×50k", async () => {
    const old = await receiveAccessoryLot(db, TEST_OWNER, { variantId: accessoryId, quantity: 10, unitCost: 40_000n }, { now: at(0) });
    const neu = await receiveAccessoryLot(db, TEST_OWNER, { variantId: accessoryId, quantity: 10, unitCost: 50_000n, note: "Lô tháng 12" }, { now: at(1) });
    expect(neu.stockQty).toBe(20);

    const { orderId } = await sell(15);
    const uses = await db.accessoryLotUse.findMany({ where: { orderItem: { orderId } }, include: { lot: true }, orderBy: { lot: { createdAt: "asc" } } });
    expect(uses.map((u) => [u.lotId, u.quantity])).toEqual([
      [old.lotId, 10],
      [neu.lotId, 5],
    ]);
    expect(uses.reduce((s, u) => s + BigInt(u.quantity) * u.lot.unitCost!, 0n)).toBe(650_000n);
    await expectStockMatchesLots(5);
  });

  it("bán đồng thời 6 đơn × 1 cái khi chỉ còn 4 (2 lô): đúng 4 thành công, không lệch lô", async () => {
    await receiveAccessoryLot(db, TEST_OWNER, { variantId: accessoryId, quantity: 2, unitCost: 40_000n }, { now: at(0) });
    await receiveAccessoryLot(db, TEST_OWNER, { variantId: accessoryId, quantity: 2, unitCost: 50_000n }, { now: at(1) });
    const results = await Promise.allSettled([1, 2, 3, 4, 5, 6].map(() => sell(1)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(4);
    expect((await db.accessoryLotUse.aggregate({ _sum: { quantity: true } }))._sum.quantity).toBe(4);
    await expectStockMatchesLots(0);
  });

  it("từ chối số lượng/giá sai, máy có serial, nhân viên", async () => {
    await expect(receiveAccessoryLot(db, TEST_OWNER, { variantId: accessoryId, quantity: 0, unitCost: 1n })).rejects.toThrow(CatalogRuleError);
    await expect(receiveAccessoryLot(db, TEST_OWNER, { variantId: accessoryId, quantity: 100_001, unitCost: 1n })).rejects.toThrow(CatalogRuleError);
    await expect(receiveAccessoryLot(db, TEST_OWNER, { variantId: accessoryId, quantity: 1, unitCost: -1n })).rejects.toThrow(CatalogRuleError);
    await expect(receiveAccessoryLot(db, staff, { variantId: accessoryId, quantity: 1, unitCost: 1n })).rejects.toThrow();
    const phone = await db.product.create({
      data: { slug: "ip", name: "iPhone", brand: "Apple", category: "PHONE", variants: { create: { sku: "IP" } } },
      include: { variants: true },
    });
    await expect(receiveAccessoryLot(db, TEST_OWNER, { variantId: phone.variants[0].id, quantity: 1, unitCost: 1n })).rejects.toThrow(
      new CatalogRuleError("Máy có serial quản lý theo từng máy, không chỉnh số lượng"),
    );
    await expectStockMatchesLots(0);
  });
});

describe("xuất bớt", () => {
  it("bắt buộc lý do, trừ FIFO, không cho âm", async () => {
    const old = await receiveAccessoryLot(db, TEST_OWNER, { variantId: accessoryId, quantity: 3, unitCost: 40_000n }, { now: at(0) });
    await receiveAccessoryLot(db, TEST_OWNER, { variantId: accessoryId, quantity: 3, unitCost: 50_000n }, { now: at(1) });
    await expect(writeOffAccessory(db, TEST_OWNER, { variantId: accessoryId, quantity: 1, reason: "  " })).rejects.toThrow(CatalogRuleError);
    expect(await writeOffAccessory(db, TEST_OWNER, { variantId: accessoryId, quantity: 2, reason: "Hỏng khi kiểm kê" })).toEqual({ stockQty: 4 });
    const use = await db.accessoryLotUse.findFirstOrThrow();
    expect(use).toMatchObject({ lotId: old.lotId, quantity: 2, reason: "Hỏng khi kiểm kê", orderItemId: null });
    await expect(writeOffAccessory(db, TEST_OWNER, { variantId: accessoryId, quantity: 5, reason: "Mất" })).rejects.toThrow(
      new CatalogRuleError("Không đủ hàng trong kho"),
    );
    await expectStockMatchesLots(4);
  });
});

describe("lô tồn đầu kỳ", () => {
  it("bán từ lô chưa giá được; nhập giá một lần; lần hai và sửa thẳng DB đều bị chặn", async () => {
    await db.productVariant.update({ where: { id: accessoryId }, data: { stockQty: 5 } });
    const opening = await db.accessoryLot.create({
      data: { variantId: accessoryId, receivedQty: 5, remainingQty: 5, unitCost: null, isOpening: true },
    });
    await sell(2);
    await expectStockMatchesLots(3);

    const lots = await listAccessoryLots(db, TEST_OWNER, [accessoryId]);
    expect(lots.get(accessoryId)?.map((l) => [l.isOpening, l.remainingQty, l.unitCost])).toEqual([[true, 3, null]]);

    await setOpeningLotCost(db, TEST_OWNER, opening.id, 30_000n);
    await expect(setOpeningLotCost(db, TEST_OWNER, opening.id, 35_000n)).rejects.toThrow(CatalogRuleError);
    await expect(db.accessoryLot.update({ where: { id: opening.id }, data: { unitCost: 1n } })).rejects.toThrow(/không sửa được/);
    expect((await db.accessoryLot.findUniqueOrThrow({ where: { id: opening.id } })).unitCost).toBe(30_000n);
  });

  it("lô nhập mới bắt buộc có giá; lượt lấy hàng chỉ ghi thêm", async () => {
    await expect(db.accessoryLot.create({ data: { variantId: accessoryId, receivedQty: 1, remainingQty: 1 } })).rejects.toThrow();
    await receiveAccessoryLot(db, TEST_OWNER, { variantId: accessoryId, quantity: 2, unitCost: 40_000n });
    await sell(1);
    const use = await db.accessoryLotUse.findFirstOrThrow();
    await expect(db.accessoryLotUse.update({ where: { id: use.id }, data: { quantity: 2 } })).rejects.toThrow(/chỉ được ghi thêm/);
    await expect(db.accessoryLotUse.delete({ where: { id: use.id } })).rejects.toThrow(/chỉ được ghi thêm/);
  });
});

describe("giá vốn phụ kiện trong chi tiết đơn", () => {
  it("chủ thấy vốn/lãi theo lô; dòng có phần từ lô chưa giá → costPending; nhân viên không có khóa giá vốn", async () => {
    await db.productVariant.update({ where: { id: accessoryId }, data: { stockQty: 1 } });
    await db.accessoryLot.create({ data: { variantId: accessoryId, receivedQty: 1, remainingQty: 1, isOpening: true, createdAt: at(-5) } });
    await receiveAccessoryLot(db, TEST_OWNER, { variantId: accessoryId, quantity: 5, unitCost: 40_000n }, { now: at(0) });

    const mixed = await sell(2); // 1 từ lô đầu kỳ chưa giá + 1 từ lô 40k
    const priced = await sell(2); // 2 từ lô 40k

    const a = await getOrder(db, TEST_OWNER, mixed.orderId);
    expect(a?.lines[0]).toMatchObject({ kind: "accessory", costPending: true });
    expect(a?.lines[0]).not.toHaveProperty("cost");
    expect(a?.profit).toBe(0n);

    const b = await getOrder(db, TEST_OWNER, priced.orderId);
    expect(b?.lines[0]).toMatchObject({ cost: 80_000n, profit: 500_000n - 80_000n });
    expect(b?.profit).toBe(420_000n);

    const forStaff = await getOrder(db, staff, priced.orderId);
    expect(forStaff?.lines[0]).not.toHaveProperty("cost");
    expect(forStaff?.lines[0]).not.toHaveProperty("costPending");
    expect(forStaff).not.toHaveProperty("profit");
  });
});
