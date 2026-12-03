import { describe, expect, it } from "vitest";
import { activeFilters, clearFiltersHref, filterHref, listParams, parseFilters } from "./shop-filters";

describe("parseFilters", () => {
  it("bỏ qua giá sai, giữ chuỗi gốc", () => {
    const f = parseFilters({ min: "abc", max: "10tr" });
    expect(f.minPrice).toBeUndefined();
    expect(f.maxPrice).toBe("10000000");
    expect(f.minRaw).toBe("abc");
  });

  it("bỏ qua giá trị không thuộc danh sách", () => {
    const f = parseFilters({ category: "CAR", grade: "Z", sort: "random" });
    expect(f.category).toBeUndefined();
    expect(f.grade).toBeUndefined();
    expect(f.sort).toBeUndefined();
  });
});

describe("activeFilters", () => {
  it("liệt kê loại, tình trạng, hạng; bỏ một chip giữ phần còn lại và sort", () => {
    const chips = activeFilters(parseFilters({ category: "PHONE", condition: "USED", grade: "A", sort: "price-asc" }));
    expect(chips.map((c) => c.label)).toEqual(["Điện thoại", "Đã dùng", "Hạng A"]);
    expect(chips[2].href).toBe("/may?category=PHONE&condition=USED&sort=price-asc");
  });

  it.each([
    [{ min: "5tr", max: "10tr" }, "5tr – 10tr"],
    [{ min: "5tr" }, "Từ 5tr"],
    [{ max: "10tr" }, "Đến 10tr"],
  ])("chip giá %o → %s", (sp, label) => {
    const chips = activeFilters(parseFilters(sp));
    expect(chips).toHaveLength(1);
    expect(chips[0].label).toBe(label);
    expect(chips[0].href).toBe("/may");
  });

  it("giá sai không tạo chip", () => {
    expect(activeFilters(parseFilters({ min: "abc" }))).toEqual([]);
  });

  it("chip giá chỉ giữ phần hợp lệ", () => {
    expect(activeFilters(parseFilters({ min: "abc", max: "10tr" })).map((c) => c.label)).toEqual(["Đến 10tr"]);
  });

  it("chip từ khóa giữ các bộ lọc khác", () => {
    const chips = activeFilters(parseFilters({ q: "iphone", grade: "B" }));
    expect(chips[0]).toEqual({ key: "q", label: "“iphone”", href: "/may?grade=B" });
  });

  it("bỏ chip luôn về trang 1", () => {
    const chips = activeFilters(parseFilters({ grade: "A", page: "3" }));
    expect(chips[0].href).toBe("/may");
  });
});

describe("filterHref / clearFiltersHref", () => {
  it("giữ q và sort khi xóa bộ lọc", () => {
    expect(clearFiltersHref(parseFilters({ q: "x", grade: "B", sort: "newest", min: "5tr" }))).toBe("/may?q=x&sort=newest");
  });

  it("đổi trang giữ bộ lọc", () => {
    expect(filterHref(parseFilters({ grade: "A" }), { page: 2 })).toBe("/may?grade=A&page=2");
  });
});

describe("listParams", () => {
  it("bỏ chuỗi giá gốc, giữ tham số truy vấn", () => {
    const p = listParams(parseFilters({ grade: "A", min: "5tr", page: "2" }));
    expect(p).toEqual({ q: undefined, category: undefined, condition: undefined, grade: "A", minPrice: "5000000", maxPrice: undefined, sort: undefined, page: 2 });
  });
});
