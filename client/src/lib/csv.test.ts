import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("toCsv", () => {
  it("starts with a UTF-8 BOM, uses CRLF, keeps Vietnamese text and big amounts exact", () => {
    const out = toCsv(["Mã đơn", "Thành tiền"], [["DH26120001", 9_500_000_000n]]);
    expect(out.startsWith("﻿Mã đơn,Thành tiền\r\n")).toBe(true);
    expect(out).toContain("DH26120001,9500000000\r\n");
  });

  it("quotes commas, quotes and newlines", () => {
    expect(toCsv(["a"], [['Củ sạc "20W", trắng']]).split("\r\n")[1]).toBe('"Củ sạc ""20W"", trắng"');
    expect(toCsv(["a"], [["dòng 1\ndòng 2"]]).split("\r\n")[1]).toBe('"dòng 1\ndòng 2"');
  });

  it("neutralises spreadsheet formulas in text cells but not in numbers", () => {
    const row = toCsv(["a", "b", "c", "d"], [['=HYPERLINK("http://x")', "+84912", "@SUM(A1)", -5]]).split("\r\n")[1];
    expect(row).toBe(`"'=HYPERLINK(""http://x"")",'+84912,'@SUM(A1),-5`);
  });

  it("empty cells for null/undefined", () => {
    expect(toCsv(["a", "b"], [[null, undefined]]).split("\r\n")[1]).toBe(",");
  });
});
