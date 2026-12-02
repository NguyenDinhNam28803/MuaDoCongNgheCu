import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Kiểm tra header `Authorization: Bearer <CRON_SECRET>` (Vercel Cron gửi đúng dạng này).
 * So sánh băm SHA-256 bằng timingSafeEqual: thời gian không phụ thuộc vào số ký tự đúng, cũng không lộ độ dài.
 * Chưa đặt CRON_SECRET (hoặc quá ngắn) → luôn từ chối, không bao giờ "mở cửa" mặc định.
 */
export function isAuthorizedCron(authorization: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < 16 || !authorization) return false;
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`));
}
