import { describe, expect, it } from "vitest";
import { DEFAULT_SHOP_INFO } from "@/server/shop/settings";
import { mapsEmbedUrl, mapsUrl } from "./maps";

describe("mapsUrl", () => {
  it("dựng link tìm đường Google Maps theo địa chỉ", () => {
    expect(mapsUrl("12 Lê Lợi, Q1")).toBe("https://www.google.com/maps/search/?api=1&query=12%20L%C3%AA%20L%E1%BB%A3i%2C%20Q1");
  });

  it.each(["", "   ", DEFAULT_SHOP_INFO.address])("không có địa chỉ thật (%s) → null", (a) => {
    expect(mapsUrl(a)).toBeNull();
  });
});

describe("mapsEmbedUrl", () => {
  it("dựng link nhúng bản đồ không cần API key", () => {
    expect(mapsEmbedUrl(" 12 Lê Lợi, Q1 ")).toBe("https://www.google.com/maps?q=12%20L%C3%AA%20L%E1%BB%A3i%2C%20Q1&output=embed");
  });

  it.each(["", DEFAULT_SHOP_INFO.address])("không có địa chỉ thật (%s) → null", (a) => {
    expect(mapsEmbedUrl(a)).toBeNull();
  });
});
