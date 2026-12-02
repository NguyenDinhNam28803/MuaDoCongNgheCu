// Thông tin cửa hàng hiển thị trên website (ShopSetting key "shop.info"), gộp với mặc định.
import { z } from "zod";
import type { Db } from "../db";
import { assertCan } from "../auth/permissions";
import type { SessionUser } from "../auth/session";
import { normalizePhone } from "../auth/phone";

export type ShopInfo = {
  name: string;
  phone: string;
  zalo: string;
  address: string;
  hours: string;
  warrantyUsedDays: number;
  warrantyText: string;
  returnText: string;
  /** Bảo hành máy mới (tháng), theo chính sách hãng */
  warrantyNewMonths: number;
  /** Đơn online giữ máy bao lâu (phút) trước khi tự hủy */
  holdMinutes: number;
  /** Ngân hàng nhận chuyển khoản (VietQR); để trống = không hiện mã QR */
  bankBin: string;
  bankAccountNo: string;
  bankAccountName: string;
  /** Máy tồn quá số ngày này thì báo cáo cảnh báo */
  staleDays: number;
  /** Giữ tên/SĐT/ảnh giấy tờ người bán bao nhiêu tháng kể từ ngày nhập, quá hạn tự xóa */
  sellerDataMonths: number;
};

export const DEFAULT_SHOP_INFO: ShopInfo = {
  name: "TECNOVA",
  phone: "0900000000",
  zalo: "0900000000",
  address: "Cập nhật địa chỉ trong Quản trị → Cài đặt",
  hours: "8:00 – 21:00 hằng ngày",
  warrantyUsedDays: 30,
  warrantyText:
    "Máy đã qua sử dụng bảo hành 30 ngày lỗi phần cứng do nhà sản xuất. Máy mới bảo hành theo chính sách hãng.",
  returnText:
    "Đổi máy hoặc hoàn tiền trong 7 ngày nếu máy không đúng như mô tả trong báo cáo kiểm định. Mang theo phiếu bảo hành khi đổi trả.",
  warrantyNewMonths: 12,
  holdMinutes: 120,
  bankBin: "",
  bankAccountNo: "",
  bankAccountName: "",
  staleDays: 30,
  sellerDataMonths: 24,
};

/** Trường số: [nhỏ nhất, lớn nhất, thông báo lỗi]. */
const NUMBER_FIELDS: Partial<Record<keyof ShopInfo, [number, number, string]>> = {
  warrantyUsedDays: [0, 3650, "Số ngày bảo hành không hợp lệ"],
  warrantyNewMonths: [0, 60, "Số tháng bảo hành máy mới không hợp lệ (0–60)"],
  holdMinutes: [15, 1440, "Thời gian giữ máy phải từ 15 đến 1440 phút"],
  staleDays: [1, 365, "Số ngày tồn kho phải từ 1 đến 365"],
  sellerDataMonths: [6, 120, "Thời hạn lưu thông tin người bán phải từ 6 đến 120 tháng"],
};

const KEY = "shop.info";

/** Độ dài tối đa từng trường (hiển thị trên website; chặn dán nhầm văn bản rất dài). */
const MAX_LENGTH: Partial<Record<keyof ShopInfo, number>> = {
  name: 100,
  address: 300,
  hours: 100,
  warrantyText: 2000,
  returnText: 2000,
};

export class ShopSettingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ShopSettingError";
  }
}

const storedSchema = z
  .object({
    name: z.string(),
    phone: z.string(),
    zalo: z.string(),
    address: z.string(),
    hours: z.string(),
    warrantyUsedDays: z.number().int().nonnegative(),
    warrantyText: z.string(),
    returnText: z.string(),
    warrantyNewMonths: z.number().int().nonnegative(),
    holdMinutes: z.number().int().positive(),
    bankBin: z.string(),
    bankAccountNo: z.string(),
    bankAccountName: z.string(),
    staleDays: z.number().int().positive(),
    sellerDataMonths: z.number().int().positive(),
  })
  .partial();

export async function getShopInfo(db: Db): Promise<ShopInfo> {
  const row = await db.shopSetting.findUnique({ where: { key: KEY } });
  if (!row || typeof row.value !== "object" || row.value === null) return DEFAULT_SHOP_INFO;
  // Bỏ qua từng trường hỏng thay vì làm hỏng cả trang.
  const merged: ShopInfo = { ...DEFAULT_SHOP_INFO };
  for (const [k, v] of Object.entries(row.value as Record<string, unknown>)) {
    const field = storedSchema.shape[k as keyof ShopInfo];
    if (field && field.safeParse(v).success) (merged as Record<string, unknown>)[k] = v;
  }
  return merged;
}

export async function saveShopInfo(db: Db, actor: SessionUser, patch: Partial<ShopInfo>): Promise<ShopInfo> {
  assertCan(actor.role, "user.manage"); // trang Cài đặt dùng chung quyền quản trị với Nhân viên
  const current = await getShopInfo(db);
  const next: ShopInfo = { ...current };

  for (const [k, raw] of Object.entries(patch) as [keyof ShopInfo, unknown][]) {
    if (raw === undefined) continue;
    const range = NUMBER_FIELDS[k];
    if (range) {
      const [min, max, message] = range;
      if (typeof raw !== "number" || !Number.isInteger(raw) || raw < min || raw > max) throw new ShopSettingError(message);
      (next as Record<string, unknown>)[k] = raw;
      continue;
    }
    const value = String(raw).trim();
    if (k === "bankBin" || k === "bankAccountNo") {
      // BIN ngân hàng 6 số (theo NAPAS); số tài khoản tối đa 19 số. Để trống = tắt VietQR.
      const ok = value === "" || (k === "bankBin" ? /^\d{6}$/.test(value) : /^\d{4,19}$/.test(value));
      if (!ok) throw new ShopSettingError(k === "bankBin" ? "Mã BIN ngân hàng gồm 6 chữ số" : "Số tài khoản không hợp lệ");
      next[k] = value;
    } else if (k === "bankAccountName") {
      if (value.length > 50) throw new ShopSettingError("Tên chủ tài khoản tối đa 50 ký tự");
      next[k] = value.toUpperCase();
    } else if (k === "phone" || k === "zalo") {
      const phone = normalizePhone(value);
      if (!phone) throw new ShopSettingError("Số điện thoại không hợp lệ");
      next[k] = phone;
    } else {
      if (k === "name" && !value) throw new ShopSettingError("Vui lòng nhập tên cửa hàng");
      const max = MAX_LENGTH[k];
      if (max && value.length > max) throw new ShopSettingError(`Nội dung quá dài (tối đa ${max} ký tự)`);
      (next as Record<string, unknown>)[k] = value;
    }
  }

  await db.shopSetting.upsert({ where: { key: KEY }, update: { value: next }, create: { key: KEY, value: next } });
  return next;
}
