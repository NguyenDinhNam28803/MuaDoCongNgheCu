// Ảnh mã VietQR theo "Quick Link" của vietqr.io (đã đối chiếu tài liệu 12/2026):
//   https://img.vietqr.io/image/<BANK_ID>-<ACCOUNT_NO>-<TEMPLATE>.svg?amount=<AMOUNT>&addInfo=<DESCRIPTION>&accountName=<NAME>
// BANK_ID nhận mã BIN 6 số; nội dung tối đa 50 ký tự, không ký tự đặc biệt; số tiền dương, tối đa 13 chữ số.
// Không gọi API, không cần khóa: trình duyệt khách tải ảnh trực tiếp (host đã thêm vào CSP img-src).
import type { ShopInfo } from "../shop/settings";

export const VIETQR_ORIGIN = "https://img.vietqr.io";

type Bank = Pick<ShopInfo, "bankBin" | "bankAccountNo" | "bankAccountName">;

export function bankConfigured(shop: Bank): boolean {
  return /^\d{6}$/.test(shop.bankBin) && /^\d{4,19}$/.test(shop.bankAccountNo);
}

/** Bỏ dấu tiếng Việt và ký tự đặc biệt (ngân hàng thường chỉ nhận A–Z, 0–9, khoảng trắng). */
export function plainText(s: string, max: number): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** URL ảnh QR, hoặc null khi shop chưa cài tài khoản / số tiền không hợp lệ (trang hiện thông tin dạng chữ). */
export function vietQrImageUrl(shop: Bank, amount: bigint, description: string): string | null {
  if (!bankConfigured(shop) || amount <= 0n || amount.toString().length > 13) return null;
  const params = new URLSearchParams({ amount: amount.toString(), addInfo: plainText(description, 50) });
  const name = plainText(shop.bankAccountName, 50).toUpperCase();
  if (name) params.set("accountName", name);
  return `${VIETQR_ORIGIN}/image/${shop.bankBin}-${shop.bankAccountNo}-compact2.svg?${params}`;
}
