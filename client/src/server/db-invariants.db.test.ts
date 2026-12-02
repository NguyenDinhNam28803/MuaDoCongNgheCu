// Ràng buộc ở tầng DB (migration db_invariants + device_cycle): ghi dữ liệu sai thẳng bằng Prisma — vượt qua
// mọi kiểm tra trong code — vẫn phải bị PostgreSQL từ chối.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createUser, resetDb, testDb as db } from "../../test/db";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

let variantId: string;
let accessoryId: string;

beforeEach(async () => {
  const p = await db.product.create({ data: { slug: "ip13", name: "iPhone 13", brand: "Apple", category: "PHONE" } });
  variantId = (await db.productVariant.create({ data: { productId: p.id, sku: "IP13" } })).id;
  accessoryId = (await db.productVariant.create({ data: { productId: p.id, sku: "CASE", isSerialized: false } })).id;
});

const device = (over: Record<string, unknown> = {}) =>
  db.device.create({ data: { variantId, imei: "490154203237518", condition: "USED", costPrice: 1n, ...over } });

async function rejected(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return String((e as Error).message);
  }
  throw new Error("DB đã chấp nhận dữ liệu sai");
}

describe("CHECK constraints", () => {
  it("device needs an IMEI or a serial", async () => {
    expect(await rejected(device({ imei: null }))).toMatch(/Device_has_identifier/);
  });

  it("device money and battery ranges", async () => {
    expect(await rejected(device({ costPrice: -1n }))).toMatch(/Device_cost_nonnegative/);
    expect(await rejected(device({ listPrice: 0n }))).toMatch(/Device_list_price_positive/);
    expect(await rejected(device({ batteryPct: 101 }))).toMatch(/Device_battery_range/);
  });

  it("stock never negative, serialized variants hold no stock", async () => {
    expect(await rejected(db.productVariant.update({ where: { id: accessoryId }, data: { stockQty: -1 } }))).toMatch(
      /ProductVariant_stock_nonnegative/,
    );
    expect(await rejected(db.productVariant.update({ where: { id: variantId }, data: { stockQty: 3 } }))).toMatch(
      /ProductVariant_serialized_no_stock/,
    );
  });

  it("order item is exactly one of device or accessory", async () => {
    const order = await db.order.create({
      data: { code: "DH1", accessToken: "t1", channel: "COUNTER", customerName: "A", customerPhone: "0900000001", paymentMethod: "CASH", totalAmount: 1n },
    });
    const d = await device();
    expect(
      await rejected(db.orderItem.create({ data: { orderId: order.id, deviceId: d.id, variantId: accessoryId, unitPrice: 1n } })),
    ).toMatch(/OrderItem_device_xor_variant/);
    expect(await rejected(db.orderItem.create({ data: { orderId: order.id, unitPrice: 1n } }))).toMatch(
      /OrderItem_device_xor_variant/,
    );
    expect(
      await rejected(db.orderItem.create({ data: { orderId: order.id, variantId: accessoryId, quantity: 0, unitPrice: 1n } })),
    ).toMatch(/OrderItem_quantity_positive/);
  });
});

describe("append-only tables", () => {
  it("inspection reports and device events cannot be edited or deleted", async () => {
    const u = await createUser();
    const d = await device({ events: { create: { toStatus: "INTAKE" } } });
    const report = await db.inspectionReport.create({
      data: {
        deviceId: d.id,
        inspectorId: u.id,
        templateVersion: 1,
        checklist: [],
        accountLocked: false,
        dataWiped: true,
        passed: true,
      },
    });
    const event = await db.deviceEvent.findFirstOrThrow({ where: { deviceId: d.id } });

    expect(await rejected(db.inspectionReport.update({ where: { id: report.id }, data: { passed: false } }))).toMatch(
      /chỉ được ghi thêm/,
    );
    expect(await rejected(db.inspectionReport.delete({ where: { id: report.id } }))).toMatch(/chỉ được ghi thêm/);
    expect(await rejected(db.deviceEvent.update({ where: { id: event.id }, data: { reason: "sửa" } }))).toMatch(
      /chỉ được ghi thêm/,
    );
    expect(await rejected(db.deviceEvent.deleteMany({ where: { deviceId: d.id } }))).toMatch(/chỉ được ghi thêm/);
  });
});

describe("device cycles", () => {
  it("every new device gets an open cycle 1 automatically; at most one open cycle", async () => {
    const d = await device({ costPrice: 7_000_000n });
    const cycles = await db.deviceCycle.findMany({ where: { deviceId: d.id } });
    expect(cycles).toEqual([expect.objectContaining({ seq: 1, costPrice: 7_000_000n, endedAt: null })]);
    expect(await rejected(db.deviceCycle.create({ data: { deviceId: d.id, seq: 2, costPrice: 1n } }))).toMatch(
      /DeviceCycle_one_open_per_device/,
    );
  });
});

describe("devices only on serialized variants (trigger, both directions)", () => {
  it("a device cannot be put on an accessory variant", async () => {
    expect(await rejected(device({ variantId: accessoryId }))).toMatch(/VARIANT_NOT_SERIALIZED/);
  });

  it("a variant with devices cannot be switched to accessory, even by a raw update", async () => {
    await device();
    expect(await rejected(db.productVariant.update({ where: { id: variantId }, data: { isSerialized: false } }))).toMatch(
      /VARIANT_HAS_DEVICES/,
    );
  });
});
