-- Bất biến: máy (Device) chỉ thuộc biến thể quản lý theo serial; biến thể phụ kiện không có máy nào.
-- Kiểm tra trong code ("biến thể chưa có máy thì cho đổi loại") không đủ: ở READ COMMITTED, một máy được nhập
-- đúng lúc đổi loại vẫn lọt qua. Hai trigger dưới chặn cả hai chiều, có khóa dòng biến thể nên không còn khe hở.

-- Thêm máy / chuyển máy sang biến thể khác: biến thể phải có serial. FOR SHARE khóa dòng biến thể tới hết giao
-- dịch, nên một lệnh đổi loại biến thể chạy song song phải đợi và sẽ thấy máy này.
CREATE FUNCTION device_requires_serialized_variant() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE serialized boolean;
BEGIN
  SELECT "isSerialized" INTO serialized FROM "ProductVariant" WHERE "id" = NEW."variantId" FOR SHARE;
  IF serialized IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'VARIANT_NOT_SERIALIZED: biến thể % là phụ kiện, không nhận máy theo serial', NEW."variantId";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Device_requires_serialized_variant"
BEFORE INSERT OR UPDATE OF "variantId" ON "Device"
FOR EACH ROW EXECUTE FUNCTION device_requires_serialized_variant();

-- Đổi biến thể sang phụ kiện: không được còn máy nào. Câu SELECT trong hàm dùng snapshot mới, nên thấy cả máy
-- vừa được giao dịch khác ghi xong trong lúc lệnh này chờ khóa.
CREATE FUNCTION variant_accessory_has_no_devices() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."isSerialized" = false AND OLD."isSerialized" = true
     AND EXISTS (SELECT 1 FROM "Device" WHERE "variantId" = NEW."id") THEN
    RAISE EXCEPTION 'VARIANT_HAS_DEVICES: biến thể % đã có máy, không đổi được sang phụ kiện', NEW."id";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "ProductVariant_accessory_has_no_devices"
BEFORE UPDATE OF "isSerialized" ON "ProductVariant"
FOR EACH ROW EXECUTE FUNCTION variant_accessory_has_no_devices();
