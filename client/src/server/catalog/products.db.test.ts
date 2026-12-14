import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { resetDb, testDb as db, TEST_OWNER } from "../../../test/db";
import { ForbiddenError } from "../auth/permissions";
import { CatalogRuleError } from "./errors";
import {
  addVariant,
  countProductsByCategory,
  createProduct,
  deleteVariant,
  getProduct,
  listProducts,
  searchVariants,
  setArchived,
  updateProduct,
  updateVariant,
  type VariantInput,
} from "./products";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

const phoneVariant = (over: Partial<VariantInput> = {}): VariantInput => ({
  storage: "256GB",
  color: "Titan đen",
  isSerialized: true,
  referencePrice: 20_000_000n,
  newPrice: null,
  ...over,
});

async function makeIphone() {
  return createProduct(db, TEST_OWNER, {
    name: "iPhone 15 Pro Max",
    brand: "Apple",
    category: "PHONE",
    firstVariant: phoneVariant(),
  });
}

async function addDevice(variantId: string) {
  await db.device.create({ data: { variantId, imei: "490154203237518", condition: "USED", costPrice: 1n } });
}

describe("createProduct", () => {
  it("generates slug and SKU from the names", async () => {
    const { productId } = await makeIphone();
    const p = await getProduct(db, productId);
    expect(p?.slug).toBe("iphone-15-pro-max");
    expect(p?.variants[0].sku).toBe("IPHONE-15-PRO-MAX-256GB-TITAN-DEN");
    expect(p?.variants[0].referencePrice).toBe(20_000_000n);
  });

  it("keeps slug and SKU unique with numeric suffixes", async () => {
    await makeIphone();
    const second = await makeIphone();
    const p = await getProduct(db, second.productId);
    expect(p?.slug).toBe("iphone-15-pro-max-2");
    const { variantId } = await addVariant(db, TEST_OWNER, second.productId, phoneVariant());
    const skus = (await getProduct(db, second.productId))?.variants.map((v) => v.sku);
    expect(skus).toContain("IPHONE-15-PRO-MAX-256GB-TITAN-DEN-2");
    expect(variantId).toBeTruthy();
  });

  it("concurrent creates with the same name all succeed with distinct slugs and SKUs", async () => {
    const results = await Promise.all([makeIphone(), makeIphone(), makeIphone()]);
    const rows = await db.product.findMany({ where: { id: { in: results.map((r) => r.productId) } }, include: { variants: true } });
    expect(new Set(rows.map((r) => r.slug)).size).toBe(3);
    expect(new Set(rows.flatMap((r) => r.variants.map((v) => v.sku))).size).toBe(3);
  });

  it("rejects an empty name", async () => {
    await expect(
      createProduct(db, TEST_OWNER, { name: "  ", brand: "Apple", category: "PHONE", firstVariant: phoneVariant() }),
    ).rejects.toThrow(CatalogRuleError);
  });
});

describe("updateProduct", () => {
  it("keeps the slug when renaming", async () => {
    const { productId } = await makeIphone();
    await updateProduct(db, TEST_OWNER, productId, { name: "iPhone 15 Pro Max (VN/A)", brand: "Apple", category: "PHONE" });
    const p = await getProduct(db, productId);
    expect(p?.name).toBe("iPhone 15 Pro Max (VN/A)");
    expect(p?.slug).toBe("iphone-15-pro-max");
  });
});

describe("switching a variant to accessory while a device is being taken in", () => {
  it("never leaves a device on an accessory variant", async () => {
    for (let round = 0; round < 8; round++) {
      await resetDb();
      const { productId } = await makeIphone();
      const v = (await getProduct(db, productId))!.variants[0];
      const results = await Promise.allSettled([
        updateVariant(db, TEST_OWNER, v.id, phoneVariant({ isSerialized: false })),
        addDevice(v.id),
      ]);
      const after = await db.productVariant.findUniqueOrThrow({ where: { id: v.id }, include: { _count: { select: { devices: true } } } });
      // Đúng một bên thắng; không bao giờ có biến thể phụ kiện mang máy.
      expect(after.isSerialized === false && after._count.devices > 0).toBe(false);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const lost = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
      if (lost.reason instanceof CatalogRuleError) expect(lost.reason.message).toBe("Không thể đổi loại quản lý khi đã có hàng");
      else expect(String(lost.reason)).toMatch(/VARIANT_NOT_SERIALIZED/);
    }
  });
});

