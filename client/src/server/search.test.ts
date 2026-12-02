import { describe, expect, it } from "vitest";
import { normalizeQuery, searchKey } from "./search";

describe("searchKey / normalizeQuery", () => {
  it.each([
    ["Điện thoại", "dienthoai"],
    ["iPhone 13 Pro", "iphone13pro"],
    ["  ĐỒNG hồ ", "dongho"],
    ["%_'; drop", "drop"],
  ])("%s → %s", (q, k) => {
    expect(searchKey(q)).toBe(k);
  });

  it("normalizes for the cache key: empty → undefined, capped at 50 chars", () => {
    expect(normalizeQuery(undefined)).toBeUndefined();
    expect(normalizeQuery("  -- ")).toBeUndefined();
    expect(normalizeQuery("Điện Thoại")).toBe(normalizeQuery("dien thoai"));
    expect(normalizeQuery("a".repeat(500))).toHaveLength(50);
  });
});
