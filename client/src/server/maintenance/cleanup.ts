// Dọn dẹp định kỳ (route /api/cron/cleanup gọi). Mọi bước idempotent: chạy lại, chạy trùng đều an toàn.
import type { Db } from "../db";
import { releaseExpiredReservations } from "../devices/service";
import { expireOrders } from "../orders/service";
import { getShopInfo } from "../shop/settings";
import type { PhotoStore } from "../storage/store";
import { deleteOrphanPhotos } from "./photos";
import { purgeExpiredSellerData } from "./retention";

const DAY_MS = 86_400_000;
export const LOG_RETENTION_DAYS = 30;

export type CleanupResult = {
  expiredOrders: number;
  releasedDevices: number;
  deletedSessions: number;
  deletedLoginAttempts: number;
  deletedRateLimitHits: number;
  /** null = không chạy (chưa cấu hình kho ảnh) */
  purgedSellerData: number | null;
  deletedOrphanPhotos: number | null;
};

export async function runCleanup(db: Db, now: Date = new Date(), deps: { store?: PhotoStore } = {}): Promise<CleanupResult> {
  // Hủy đơn quá hạn trước: bước này tự thả máy của đơn (kèm nhật ký đơn). Sau đó thả nốt máy giữ quá hạn còn lại.
  const expiredOrders = await expireOrders(db, now);
  const releasedDevices = await releaseExpiredReservations(db, now);
  const old = new Date(now.getTime() - LOG_RETENTION_DAYS * DAY_MS);
  const [sessions, attempts, hits] = await Promise.all([
    db.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.loginAttempt.deleteMany({ where: { createdAt: { lt: old } } }),
    db.rateLimitHit.deleteMany({ where: { createdAt: { lt: old } } }),
  ]);
  // Hai bước đụng kho ảnh chỉ chạy khi có kho (route cron truyền vào). Hạn lưu dữ liệu người bán lấy từ Cài đặt.
  let purgedSellerData: number | null = null;
  let deletedOrphans: number | null = null;
  if (deps.store) {
    const { sellerDataMonths } = await getShopInfo(db);
    purgedSellerData = await purgeExpiredSellerData(db, deps.store, sellerDataMonths, now);
    deletedOrphans = await deleteOrphanPhotos(db, deps.store, now);
  }
  return {
    purgedSellerData,
    deletedOrphanPhotos: deletedOrphans,
    expiredOrders,
    releasedDevices,
    deletedSessions: sessions.count,
    deletedLoginAttempts: attempts.count,
    deletedRateLimitHits: hits.count,
  };
}
