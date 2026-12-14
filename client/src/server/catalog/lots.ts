// Phụ kiện theo lô nhập, giá vốn FIFO.
//
// Bất biến: ProductVariant.stockQty = SUM(AccessoryLot.remainingQty) của biến thể đó. `stockQty` vẫn là số website và
// trang bán đọc; mọi thao tác ở đây đổi CẢ HAI trong cùng một giao dịch.
//
// Thứ tự khóa khi lấy hàng: UPDATE có điều kiện trừ `stockQty` trước — câu đó khóa dòng biến thể, nên hai giao dịch
// cùng lấy một phụ kiện xếp hàng tại đó; phần chia lô phía sau không bao giờ tranh nhau cùng một lô.
//
// Giá vốn không chụp vào lượt lấy hàng: báo cáo JOIN `AccessoryLot.unitCost`. Giá lô chỉ đặt được MỘT lần (trigger
// `AccessoryLot_guard`), nên tồn đầu kỳ nhập giá sau vẫn sửa đúng lãi các đơn đã bán từ lô đó.
import type { Db } from "../db";
import { assertCan } from "../auth/permissions";
import type { SessionUser } from "../auth/session";
import type { Tx } from "../devices/service";
import { MAX_VND } from "@/lib/money";
import { CatalogRuleError } from "./errors";

/** Một lần nhập/xuất tối đa — chặn gõ nhầm và giữ stockQty (INT 32-bit) không tràn. */
export const MAX_STOCK_ADJUST = 100_000;
const MAX_TEXT = 200;

export type LotAllocation = { lotId: string; quantity: number };

function checkQty(quantity: number) {
  if (!Number.isInteger(quantity) || quantity <= 0) throw new CatalogRuleError("Số lượng phải là số nguyên dương");
  if (quantity > MAX_STOCK_ADJUST) throw new CatalogRuleError(`Mỗi lần tối đa ${MAX_STOCK_ADJUST.toLocaleString("vi-VN")}`);
}

function checkCost(unitCost: bigint) {
  if (unitCost < 0n || unitCost > MAX_VND) throw new CatalogRuleError("Giá nhập không hợp lệ");
}

function cleanText(s: string | null | undefined): string | null {
  const t = (s ?? "").trim();
  if (t.length > MAX_TEXT) throw new CatalogRuleError(`Ghi chú tối đa ${MAX_TEXT} ký tự`);
  return t || null;
}

/**
 * Lấy `quantity` cái khỏi các lô cũ nhất trước (FIFO) và ghi lượt lấy. Gọi SAU khi đã trừ `stockQty` có điều kiện
 * trong cùng giao dịch (xem thứ tự khóa ở đầu file). Lô không đủ so với stockQty = bất biến hỏng → lỗi, không bán mò.
 */
export async function takeFromLotsInTx(
  tx: Tx,
  variantId: string,
  quantity: number,
  use: { orderItemId?: string; reason?: string; actorId?: string | null; now: Date },
): Promise<LotAllocation[]> {
  const lots = await tx.accessoryLot.findMany({
    where: { variantId, remainingQty: { gt: 0 } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, remainingQty: true },
  });
  const out: LotAllocation[] = [];
  let left = quantity;
  for (const lot of lots) {
    if (left === 0) break;
    const take = Math.min(left, lot.remainingQty);
    const { count } = await tx.accessoryLot.updateMany({
      where: { id: lot.id, remainingQty: { gte: take } },
      data: { remainingQty: { decrement: take } },
    });
    if (count === 0) throw new Error(`Lô ${lot.id} đổi giữa chừng — bất biến khóa dòng biến thể bị vi phạm`);
    await tx.accessoryLotUse.create({
      data: {
        lotId: lot.id,
        quantity: take,
        orderItemId: use.orderItemId ?? null,
        reason: use.reason ?? null,
        actorId: use.actorId ?? null,
        createdAt: use.now,
      },
    });
    out.push({ lotId: lot.id, quantity: take });
    left -= take;
  }
  if (left > 0) throw new Error(`Tồn theo lô của phụ kiện ${variantId} ít hơn stockQty (thiếu ${left}) — dữ liệu lệch`);
  return out;
}

