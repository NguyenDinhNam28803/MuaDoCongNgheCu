// Nhận diện lỗi Prisma hay gặp để service đổi thành lỗi nghiệp vụ (thông báo cho người dùng) thay vì lỗi 500.
// Ràng buộc của DB (unique, khóa ngoại) là nguồn sự thật cuối cùng; "kiểm tra trước rồi ghi" vẫn có thể thua
// cuộc đua với request khác, nên luôn phải bắt được lỗi này ở bước ghi.
import { Prisma } from "@/generated/prisma/client";

function prismaCode(e: unknown): string | undefined {
  return e instanceof Prisma.PrismaClientKnownRequestError ? e.code : undefined;
}

/** Vi phạm unique (P2002): trùng IMEI, SKU, slug, SĐT… */
export const isUniqueViolation = (e: unknown) => prismaCode(e) === "P2002";

/** Vi phạm khóa ngoại (P2003): xóa bản ghi đang được tham chiếu. */
export const isForeignKeyViolation = (e: unknown) => prismaCode(e) === "P2003";

/** Không tìm thấy bản ghi cần cập nhật/xóa (P2025), gồm cả findUniqueOrThrow. */
export const isNotFound = (e: unknown) => prismaCode(e) === "P2025";

/**
 * Chạy lại `fn` khi gặp vi phạm unique — dùng cho giá trị tự sinh (slug, SKU) mà hai request có thể cùng
 * chọn một lúc. Hết lượt thử thì ném lại lỗi gốc.
 */
export async function retryOnUniqueViolation<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (!isUniqueViolation(e) || i >= attempts) throw e;
    }
  }
}

/**
 * Trigger nghiệp vụ trong DB báo lỗi bằng RAISE EXCEPTION (mã P0001) kèm một mã đánh dấu viết hoa ở đầu thông
 * điệp, ví dụ "VARIANT_NOT_SERIALIZED: ...". Trả về true nếu lỗi là trigger có mã đó.
 */
export function isDbRule(e: unknown, marker: string): boolean {
  if (!(e instanceof Prisma.PrismaClientKnownRequestError)) return false;
  return e.message.includes(`${marker}:`);
}
