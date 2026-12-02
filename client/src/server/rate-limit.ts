// Giới hạn tần suất dùng chung, lưu trong Postgres (không cần Redis cho quy mô một cửa hàng).
// Mềm: hai request đồng thời có thể cùng lọt ở lần cuối — chấp nhận được vì mục tiêu là chặn spam hàng loạt,
// còn ràng buộc cứng (một máy chỉ một đơn giữ) đã nằm ở DB.
import type { Db } from "./db";

export type RateLimit = { limit: number; windowMs: number };

/** Đã dùng hết hạn mức trong cửa sổ thời gian chưa (chỉ đọc). */
export async function isRateLimited(db: Db, key: string, rule: RateLimit, now: Date = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - rule.windowMs);
  return (await db.rateLimitHit.count({ where: { key, createdAt: { gt: since } } })) >= rule.limit;
}

/** Ghi một lần dùng. Tách khỏi bước kiểm tra để chỉ tính những lần THÀNH CÔNG (vd. đơn đã tạo). */
export async function recordRateLimitHit(db: Db, key: string, now: Date = new Date()): Promise<void> {
  await db.rateLimitHit.create({ data: { key, createdAt: now } });
}

/** Kiểm tra + ghi trong một bước (tính mọi lần gọi). Trả về false (và không ghi) khi đã vượt. */
export async function consumeRateLimit(db: Db, key: string, rule: RateLimit, now: Date = new Date()): Promise<boolean> {
  if (await isRateLimited(db, key, rule, now)) return false;
  await recordRateLimitHit(db, key, now);
  return true;
}