describe("permissions", () => {
  it("staff cannot change the catalog, even calling the service directly", async () => {
    const staff = { id: "s", name: "NV", phone: "0911111111", role: "STAFF" as const };
    await expect(
      createProduct(db, staff, { name: "X", brand: "Y", category: "PHONE", firstVariant: phoneVariant() }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("unknown ids", () => {
  it("are rule errors, not 500s", async () => {
    const msg = new CatalogRuleError("Không tìm thấy sản phẩm, vui lòng tải lại trang");
    await expect(updateProduct(db, TEST_OWNER, "khong-co", { name: "X", brand: "Y", category: "PHONE" })).rejects.toThrow(msg);
    await expect(addVariant(db, TEST_OWNER, "khong-co", phoneVariant())).rejects.toThrow(msg);
    await expect(updateVariant(db, TEST_OWNER, "khong-co", phoneVariant())).rejects.toThrow(msg);
    await expect(deleteVariant(db, TEST_OWNER, "khong-co")).rejects.toThrow(msg);
    await expect(setArchived(db, TEST_OWNER, { productId: "khong-co" }, true)).rejects.toThrow(msg);
    await expect(setArchived(db, TEST_OWNER, { variantId: "khong-co" }, true)).rejects.toThrow(msg);
  });
});

describe("variants with stock", () => {
  it("cannot delete a variant that has devices, but can archive it", async () => {
    const { productId } = await makeIphone();
    const variantId = (await getProduct(db, productId))!.variants[0].id;
    await addDevice(variantId);
    await expect(deleteVariant(db, TEST_OWNER, variantId)).rejects.toThrow(
      new CatalogRuleError("Biến thể đã có máy, đơn hàng hoặc lô nhập, chỉ có thể ẩn"),
    );
    await setArchived(db, TEST_OWNER, { variantId }, true);
    expect(await searchVariants(db, "iphone 15")).toHaveLength(0);
  });

  it("can delete a variant without stock", async () => {
    const { productId } = await makeIphone();
    const { variantId } = await addVariant(db, TEST_OWNER, productId, phoneVariant({ storage: "512GB" }));
    await deleteVariant(db, TEST_OWNER, variantId);
    expect((await getProduct(db, productId))?.variants).toHaveLength(1);
  });

  it("cannot switch isSerialized once devices exist", async () => {
    const { productId } = await makeIphone();
    const variantId = (await getProduct(db, productId))!.variants[0].id;
    await addDevice(variantId);
    await expect(updateVariant(db, TEST_OWNER, variantId, phoneVariant({ isSerialized: false }))).rejects.toThrow(
      new CatalogRuleError("Không thể đổi loại quản lý khi đã có hàng"),
    );
  });

  it("cannot switch an accessory with stock to serialized", async () => {
    const { productId } = await createProduct(db, TEST_OWNER, {
      name: "Kính cường lực iPhone",
      brand: "OEM",
      category: "ACCESSORY",
      firstVariant: { isSerialized: false, referencePrice: null, newPrice: 150_000n },
    });
    const variantId = (await getProduct(db, productId))!.variants[0].id;
    await db.productVariant.update({ where: { id: variantId }, data: { stockQty: 3 } });
    await expect(
      updateVariant(db, TEST_OWNER, variantId, { isSerialized: true, referencePrice: null, newPrice: 150_000n }),
    ).rejects.toThrow(new CatalogRuleError("Không thể đổi loại quản lý khi đã có hàng"));
  });

  it("updates prices of a variant", async () => {
    const { productId } = await makeIphone();
    const variantId = (await getProduct(db, productId))!.variants[0].id;
    await updateVariant(db, TEST_OWNER, variantId, phoneVariant({ referencePrice: 7_200_000n, newPrice: 30_000_000n }));
    const v = (await getProduct(db, productId))!.variants[0];
    expect([v.referencePrice, v.newPrice]).toEqual([7_200_000n, 30_000_000n]);
  });
});

describe("searchVariants", () => {
  it("matches accent- and space-insensitively and can exclude accessories", async () => {
    await makeIphone();
    await createProduct(db, TEST_OWNER, {
      name: "Kính cường lực iPhone",
      brand: "OEM",
      category: "ACCESSORY",
      firstVariant: { isSerialized: false, referencePrice: null, newPrice: 150_000n },
    });
    expect((await searchVariants(db, "iphone 15 pro"))[0]).toMatchObject({
      productName: "iPhone 15 Pro Max",
      label: "256GB · Titan đen",
      referencePrice: 20_000_000n,
    });
    expect(await searchVariants(db, "IPHONE15")).toHaveLength(1);
    expect(await searchVariants(db, "kinh cuong luc")).toHaveLength(1);
    expect(await searchVariants(db, "kinh cuong luc", { serializedOnly: true })).toHaveLength(0);
  });

  it("accessoryOnly filters before the 20-result cap (many phone variants share the query)", async () => {
    const { productId } = await makeIphone();
    for (let i = 0; i < 22; i++) await addVariant(db, TEST_OWNER, productId, phoneVariant({ color: `Màu ${i}` }));
    await createProduct(db, TEST_OWNER, {
      name: "Ốp lưng iPhone",
      brand: "OEM",
      category: "ACCESSORY",
      firstVariant: { isSerialized: false, referencePrice: null, newPrice: 250_000n },
    });
    await createProduct(db, TEST_OWNER, {
      name: "Ốp viền iPhone chưa có giá",
      brand: "OEM",
      category: "ACCESSORY",
      firstVariant: { isSerialized: false, referencePrice: null, newPrice: null },
    });
    expect((await searchVariants(db, "iphone")).some((v) => !v.isSerialized)).toBe(false);
    expect((await searchVariants(db, "iphone", { accessoryOnly: true })).map((v) => v.productName)).toEqual(["Ốp lưng iPhone"]);
  });

  it("hides archived products", async () => {
    const { productId } = await makeIphone();
    await setArchived(db, TEST_OWNER, { productId }, true);
    expect(await searchVariants(db, "iphone")).toHaveLength(0);
  });
});

describe("countProductsByCategory", () => {
  it("đếm model theo loại, bỏ model đã ẩn trừ khi được yêu cầu", async () => {
    const { productId } = await makeIphone();
    await createProduct(db, TEST_OWNER, { name: "Galaxy S24", brand: "Samsung", category: "PHONE", firstVariant: phoneVariant() });
    await createProduct(db, TEST_OWNER, {
      name: "Sạc 20W",
      brand: "Apple",
      category: "ACCESSORY",
      firstVariant: phoneVariant({ isSerialized: false, storage: null, color: null }),
    });
    await setArchived(db, TEST_OWNER, { productId }, true);

    const visible = await countProductsByCategory(db);
    expect(visible.all).toBe(2);
    expect(visible.byCategory).toMatchObject({ PHONE: 1, ACCESSORY: 1, LAPTOP: 0 });
    const all = await countProductsByCategory(db, { includeArchived: true });
    expect(all.all).toBe(3);
    expect(all.byCategory.PHONE).toBe(2);
  });
});

describe("listProducts", () => {
  it("filters by category and text, hides archived unless asked, counts listed devices", async () => {
    const { productId } = await makeIphone();
    const variantId = (await getProduct(db, productId))!.variants[0].id;
    await db.device.create({ data: { variantId, imei: "356938035643809", condition: "USED", costPrice: 1n, status: "LISTED" } });
    const acc = await createProduct(db, TEST_OWNER, {
      name: "Củ sạc 20W",
      brand: "OEM",
      category: "ACCESSORY",
      firstVariant: { isSerialized: false, referencePrice: null, newPrice: 250_000n },
    });

    const phones = await listProducts(db, { category: "PHONE" });
    expect(phones.map((p) => [p.name, p.variantCount, p.listedDeviceCount])).toEqual([["iPhone 15 Pro Max", 1, 1]]);
    expect((await listProducts(db, { q: "cu sac" })).map((p) => p.name)).toEqual(["Củ sạc 20W"]);

    await setArchived(db, TEST_OWNER, { productId: acc.productId }, true);
    expect((await listProducts(db, {})).map((p) => p.name)).toEqual(["iPhone 15 Pro Max"]);
    expect(await listProducts(db, { includeArchived: true })).toHaveLength(2);
  });
});
