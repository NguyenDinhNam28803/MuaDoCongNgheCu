-- CreateTable
CREATE TABLE "AccessoryLot" (
    "id" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "receivedQty" INTEGER NOT NULL,
    "remainingQty" INTEGER NOT NULL,
    "unitCost" BIGINT,
    "isOpening" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccessoryLot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccessoryLotUse" (
    "id" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "orderItemId" TEXT,
    "reason" TEXT,
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccessoryLotUse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AccessoryLot_variantId_createdAt_id_idx" ON "AccessoryLot"("variantId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "AccessoryLotUse_lotId_idx" ON "AccessoryLotUse"("lotId");

-- CreateIndex
CREATE INDEX "AccessoryLotUse_orderItemId_idx" ON "AccessoryLotUse"("orderItemId");

-- AddForeignKey
ALTER TABLE "AccessoryLot" ADD CONSTRAINT "AccessoryLot_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessoryLotUse" ADD CONSTRAINT "AccessoryLotUse_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "AccessoryLot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessoryLotUse" ADD CONSTRAINT "AccessoryLotUse_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ───────────── Viết tay: ràng buộc nghiệp vụ của lô phụ kiện ─────────────
ALTER TABLE "AccessoryLot"
  ADD CONSTRAINT "AccessoryLot_received_positive" CHECK ("receivedQty" > 0),
  ADD CONSTRAINT "AccessoryLot_remaining_range" CHECK ("remainingQty" BETWEEN 0 AND "receivedQty"),
  ADD CONSTRAINT "AccessoryLot_cost_nonnegative" CHECK ("unitCost" IS NULL OR "unitCost" >= 0),
  -- Chỉ lô tồn đầu kỳ mới được tạm chưa có giá; lô nhập mới luôn có giá
  ADD CONSTRAINT "AccessoryLot_cost_required" CHECK ("isOpening" OR "unitCost" IS NOT NULL);

ALTER TABLE "AccessoryLotUse"
  ADD CONSTRAINT "AccessoryLotUse_quantity_positive" CHECK ("quantity" > 0),
  -- Lấy hàng khỏi lô vì bán (có dòng đơn) hoặc xuất bớt (có lý do)
  ADD CONSTRAINT "AccessoryLotUse_sale_or_reason" CHECK ("orderItemId" IS NOT NULL OR "reason" IS NOT NULL);

-- Lượt lấy hàng là lịch sử giá vốn: chỉ ghi thêm.
CREATE TRIGGER "AccessoryLotUse_append_only"
BEFORE UPDATE OR DELETE ON "AccessoryLotUse"
FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

-- Giá vốn lô đặt được MỘT lần: báo cáo JOIN giá lô (không chụp vào lượt bán), nên đổi giá sẽ âm thầm sửa lãi
-- các tháng đã chốt. Lô đầu kỳ được phép đi từ NULL → số một lần; số lượng đã nhập cũng không đổi.
CREATE FUNCTION accessory_lot_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."unitCost" IS NOT NULL AND NEW."unitCost" IS DISTINCT FROM OLD."unitCost" THEN
    RAISE EXCEPTION 'Giá vốn của lô phụ kiện đã đặt, không sửa được';
  END IF;
  IF NEW."receivedQty" <> OLD."receivedQty" OR NEW."variantId" <> OLD."variantId" OR NEW."isOpening" <> OLD."isOpening" THEN
    RAISE EXCEPTION 'Không sửa được số lượng nhập / phụ kiện của lô';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "AccessoryLot_guard"
BEFORE UPDATE ON "AccessoryLot"
FOR EACH ROW EXECUTE FUNCTION accessory_lot_guard();

-- Tồn kho phụ kiện có sẵn → một lô "tồn đầu kỳ" chưa có giá; chủ shop nhập giá sau trên trang Catalog.
-- Đơn đã bán trước đây không có lượt lấy lô → báo cáo xếp vào "chưa có giá vốn".
INSERT INTO "AccessoryLot" ("id", "variantId", "receivedQty", "remainingQty", "unitCost", "isOpening", "note")
SELECT 'opening_' || v."id", v."id", v."stockQty", v."stockQty", NULL, true, 'Tồn đầu kỳ (trước khi quản lý theo lô)'
FROM "ProductVariant" v
WHERE NOT v."isSerialized" AND v."stockQty" > 0;
