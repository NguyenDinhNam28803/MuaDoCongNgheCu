-- Vòng đời trong kho (DeviceCycle): mỗi lần máy được nhập là một vòng có phiếu nhập + giá vốn + chi phí riêng.
-- Trước đây mua lại máy đã bán ghi đè Device.acquisitionId/costPrice → mất nguồn gốc người bán đầu, và chi phí
-- tân trang lần trước vẫn tính vào lãi lần sau.

-- CreateTable
CREATE TABLE "DeviceCycle" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "acquisitionId" TEXT,
    "costPrice" BIGINT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "DeviceCycle_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "DeviceCycle_acquisitionId_idx" ON "DeviceCycle"("acquisitionId");
CREATE UNIQUE INDEX "DeviceCycle_deviceId_seq_key" ON "DeviceCycle"("deviceId", "seq");
ALTER TABLE "DeviceCycle" ADD CONSTRAINT "DeviceCycle_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DeviceCycle" ADD CONSTRAINT "DeviceCycle_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Mỗi máy đúng MỘT vòng đang mở (vòng cuối). Mua lại = đóng vòng cũ rồi mở vòng mới trong cùng giao dịch.
CREATE UNIQUE INDEX "DeviceCycle_one_open_per_device" ON "DeviceCycle"("deviceId") WHERE "endedAt" IS NULL;
ALTER TABLE "DeviceCycle" ADD CONSTRAINT "DeviceCycle_seq_positive" CHECK ("seq" >= 1);
ALTER TABLE "DeviceCycle" ADD CONSTRAINT "DeviceCycle_cost_nonnegative" CHECK ("costPrice" >= 0);

-- Chuyển dữ liệu: mỗi máy hiện có thành vòng 1, đang mở. Lịch sử các lần mua lại trước đây đã bị ghi đè nên
-- không dựng lại được; mốc bắt đầu lấy lần INTAKE gần nhất (nếu có) cho gần đúng với vòng hiện tại.
INSERT INTO "DeviceCycle" ("id", "deviceId", "seq", "acquisitionId", "costPrice", "startedAt")
SELECT gen_random_uuid()::text, d."id", 1, d."acquisitionId", d."costPrice",
       COALESCE(
         (SELECT max(e."createdAt") FROM "DeviceEvent" e WHERE e."deviceId" = d."id" AND e."toStatus" = 'INTAKE'),
         d."createdAt")
FROM "Device" d;

-- DeviceCost.cycleId: thêm cột, gán vòng duy nhất của máy, rồi mới bắt buộc.
ALTER TABLE "DeviceCost" ADD COLUMN "cycleId" TEXT;
UPDATE "DeviceCost" c SET "cycleId" = y."id" FROM "DeviceCycle" y WHERE y."deviceId" = c."deviceId";
ALTER TABLE "DeviceCost" ALTER COLUMN "cycleId" SET NOT NULL;
CREATE INDEX "DeviceCost_cycleId_idx" ON "DeviceCost"("cycleId");
ALTER TABLE "DeviceCost" ADD CONSTRAINT "DeviceCost_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "DeviceCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Máy mới luôn có vòng 1, dù được tạo bằng code nhập máy, script hay test — bất biến nằm ở DB.
CREATE FUNCTION device_open_first_cycle() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "DeviceCycle" ("id", "deviceId", "seq", "acquisitionId", "costPrice", "startedAt")
  VALUES (gen_random_uuid()::text, NEW."id", 1, NEW."acquisitionId", NEW."costPrice", NEW."createdAt");
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Device_open_first_cycle"
AFTER INSERT ON "Device"
FOR EACH ROW EXECUTE FUNCTION device_open_first_cycle();
