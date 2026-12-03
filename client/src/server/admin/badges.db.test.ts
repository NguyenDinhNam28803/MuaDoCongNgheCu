import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { resetDb, testDb as db, TEST_OWNER } from "../../../test/db";
import { createProduct, getProduct } from "../catalog/products";
import { adminBadges } from "./badges";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

const NOW = new Date("2026-11-14T08:00:00Z");
const HOUR = 3_600_000;

describe("adminBadges", () => {
  it("đếm máy chờ xử lý và chỉ đơn chờ còn hạn giữ", async () => {
    const p = await createProduct(db, TEST_OWNER, {
      name: "iPhone 13",
      brand: "Apple",
      category: "PHONE",
      firstVariant: { storage: "128GB", color: "Xanh", isSerialized: true, referencePrice: 7_500_000n, newPrice: null },
    });
    const variantId = (await getProduct(db, p.productId))!.variants[0].id;
    await db.device.create({ data: { variantId, imei: "490154203237518", condition: "USED", costPrice: 1n } }); // INTAKE
    await db.device.create({ data: { variantId, serial: "SN-RET", condition: "USED", costPrice: 1n, status: "RETURNED" } });
    await db.device.create({ data: { variantId, serial: "SN-LIST", condition: "USED", costPrice: 1n, status: "LISTED", listPrice: 1n } });

    const order = (code: string, holdUntil: Date) =>
      db.order.create({
        data: { code, channel: "ONLINE", status: "PENDING", customerName: "Khách", customerPhone: "0912345678", paymentMethod: "COD", totalAmount: 1n, holdUntil, accessToken: code },
      });
    await order("DH26110001", new Date(NOW.getTime() + HOUR));
    await order("DH26110002", new Date(NOW.getTime() - HOUR));

    expect(await adminBadges(db, TEST_OWNER, NOW)).toEqual({ processing: 2, pendingOrders: 1 });
  });
});
