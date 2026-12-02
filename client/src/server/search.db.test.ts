import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { resetDb, testDb as db } from "../../test/db";
import { matchingProductIds, matchingVariantIds } from "./search";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

let iphone: string;
let watch: string;
let charger: string;
let hidden: string;

beforeEach(async () => {
  const mk = async (slug: string, name: string, brand: string, category: "PHONE" | "WATCH" | "ACCESSORY", v: Record<string, unknown>, archived = false) => {
    const p = await db.product.create({ data: { slug, name, brand, category, archived, variants: { create: { sku: slug, ...v } } }, include: { variants: true } });
    return p.variants[0].id;
  };
  iphone = await mk("ip13", "iPhone 13", "Apple", "PHONE", { storage: "128GB", color: "Xanh dương" });
  watch = await mk("aw9", "Apple Watch Series 9", "Apple", "WATCH", {});
  charger = await mk("sac", "Củ sạc 20W", "OEM", "ACCESSORY", { isSerialized: false });
  hidden = await mk("ip12", "iPhone 12", "Apple", "PHONE", { storage: "64GB" }, true);
});

describe("matchingVariantIds (SQL, unaccent)", () => {
  it("matches without accents or spaces, across brand, model and variant", async () => {
    expect(await matchingVariantIds(db, "iphone13")).toEqual([iphone]);
    expect(await matchingVariantIds(db, "xanh duong")).toEqual([iphone]);
    expect(await matchingVariantIds(db, "CỦ SẠC")).toEqual([charger]);
  });

  it("matches the Vietnamese category label only when asked", async () => {
    expect(await matchingVariantIds(db, "dien thoai")).toEqual([]);
    expect((await matchingVariantIds(db, "dien thoai", { includeCategory: true })).sort()).toEqual([iphone, hidden].sort());
    expect(await matchingVariantIds(db, "Đồng hồ", { includeCategory: true })).toEqual([watch]);
  });

  it("a variant with no attributes is labelled 'Mặc định', like variantLabel()", async () => {
    expect(await matchingVariantIds(db, "mac dinh", { serializedOnly: true })).toEqual([watch]);
  });

  it("filters serialized and visible variants", async () => {
    expect(await matchingVariantIds(db, "sac", { serializedOnly: true })).toEqual([]);
    expect(await matchingVariantIds(db, "iphone 12", { visibleOnly: true })).toEqual([]);
    expect(await matchingVariantIds(db, "iphone 12")).toEqual([hidden]);
  });

  it("treats LIKE wildcards and quotes in the query as plain text", async () => {
    expect(await matchingVariantIds(db, "%")).toEqual([]);
    expect(await matchingVariantIds(db, "_'")).toEqual([]);
  });
});

describe("matchingProductIds", () => {
  it("matches brand + name only", async () => {
    expect(await matchingProductIds(db, "apple watch")).toHaveLength(1);
    expect(await matchingProductIds(db, "128gb")).toEqual([]);
  });
});
