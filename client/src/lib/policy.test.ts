import { describe, expect, it } from "vitest";
import { daysIn } from "./policy";

describe("daysIn", () => {
  it.each([
    ["Đổi máy hoặc hoàn tiền trong 7 ngày nếu máy không đúng như mô tả", 7],
    ["Đổi trong 15 NGÀY", 15],
    ["Liên hệ cửa hàng", null],
    ["", null],
  ])("%s → %o", (text, n) => {
    expect(daysIn(text)).toBe(n);
  });
});
