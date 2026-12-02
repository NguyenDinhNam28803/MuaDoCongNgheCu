-- Thời hạn lưu dữ liệu người bán (Nghị định 13/2023 về bảo vệ dữ liệu cá nhân: chỉ lưu trong thời gian cần thiết).
-- Job dọn dẹp xóa tên/SĐT/ảnh giấy tờ của phiếu nhập quá hạn và đánh dấu thời điểm xóa.
ALTER TABLE "Acquisition" ADD COLUMN "sellerDataPurgedAt" TIMESTAMP(3);

-- Job tìm phiếu còn dữ liệu cá nhân, cũ hơn hạn lưu.
CREATE INDEX "Acquisition_retention_idx" ON "Acquisition" ("createdAt") WHERE "sellerDataPurgedAt" IS NULL;
