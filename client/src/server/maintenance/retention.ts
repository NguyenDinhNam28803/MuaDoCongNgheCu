// Hết thời hạn lưu thông tin người bán (Cài đặt → sellerDataMonths): xóa ảnh giấy tờ trên kho, xóa tên + SĐT,
// ghi sellerDataPurgedAt. Giữ lại phần không phải dữ liệu cá nhân (loại phiếu, ngày nhập, giá) cho sổ sách.
//
// Thứ tự: xóa ảnh trên kho TRƯỚC, cập nhật DB SAU. Nếu kho lỗi → bỏ qua phiếu đó, lần chạy sau thử lại
// (không bao giờ có cảnh "DB báo đã xóa mà ảnh CCCD vẫn còn trên kho"). Nếu DB lỗi sau khi ảnh đã xóa →
// lần sau xóa lại ảnh (idempotent) rồi cập nhật.
import type { Db } from "../db";
import type { PhotoStore } from "../storage/store";

const MAX_PER_RUN = 500;

/** Lùi `months` tháng theo lịch (31/3 − 1 tháng = 28 hoặc 29/2, không tràn sang tháng 3). */
export function monthsBefore(now: Date, months: number): Date {
  const d = new Date(now);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}

export async function purgeExpiredSellerData(db: Db, store: PhotoStore, months: number, now: Date = new Date()): Promise<number> {
  const cutoff = monthsBefore(now, months);
  const due = await db.acquisition.findMany({
    where: {
      sellerDataPurgedAt: null,
      createdAt: { lt: cutoff },
      OR: [{ sellerName: { not: null } }, { sellerPhone: { not: null } }, { sellerIdDocKey: { not: null } }],
    },
    orderBy: { createdAt: "asc" },
    take: MAX_PER_RUN,
    select: { id: true, sellerIdDocKey: true },
  });
  let purged = 0;
  for (const a of due) {
    if (a.sellerIdDocKey) {
      try {
        await store.delete("id-doc", [a.sellerIdDocKey]);
      } catch {
        continue; // kho ảnh lỗi: giữ nguyên, lần sau thử lại
      }
    }
    const { count } = await db.acquisition.updateMany({
      where: { id: a.id, sellerDataPurgedAt: null },
      data: { sellerName: null, sellerPhone: null, sellerIdDocKey: null, sellerDataPurgedAt: now },
    });
    purged += count;
  }
  return purged;
}
