import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Màu của admin phải đi qua token trong globals.css (vd bg-subtle, border-warn-line) để đổi theme ở một chỗ.
// Test này chặn mã hex viết thẳng trong className (`bg-[#f8faf9]`) quay lại.
const ROOTS = ["src/app/admin", "src/components/admin"];
const HEX_CLASS = /-\[#[0-9a-fA-F]{3,8}\]/g;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return walk(p);
    return p.endsWith(".tsx") ? [p] : [];
  });
}

describe("admin không dùng mã màu hex trong className", () => {
  it("mọi màu đi qua token", () => {
    const hits = ROOTS.flatMap(walk).flatMap((file) =>
      (readFileSync(file, "utf8").match(HEX_CLASS) ?? []).map((m) => `${file}: ${m}`),
    );
    expect(hits).toEqual([]);
  });
});
