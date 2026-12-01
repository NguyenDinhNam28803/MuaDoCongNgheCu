import type { Db } from "../db";
import { assertCan } from "../auth/permissions";
import type { SessionUser } from "../auth/session";
import { CatalogRuleError } from "./errors";

/** Cộng/trừ tồn phụ kiện bằng một câu UPDATE có điều kiện — không bao giờ âm, an toàn khi bán đồng thời. */
/** Một lần nhập/xuất tối đa — chặn gõ nhầm và giữ stockQty (INT 32-bit) không tràn. */
export const MAX_STOCK_ADJUST = 100_000;

export async function adjustAccessoryStock(
  db: Db,
  actor: SessionUser,
  variantId: string,
  delta: number,
): Promise<{ stockQty: number }> {
  assertCan(actor.role, "catalog.manage");
  if (!Number.isInteger(delta) || delta === 0) throw new CatalogRuleError("Số lượng điều chỉnh không hợp lệ");
  if (Math.abs(delta) > MAX_STOCK_ADJUST) {
    throw new CatalogRuleError(`Mỗi lần điều chỉnh tối đa ${MAX_STOCK_ADJUST.toLocaleString("vi-VN")}`);
  }

  const { count } = await db.productVariant.updateMany({
    where: { id: variantId, isSerialized: false, ...(delta < 0 && { stockQty: { gte: -delta } }) },
    data: { stockQty: { increment: delta } },
  });

  const v = await db.productVariant.findUniqueOrThrow({
    where: { id: variantId },
    select: { stockQty: true, isSerialized: true },
  });
  if (count === 0) {
    if (v.isSerialized) throw new CatalogRuleError("Máy có serial quản lý theo từng máy, không chỉnh số lượng");
    throw new CatalogRuleError("Không đủ hàng trong kho");
  }
  return { stockQty: v.stockQty };
}
