// Số việc cần xử lý hiện trên menu admin (sidebar màn rộng + nút "Thêm" trên điện thoại).
import { can } from "../auth/permissions";
import type { SessionUser } from "../auth/session";
import type { Db } from "../db";
import { countTab } from "../inventory/queries";
import { countOrdersByStatus } from "../orders/queries";

export type AdminBadges = {
  /** Máy chờ xử lý (mới nhập, kiểm định, tân trang, khách trả) */
  processing: number;
  /** Đơn online chờ xác nhận và còn hạn giữ máy — đơn quá hạn không cần gọi khách nữa */
  pendingOrders: number;
};

export async function adminBadges(db: Db, viewer: SessionUser, now: Date = new Date()): Promise<AdminBadges> {
  const [processing, orders] = await Promise.all([
    countTab(db, "processing", now),
    can(viewer.role, "order.sell") ? countOrdersByStatus(db, viewer, now) : null,
  ]);
  return { processing, pendingOrders: orders?.pendingActive ?? 0 };
}
