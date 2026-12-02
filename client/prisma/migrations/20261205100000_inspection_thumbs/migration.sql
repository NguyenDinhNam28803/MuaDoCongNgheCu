-- Ảnh thu nhỏ 480px cho lưới sản phẩm. ADD COLUMN ... DEFAULT không phải UPDATE từng dòng nên trigger
-- forbid_mutation (chặn UPDATE/DELETE báo cáo kiểm định) không bị kích hoạt; báo cáo cũ = false (dùng ảnh gốc).
ALTER TABLE "InspectionReport" ADD COLUMN "hasThumbs" BOOLEAN NOT NULL DEFAULT false;
