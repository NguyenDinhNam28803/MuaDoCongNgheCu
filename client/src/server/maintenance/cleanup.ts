// Dọn dẹp định kỳ (route /api/cron/cleanup gọi). Mọi bước idempotent: chạy lại, chạy trùng đều an toàn.
import type { Db } from "../db";
import { releaseExpiredReservations } from "../devices/service";
import { expireOrders } from "../orders/service";

const DAY_MS = 86_400_000;
export const LOG_RETENTION_DAYS = 30;

export type CleanupResult = {
  expiredOrders: number;
  releasedDevices: number;
  deletedSessions: number;
  deletedLoginAttempts: number;
  deletedRateLimitHits: number;
};

export async function runCleanup(db: Db, now: Date = new Date()): Promise<CleanupResult> {
  // Hủy đơn quá hạn trước: bước này tự thả máy của đơn (kèm nhật ký đơn). Sau đó thả nốt máy giữ quá hạn còn lại.
  const expiredOrders = await expireOrders(db, now);
  const releasedDevices = await releaseExpiredReservations(db, now);
  const old = new Date(now.getTime() - LOG_RETENTION_DAYS * DAY_MS);
  const [sessions, attempts, hits] = await Promise.all([
    db.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.loginAttempt.deleteMany({ where: { createdAt: { lt: old } } }),
    db.rateLimitHit.deleteMany({ where: { createdAt: { lt: old } } }),
  ]);
  return {
    expiredOrders,
    releasedDevices,
    deletedSessions: sessions.count,
    deletedLoginAttempts: attempts.count,
    deletedRateLimitHits: hits.count,
  };
}
