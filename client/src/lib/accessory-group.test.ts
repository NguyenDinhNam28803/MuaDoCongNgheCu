import { describe, expect, it } from "vitest";
import { ACCESSORY_GROUPS, ACCESSORY_GROUP_IMAGE, accessoryGroup, parseGroup } from "./accessory-group";

describe("accessoryGroup", () => {
  it.each([
    ["Củ sạc 20W", "charge"],
    ["CAP SAC Type-C", "charge"],
    ["Pin dự phòng 10.000mAh", "charge"],
    ["Kính cường lực Samsung", "protect"],
    ["op lung iPhone 13", "protect"],
    ["Miếng dán màn hình", "protect"],
    ["Ốp sạc không dây", "protect"],
    ["Tai nghe Bluetooth", "audio"],
    ["Loa mini", "audio"],
    ["Giá đỡ điện thoại", "other"],
    ["Kinhdoanh box", "other"],
  ])("%s → %s", (name, group) => {
    expect(accessoryGroup(name)).toBe(group);
  });
});

describe("parseGroup", () => {
  it.each([
    ["charge", "charge"],
    ["xyz", undefined],
    [undefined, undefined],
    [["audio"], undefined],
  ])("%o → %o", (v, g) => {
    expect(parseGroup(v)).toBe(g);
  });
});

describe("ACCESSORY_GROUP_IMAGE", () => {
  it("mỗi nhóm có một ảnh SVG riêng trong public/accessories", async () => {
    const { existsSync } = await import("node:fs");
    const paths = ACCESSORY_GROUPS.map((g) => ACCESSORY_GROUP_IMAGE[g]);
    expect(new Set(paths).size).toBe(ACCESSORY_GROUPS.length);
    for (const p of paths) expect(existsSync(`public${p}`)).toBe(true);
  });
});
