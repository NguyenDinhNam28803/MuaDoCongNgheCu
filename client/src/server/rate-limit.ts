// Giới hạn tần suất dùng chung, lưu trong Postgres (không cần Redis cho quy mô một cửa hàng).
// Mềm: hai request đồng thời có thể cùng lọt ở lần cuối — chấp nhận được vì mục tiêu là chặn spam hàng loạt,
// còn ràng buộc cứng (một máy chỉ một đơn giữ) đã nằm ở DB.
import type { Db } from "./db";

export type RateLimit = { limit: number; windowMs: number };

/** Ghi nhận một lần gọi nếu còn hạn mức. Trả về false (và không ghi) khi đã vượt. */
export async function consumeRateLimit(db: Db, key: string, rule: RateLimit, now: Date = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - rule.windowMs);
  const used = await db.rateLimitHit.count({ where: { key, createdAt: { gt: since } } });
  if (used >= rule.limit) return false;
  await db.rateLimitHit.create({ data: { key, createdAt: now } });
  return true;
}
