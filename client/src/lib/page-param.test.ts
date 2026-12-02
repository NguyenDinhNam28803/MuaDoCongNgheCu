import { describe, expect, it } from "vitest";
import { MAX_PAGE, parsePageParam } from "./page-param";

describe("parsePageParam", () => {
  it.each([
    ["3", 3],
    [undefined, 1],
    ["", 1],
    ["abc", 1],
    ["0", 1],
    ["-2", 1],
    ["1.5", 1],
    ["1e400", 1],
    ["Infinity", 1],
    ["99999999999999999999", 1],
    ["50000", MAX_PAGE],
  ])("%s → %s", (raw, expected) => {
    expect(parsePageParam(raw)).toBe(expected);
  });
});
