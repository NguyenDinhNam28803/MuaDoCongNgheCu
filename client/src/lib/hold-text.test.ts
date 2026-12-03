import { describe, expect, it } from "vitest";
import { holdText } from "./hold-text";

describe("holdText", () => {
  it("đọc số phút giữ máy cho khách", () => {
    expect(holdText(120)).toBe("2 giờ");
    expect(holdText(90)).toBe("1 giờ 30 phút");
    expect(holdText(45)).toBe("45 phút");
    expect(holdText(1440)).toBe("24 giờ");
  });
});