/** Nhập một lô phụ kiện (có giá nhập mỗi cái) và cộng tồn. */
export async function receiveAccessoryLot(
  db: Db,
  actor: SessionUser,
  input: { variantId: string; quantity: number; unitCost: bigint; note?: string | null },
  deps: { now?: Date } = {},
): Promise<{ lotId: string; stockQty: number }> {
  assertCan(actor.role, "catalog.manage");
  checkQty(input.quantity);
  checkCost(input.unitCost);
  const note = cleanText(input.note);
  const now = deps.now ?? new Date();
  return db.$transaction(async (tx) => {
    const { count } = await tx.productVariant.updateMany({
      where: { id: input.variantId, isSerialized: false },
      data: { stockQty: { increment: input.quantity } },
    });
    if (count === 0) await failNotAccessory(tx, input.variantId);
    const lot = await tx.accessoryLot.create({
      data: {
        variantId: input.variantId,
        receivedQty: input.quantity,
        remainingQty: input.quantity,
        unitCost: input.unitCost,
        note,
        createdById: actor.id,
        createdAt: now,
      },
      select: { id: true },
    });
    const v = await tx.productVariant.findUniqueOrThrow({ where: { id: input.variantId }, select: { stockQty: true } });
    return { lotId: lot.id, stockQty: v.stockQty };
  });
}

/** Xuất bớt (hỏng, mất, kiểm kê lệch): trừ tồn, lấy khỏi lô cũ nhất trước, ghi lý do. */
export async function writeOffAccessory(
  db: Db,
  actor: SessionUser,
  input: { variantId: string; quantity: number; reason: string },
  deps: { now?: Date } = {},
): Promise<{ stockQty: number }> {
  assertCan(actor.role, "catalog.manage");
  checkQty(input.quantity);
  const reason = cleanText(input.reason);
  if (!reason) throw new CatalogRuleError("Ghi lý do xuất bớt (hỏng, mất, kiểm kê…)");
  const now = deps.now ?? new Date();
  return db.$transaction(async (tx) => {
    const { count } = await tx.productVariant.updateMany({
      where: { id: input.variantId, isSerialized: false, stockQty: { gte: input.quantity } },
      data: { stockQty: { decrement: input.quantity } },
    });
    if (count === 0) {
      await failNotAccessory(tx, input.variantId);
      throw new CatalogRuleError("Không đủ hàng trong kho");
    }
    await takeFromLotsInTx(tx, input.variantId, input.quantity, { reason, actorId: actor.id, now });
    const v = await tx.productVariant.findUniqueOrThrow({ where: { id: input.variantId }, select: { stockQty: true } });
    return { stockQty: v.stockQty };
  });
}

/** Nhập giá vốn cho lô tồn đầu kỳ — một lần duy nhất. */
export async function setOpeningLotCost(db: Db, actor: SessionUser, lotId: string, unitCost: bigint): Promise<void> {
  assertCan(actor.role, "catalog.manage");
  checkCost(unitCost);
  const { count } = await db.accessoryLot.updateMany({ where: { id: lotId, isOpening: true, unitCost: null }, data: { unitCost } });
  if (count === 0) throw new CatalogRuleError("Lô này đã có giá vốn (giá lô không sửa được)");
}

export type AccessoryLotView = {
  id: string;
  receivedQty: number;
  remainingQty: number;
  unitCost: bigint | null;
  isOpening: boolean;
  note: string | null;
  createdAt: Date;
};

/** Lô còn hàng + lô đầu kỳ chưa có giá (kể cả đã bán hết — vẫn cần giá để báo cáo đúng), cũ trước. */
export async function listAccessoryLots(db: Db, actor: SessionUser, variantIds: string[]): Promise<Map<string, AccessoryLotView[]>> {
  assertCan(actor.role, "catalog.manage");
  const rows = variantIds.length
    ? await db.accessoryLot.findMany({
        where: { variantId: { in: variantIds }, OR: [{ remainingQty: { gt: 0 } }, { unitCost: null }] },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      })
    : [];
  const out = new Map<string, AccessoryLotView[]>();
  for (const r of rows) {
    const list = out.get(r.variantId) ?? [];
    list.push({
      id: r.id,
      receivedQty: r.receivedQty,
      remainingQty: r.remainingQty,
      unitCost: r.unitCost,
      isOpening: r.isOpening,
      note: r.note,
      createdAt: r.createdAt,
    });
    out.set(r.variantId, list);
  }
  return out;
}

/** Số phụ kiện còn lô đầu kỳ chưa nhập giá (để trang Báo cáo nhắc). */
export async function countUnpricedOpeningLots(db: Db): Promise<number> {
  return db.accessoryLot.count({ where: { unitCost: null } });
}

async function failNotAccessory(tx: Tx, variantId: string): Promise<never | void> {
  const v = await tx.productVariant.findUnique({ where: { id: variantId }, select: { isSerialized: true } });
  if (!v) throw new CatalogRuleError("Không tìm thấy phụ kiện");
  if (v.isSerialized) throw new CatalogRuleError("Máy có serial quản lý theo từng máy, không chỉnh số lượng");
}
