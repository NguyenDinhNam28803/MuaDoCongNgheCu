import { describe, expect, it } from "vitest";
import { plainText, vietQrImageUrl } from "./vietqr";

const bank = { bankBin: "970436", bankAccountNo: "0123456789", bankAccountName: "Nguyễn Văn Đức" };

describe("vietQrImageUrl", () => {
  it("builds the documented quick-link format with plain-ASCII description and account name", () => {
    expect(vietQrImageUrl(bank, 9_500_000n, "DH26120001")).toBe(
      "https://img.vietqr.io/image/970436-0123456789-compact2.svg?amount=9500000&addInfo=DH26120001&accountName=NGUYEN+VAN+DUC",
    );
  });

  it("returns null when the shop has no bank account or the amount is invalid", () => {
    expect(vietQrImageUrl({ ...bank, bankBin: "" }, 1n, "x")).toBeNull();
    expect(vietQrImageUrl({ ...bank, bankAccountNo: "12" }, 1n, "x")).toBeNull();
    expect(vietQrImageUrl(bank, 0n, "x")).toBeNull();
    expect(vietQrImageUrl(bank, 10n ** 13n, "x")).toBeNull();
  });

  it("omits accountName when empty", () => {
    expect(vietQrImageUrl({ ...bank, bankAccountName: "" }, 1000n, "DH1")).not.toContain("accountName");
  });
});

describe("plainText", () => {
  it("strips accents and special characters, caps length", () => {
    expect(plainText("Thanh toán đơn #DH-01 (iPhone)", 50)).toBe("Thanh toan don DH 01 iPhone");
    expect(plainText("a".repeat(80), 50)).toHaveLength(50);
  });
});
