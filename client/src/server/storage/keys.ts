import { randomBytes } from "node:crypto";
import { THUMB_WIDTH } from "@/lib/photo-sizes";

/** id-doc: giấy tờ người bán (bucket riêng tư). device: ảnh máy (bucket công khai, dùng ở P4). */
export type PhotoKind = "id-doc" | "device";

export const PHOTO_PREFIX: Record<PhotoKind, string> = { "id-doc": "id-docs", device: "devices" };
const PREFIX = PHOTO_PREFIX;

export function buildPhotoKey(kind: PhotoKind, now: Date = new Date()): string {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${PREFIX[kind]}/${yyyy}/${mm}/${randomBytes(12).toString("hex")}.webp`;
}

/** Chỉ chấp nhận đúng định dạng key do buildPhotoKey sinh ra — chặn key giả / path traversal. */
export function isKeyOfKind(key: string, kind: PhotoKind): boolean {
  return new RegExp(`^${PREFIX[kind]}/\\d{4}/\\d{2}/[a-f0-9]{24}\\.webp$`).test(key);
}

/** Ảnh máy có thêm một bản thu nhỏ cho lưới sản phẩm (website tải ảnh này trên điện thoại thay vì ảnh 1600px). */
const THUMB_SUFFIX = `_${THUMB_WIDTH}.webp`;

/**
 * Key bản thu nhỏ suy ra từ key ảnh gốc (không lưu riêng trong DB): `devices/2026/12/<hex>.webp` →
 * `devices/2026/12/<hex>_480.webp`. Chỉ ảnh máy (bucket công khai) có bản thu nhỏ.
 */
export function thumbKeyOf(key: string): string {
  if (!isKeyOfKind(key, "device")) throw new Error("Không phải key ảnh máy");
  return key.slice(0, -".webp".length) + THUMB_SUFFIX;
}

/** Ngược lại của thumbKeyOf; null nếu key không phải bản thu nhỏ hợp lệ. */
export function mainKeyOfThumb(key: string): string | null {
  if (!key.endsWith(THUMB_SUFFIX)) return null;
  const main = key.slice(0, -THUMB_SUFFIX.length) + ".webp";
  return isKeyOfKind(main, "device") ? main : null;
}
