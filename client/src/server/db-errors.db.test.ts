import { beforeEach, describe, expect, it } from "vitest";
import { resetDb, testDb } from "../../test/db";
import { isForeignKeyViolation, isNotFound, isUniqueViolation, retryOnUniqueViolation } from "./db-errors";

async function catchErr(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (e) {
    return e;
  }
  throw new Error("expected rejection");
}

describe("db-errors (driver adapter pg)", () => {
  beforeEach(resetDb);

  async function product(slug = "p") {
    return testDb.product.create({ data: { slug, name: "P", brand: "B", category: "PHONE" } });
  }

  it("nhận diện unique, khóa ngoại, không tìm thấy", async () => {
    const p = await product();
    const dup = await catchErr(product());
    expect(isUniqueViolation(dup)).toBe(true);
    expect(isForeignKeyViolation(dup)).toBe(false);

    const v = await testDb.productVariant.create({ data: { productId: p.id, sku: "S1" } });
    await testDb.device.create({ data: { variantId: v.id, imei: "490154203237518", condition: "USED", costPrice: 1n } });
    const fk = await catchErr(testDb.productVariant.delete({ where: { id: v.id } }));
    expect(isForeignKeyViolation(fk)).toBe(true);

    const missing = await catchErr(testDb.product.update({ where: { id: "khong-co" }, data: { name: "x" } }));
    expect(isNotFound(missing)).toBe(true);
    expect(isNotFound(await catchErr(testDb.product.findUniqueOrThrow({ where: { id: "khong-co" } })))).toBe(true);
  });

  it("retryOnUniqueViolation thử lại rồi thành công", async () => {
    await product("a");
    let n = 0;
    const r = await retryOnUniqueViolation(() => product(++n === 1 ? "a" : "b"));
    expect(r.slug).toBe("b");
    expect(n).toBe(2);
  });

  it("retryOnUniqueViolation không nuốt lỗi khác", async () => {
    let n = 0;
    const err = await catchErr(
      retryOnUniqueViolation(async () => {
        n++;
        throw new Error("khác");
      }),
    );
    expect((err as Error).message).toBe("khác");
    expect(n).toBe(1);
  });
});
