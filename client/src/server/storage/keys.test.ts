import { describe, expect, it } from "vitest";
import { buildPhotoKey, isKeyOfKind, mainKeyOfThumb, thumbKeyOf } from "./keys";

describe("buildPhotoKey", () => {
  it("builds id-doc keys under id-docs/YYYY/MM", () => {
    expect(buildPhotoKey("id-doc", new Date("2026-11-14T00:00:00Z"))).toMatch(/^id-docs\/2026\/11\/[a-f0-9]{24}\.webp$/);
  });

  it("builds device keys under devices/YYYY/MM and never repeats", () => {
    const a = buildPhotoKey("device", new Date("2026-01-05T00:00:00Z"));
    const b = buildPhotoKey("device", new Date("2026-01-05T00:00:00Z"));
    expect(a).toMatch(/^devices\/2026\/01\/[a-f0-9]{24}\.webp$/);
    expect(a).not.toBe(b);
  });
});

describe("isKeyOfKind", () => {
  it.each([
    ["id-docs/2026/11/abcdef0123456789abcdef01.webp", "id-doc", true],
    ["devices/2026/11/abcdef0123456789abcdef01.webp", "device", true],
    ["id-docs/2026/11/abcdef0123456789abcdef01.webp", "device", false],
    ["id-docs/../devices/x.webp", "id-doc", false],
    ["id-docs/2026/11/x.webp", "id-doc", false],
    ["/id-docs/2026/11/abcdef0123456789abcdef01.webp", "id-doc", false],
  ] as const)("%s as %s → %s", (key, kind, expected) => {
    expect(isKeyOfKind(key, kind)).toBe(expected);
  });
});

describe("thumbnail keys", () => {
  const main = "devices/2026/12/abcdef0123456789abcdef01.webp";
  it("derive from the main key and back", () => {
    expect(thumbKeyOf(main)).toBe("devices/2026/12/abcdef0123456789abcdef01_480.webp");
    expect(mainKeyOfThumb(thumbKeyOf(main))).toBe(main);
  });
  it("exist only for device photos and reject foreign keys", () => {
    expect(() => thumbKeyOf("id-docs/2026/12/abcdef0123456789abcdef01.webp")).toThrow();
    expect(mainKeyOfThumb(main)).toBeNull();
    expect(mainKeyOfThumb("id-docs/2026/12/abcdef0123456789abcdef01_480.webp")).toBeNull();
    expect(mainKeyOfThumb("devices/khac/x_480.webp")).toBeNull();
  });
});
