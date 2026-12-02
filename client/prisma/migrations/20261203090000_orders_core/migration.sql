-- Lõi đơn hàng: link xem đơn cho khách, trạng thái thanh toán, giữ máy theo đơn, nhật ký đơn, gắn dòng đơn với
-- vòng đời máy. Phần SQL tay ở cuối: ràng buộc Prisma không biểu diễn được.

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('UNPAID', 'PAID', 'REFUNDED');

-- AlterTable
ALTER TABLE "Device" ADD COLUMN     "reservedOrderId" TEXT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "accessToken" TEXT,
ADD COLUMN     "cancelReason" TEXT,
ADD COLUMN     "completedAt" TIMESTAMP(3),
ADD COLUMN     "holdUntil" TIMESTAMP(3),
ADD COLUMN     "paidAt" TIMESTAMP(3),
ADD COLUMN     "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'UNPAID';

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "cycleId" TEXT,
ADD COLUMN     "releasedAt" TIMESTAMP(3),
ADD COLUMN     "returnedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "OrderEvent" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "fromStatus" "OrderStatus",
    "toStatus" "OrderStatus" NOT NULL,
    "actorId" TEXT,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OrderEvent_orderId_createdAt_idx" ON "OrderEvent"("orderId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Order_accessToken_key" ON "Order"("accessToken");

-- CreateIndex
CREATE INDEX "Order_status_createdAt_idx" ON "Order"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Order_completedAt_idx" ON "Order"("completedAt");

-- AddForeignKey
ALTER TABLE "Device" ADD CONSTRAINT "Device_reservedOrderId_fkey" FOREIGN KEY ("reservedOrderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderEvent" ADD CONSTRAINT "OrderEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderEvent" ADD CONSTRAINT "OrderEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "DeviceCycle"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Đơn cũ (nếu có) cần token trước khi bắt buộc.
UPDATE "Order" SET "accessToken" = replace(gen_random_uuid()::text, '-', '') WHERE "accessToken" IS NULL;
ALTER TABLE "Order" ALTER COLUMN "accessToken" SET NOT NULL;

-- ───────────── SQL tay ─────────────

-- Một máy chỉ thuộc MỘT dòng đơn còn hiệu lực: chốt chống bán trùng ở tầng DB, kể cả khi hai kênh (web + quầy)
-- cùng tạo đơn đúng một lúc. Dòng được "nhả" (releasedAt) khi đơn hủy, khách trả máy hoặc shop mua lại máy.
CREATE UNIQUE INDEX "OrderItem_device_active" ON "OrderItem"("deviceId")
  WHERE "deviceId" IS NOT NULL AND "releasedAt" IS NULL;

ALTER TABLE "OrderItem"
  ADD CONSTRAINT "OrderItem_returned_is_released" CHECK ("returnedAt" IS NULL OR "releasedAt" IS NOT NULL);

-- Mã đơn tăng dần, không trùng khi tạo song song (không dùng count()+1).
CREATE SEQUENCE "order_code_seq";

-- Nhật ký đơn chỉ ghi thêm, như DeviceEvent.
CREATE TRIGGER "OrderEvent_append_only"
BEFORE UPDATE OR DELETE ON "OrderEvent"
FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
