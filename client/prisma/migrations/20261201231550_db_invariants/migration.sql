-- CreateIndex
CREATE INDEX "Device_status_createdAt_idx" ON "Device"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Device_status_listedAt_idx" ON "Device"("status", "listedAt");

-- CreateIndex
CREATE INDEX "Device_variantId_idx" ON "Device"("variantId");

-- CreateIndex
CREATE INDEX "Device_acquisitionId_idx" ON "Device"("acquisitionId");

-- CreateIndex
CREATE INDEX "InspectionReport_photoKeys_idx" ON "InspectionReport" USING GIN ("photoKeys");

-- ───────────── Ràng buộc nghiệp vụ ở tầng DB ─────────────
-- Trước đây các quy tắc này chỉ được code TypeScript ép; Prisma Studio, script hay một lệnh update viết tay
-- đều vượt qua được. CHECK là chốt cuối, code vẫn kiểm tra để trả thông báo dễ hiểu.

ALTER TABLE "Device"
  ADD CONSTRAINT "Device_has_identifier" CHECK ("imei" IS NOT NULL OR "serial" IS NOT NULL),
  ADD CONSTRAINT "Device_cost_nonnegative" CHECK ("costPrice" >= 0),
  ADD CONSTRAINT "Device_list_price_positive" CHECK ("listPrice" IS NULL OR "listPrice" > 0),
  ADD CONSTRAINT "Device_battery_range" CHECK ("batteryPct" IS NULL OR "batteryPct" BETWEEN 0 AND 100);

ALTER TABLE "ProductVariant"
  ADD CONSTRAINT "ProductVariant_stock_nonnegative" CHECK ("stockQty" >= 0),
  -- Máy có serial quản lý theo từng Device, không dùng tồn số lượng
  ADD CONSTRAINT "ProductVariant_serialized_no_stock" CHECK (NOT "isSerialized" OR "stockQty" = 0),
  ADD CONSTRAINT "ProductVariant_prices_nonnegative"
    CHECK (("referencePrice" IS NULL OR "referencePrice" >= 0) AND ("newPrice" IS NULL OR "newPrice" >= 0));

ALTER TABLE "InspectionReport"
  ADD CONSTRAINT "InspectionReport_battery_range" CHECK ("batteryPct" IS NULL OR "batteryPct" BETWEEN 0 AND 100);

ALTER TABLE "DeviceCost" ADD CONSTRAINT "DeviceCost_amount_nonnegative" CHECK ("amount" >= 0);
ALTER TABLE "Acquisition" ADD CONSTRAINT "Acquisition_total_nonnegative" CHECK ("totalPrice" >= 0);
ALTER TABLE "Order" ADD CONSTRAINT "Order_total_nonnegative" CHECK ("totalAmount" >= 0);

ALTER TABLE "OrderItem"
  ADD CONSTRAINT "OrderItem_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "OrderItem_price_nonnegative" CHECK ("unitPrice" >= 0),
  -- Một dòng là MỘT máy có serial hoặc MỘT loại phụ kiện, không cả hai, không thiếu cả hai
  ADD CONSTRAINT "OrderItem_device_xor_variant" CHECK (("deviceId" IS NULL) <> ("variantId" IS NULL));

-- ───────────── Bảng chỉ ghi thêm ─────────────
-- Báo cáo kiểm định là bằng chứng khi tranh chấp bảo hành; nhật ký trạng thái là lịch sử máy.
-- Kiểm định lại = tạo báo cáo mới. TRUNCATE (dọn DB test) không kích hoạt trigger mức dòng.
CREATE FUNCTION forbid_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Mã mặc định P0001 (raise_exception). Không dùng restrict_violation: Prisma báo nó thành P2003 "vi phạm
  -- khóa ngoại", dễ bị code xử lý nhầm thành "đang được tham chiếu".
  RAISE EXCEPTION 'Bảng % chỉ được ghi thêm, không sửa/xóa', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER "InspectionReport_append_only"
BEFORE UPDATE OR DELETE ON "InspectionReport"
FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

CREATE TRIGGER "DeviceEvent_append_only"
BEFORE UPDATE OR DELETE ON "DeviceEvent"
FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
