import { describe, expect, it } from "vitest";
import { conditionLabel, facebookShareUrl, shareText } from "./share";

const used = {
  productName: "iPhone 13",
  variantLabel: "128GB · Xanh",
  condition: "USED" as const,
  grade: "A" as const,
  isRefurbished: true,
  batteryPct: 88,
  listPrice: 9_500_000n,
};

describe("share", () => {
  it("summarises a used device with grade, battery and price", () => {
    expect(shareText(used, "TECNOVA")).toBe(
      "iPhone 13 128GB · Xanh · Cũ · Hạng A · Đã tân trang · Pin 88% · 9.500.000 ₫ — ảnh thật, có báo cáo kiểm định tại TECNOVA",
    );
  });

  it("new devices: no battery, label Mới; missing price is skipped", () => {
    expect(conditionLabel({ condition: "NEW", grade: null, isRefurbished: false })).toBe("Mới");
    expect(shareText({ ...used, condition: "NEW", grade: null, isRefurbished: false, listPrice: null }, "S")).toBe(
      "iPhone 13 128GB · Xanh · Mới — ảnh thật, có báo cáo kiểm định tại S",
    );
  });

  it("encodes the URL for the Facebook sharer", () => {
    expect(facebookShareUrl("https://shop.vn/may/a-b?x=1&y=2")).toBe(
      "https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fshop.vn%2Fmay%2Fa-b%3Fx%3D1%26y%3D2",
    );
  });
});
