import { describe, expect, it } from "vitest";
import { accessoryGroup, parseGroup } from "./accessory-group";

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
