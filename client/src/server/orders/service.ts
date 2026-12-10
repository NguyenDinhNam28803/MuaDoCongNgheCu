// Lõi đơn hàng: bán tại quầy và đặt online dùng CHUNG các bước bán dưới đây, để chống bán trùng chỉ có một đường.
// Mọi thao tác đổi trạng thái máy đi qua devices/service (transitionInTx / reserveDeviceInTx) và đổi trạng thái
// đơn bằng compare-and-set + OrderEvent trong cùng giao dịch. Ràng buộc DB "OrderItem_device_active" là chốt cuối:
// một máy chỉ thuộc một dòng đơn còn hiệu lực.
import { randomBytes } from "node:crypto";
import type { Condition, OrderStatus, PaymentMethod } from "@/generated/prisma/enums";
import type { Db } from "../db";
import { assertCan } from "../auth/permissions";
import { normalizePhone } from "../auth/phone";
import type { SessionUser } from "../auth/session";
import { isUniqueViolation } from "../db-errors";
import { openCycleId } from "../devices/cycles";
import { DeviceConflictError } from "../devices/errors";
import { releaseStaleHoldInTx, reserveDeviceInTx, transitionInTx, type Tx } from "../devices/service";
import { takeFromLotsInTx } from "../catalog/lots";
import { getShopInfo, type ShopInfo } from "../shop/settings";
import { OrderRuleError } from "./errors";

export const MAX_DEVICES_PER_ORDER = 10;
export const MAX_ACCESSORY_LINES = 20;
export const MAX_ACCESSORY_QTY = 100;
/** Chủ shop xác nhận đơn online → giữ máy thêm từng ấy giờ (đủ thời gian giao hàng / khách tới lấy). */
export const CONFIRMED_HOLD_HOURS = 72;
/** Đơn online chờ xác nhận tối đa mỗi SĐT. */
export const MAX_PENDING_PER_PHONE = 2;

const DAY_MS = 86_400_000;
const fail = (m: string): never => {
  throw new OrderRuleError(m);
};

// ───────────── Tiện ích ─────────────

/** Mã đơn "DH" + yyMM (giờ Việt Nam) + số thứ tự từ SEQUENCE — không trùng khi tạo song song. */
export async function nextOrderCode(tx: Tx, now: Date): Promise<string> {
  const [{ n }] = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('order_code_seq') AS n`;
  const vn = new Date(now.getTime() + 7 * 3_600_000);
  const yymm = `${String(vn.getUTCFullYear() % 100).padStart(2, "0")}${String(vn.getUTCMonth() + 1).padStart(2, "0")}`;
  return `DH${yymm}${String(n).padStart(4, "0")}`;
}

/** Link xem đơn cho khách: ngẫu nhiên 192 bit — không đoán được như mã đơn tuần tự. */
const newAccessToken = () => randomBytes(24).toString("base64url");

function addMonths(d: Date, months: number): Date {
  const r = new Date(d);
  r.setUTCMonth(r.getUTCMonth() + months);
  return r;
}

async function logOrder(
  tx: Tx,
  orderId: string,
  fromStatus: OrderStatus | null,
  toStatus: OrderStatus,
  actorId: string | null,
  reason: string,
  now: Date,
) {
  await tx.orderEvent.create({ data: { orderId, fromStatus, toStatus, actorId, reason, createdAt: now } });
}

/** Đổi trạng thái đơn có điều kiện; 0 dòng = người khác vừa đổi → báo tải lại. */
async function moveOrder(
  tx: Tx,
  orderId: string,
  from: OrderStatus[],
  data: { status?: OrderStatus } & Record<string, unknown>,
): Promise<void> {
  const { count } = await tx.order.updateMany({ where: { id: orderId, status: { in: from } }, data });
  if (count === 0) fail("Đơn vừa thay đổi hoặc không ở trạng thái phù hợp, vui lòng tải lại");
}

function customer(input: { customerName: string; customerPhone: string }) {
  const name = input.customerName.trim();
  if (!name) fail("Vui lòng nhập tên khách");
  if (name.length > 100) fail("Tên khách tối đa 100 ký tự");
  const phone = normalizePhone(input.customerPhone);
  if (!phone) fail("Số điện thoại khách không hợp lệ");
  return { customerName: name, customerPhone: phone! };
}

/** Lỗi đua (máy vừa bán/giữ ở kênh khác) → thông báo dễ hiểu thay vì 500. */
async function mapRace<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof DeviceConflictError || isUniqueViolation(e)) {
      throw new OrderRuleError("Máy vừa được bán hoặc giữ ở nơi khác, vui lòng tải lại");
    }
    throw e;
  }
}

// ───────────── Các bước bán dùng chung ─────────────

type SoldSnapshot = { listPrice: bigint; condition: Condition; reportId: string | null; cycleId: string };

/**
 * Chuyển máy sang SOLD trong giao dịch, trả lại giá và báo cáo kiểm định tại thời điểm bán.
 * Máy phải đang bán (hoặc giữ đã hết hạn); `reservedFor` cho phép đơn online đang giữ máy được bán chính máy đó.
 */
export async function sellDeviceInTx(
  tx: Tx,
  input: { deviceId: string; code: string; reservedFor?: string; actorId: string | null; now: Date },
): Promise<SoldSnapshot> {
  const d = await tx.device.findUnique({
    where: { id: input.deviceId },
    select: {
      status: true,
      version: true,
      listPrice: true,
      condition: true,
      reservedUntil: true,
      reservedOrderId: true,
    },
  });
  // Không chặn model đã ẩn: "ẩn" chỉ gỡ khỏi website; máy thật vẫn nằm trong tủ và bán tại quầy được.
  // (Đặt online thì chặn — xem createOnlineOrder — vì khách không còn thấy máy đó trên web.)
  if (!d) fail("Không tìm thấy máy");
  const heldForThis = !!input.reservedFor && d!.status === "RESERVED" && d!.reservedOrderId === input.reservedFor;
  // Hết hạn khi reservedUntil < now — cùng quy tắc với availableForSaleWhere/website (đúng mốc vẫn còn giữ).
  const expiredHold = d!.status === "RESERVED" && (!d!.reservedUntil || d!.reservedUntil < input.now);
  if (!heldForThis && d!.status !== "LISTED" && !expiredHold) {
    fail(d!.status === "RESERVED" ? "Máy đang được giữ cho khách khác" : "Máy không ở trạng thái đang bán");
  }
  if (!d!.listPrice) fail("Máy chưa có giá bán");
  if (!heldForThis && expiredHold && d!.reservedOrderId) await releaseStaleHoldInTx(tx, d!.reservedOrderId, input.now);

  const report = await tx.inspectionReport.findFirst({
    where: { deviceId: input.deviceId },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  const cycleId = await openCycleId(tx, input.deviceId);
  await transitionInTx(tx, {
    deviceId: input.deviceId,
    from: d!.status,
    to: "SOLD",
    expectedVersion: d!.version,
    actorId: input.actorId,
    reason: `Bán (đơn ${input.code})`,
    now: input.now,
  });
  return { listPrice: d!.listPrice!, condition: d!.condition, reportId: report?.id ?? null, cycleId };
}

/** Phiếu bảo hành: máy cũ theo số ngày, máy mới theo số tháng (Cài đặt). 0 = không bảo hành. */
async function createWarrantyInTx(
  tx: Tx,
  input: { deviceId: string; orderId: string; customerPhone: string; condition: Condition; now: Date; shop: ShopInfo },
) {
  const { shop, now } = input;
  const endsAt =
    input.condition === "NEW"
      ? shop.warrantyNewMonths > 0
        ? addMonths(now, shop.warrantyNewMonths)
        : null
      : shop.warrantyUsedDays > 0
        ? new Date(now.getTime() + shop.warrantyUsedDays * DAY_MS)
        : null;
  if (!endsAt) return;
  await tx.warranty.create({
    data: {
      deviceId: input.deviceId,
      orderId: input.orderId,
      customerPhone: input.customerPhone,
      startsAt: now,
      endsAt,
      terms: shop.warrantyText,
    },
  });
}

/** Trừ tồn phụ kiện bằng một UPDATE có điều kiện (không bao giờ âm). Trả về đơn giá bán. */
async function takeAccessoryInTx(tx: Tx, variantId: string, quantity: number): Promise<bigint> {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_ACCESSORY_QTY) fail("Số lượng phụ kiện không hợp lệ");
  const v = await tx.productVariant.findUnique({
    where: { id: variantId },
    select: { isSerialized: true, archived: true, newPrice: true, product: { select: { archived: true, name: true } } },
  });
  if (!v || v.isSerialized || v.archived || v.product.archived) fail("Phụ kiện không hợp lệ");
  if (!v!.newPrice) fail(`${v!.product.name} chưa có giá bán`);
  const { count } = await tx.productVariant.updateMany({
    where: { id: variantId, stockQty: { gte: quantity } },
    data: { stockQty: { decrement: quantity } },
  });
  if (count === 0) fail(`${v!.product.name}: không đủ hàng trong kho`);
  return v!.newPrice!;
}

// ───────────── Bán tại quầy (P7) ─────────────

export type CounterSaleInput = {
  customerName: string;
  customerPhone: string;
  paymentMethod: PaymentMethod;
  deviceIds: string[];
  accessories: { variantId: string; quantity: number }[];
  note?: string | null;
};

/** Một giao dịch: tạo đơn đã hoàn tất + đã thanh toán, bán máy, trừ phụ kiện, tạo phiếu bảo hành. */
export async function counterSale(
  db: Db,
  actor: SessionUser,
  input: CounterSaleInput,
  deps: { now?: Date } = {},
): Promise<{ orderId: string; code: string }> {
  assertCan(actor.role, "order.sell");
  const now = deps.now ?? new Date();
  const who = customer(input);
  if (input.paymentMethod !== "CASH" && input.paymentMethod !== "BANK_TRANSFER") fail("Chọn hình thức thanh toán");
  const deviceIds = [...new Set(input.deviceIds)];
  if (deviceIds.length !== input.deviceIds.length) fail("Một máy được thêm hai lần");
  if (deviceIds.length > MAX_DEVICES_PER_ORDER) fail(`Mỗi đơn tối đa ${MAX_DEVICES_PER_ORDER} máy`);
  if (input.accessories.length > MAX_ACCESSORY_LINES) fail("Quá nhiều dòng phụ kiện");
  if (deviceIds.length === 0 && input.accessories.length === 0) fail("Đơn chưa có hàng");
  const note = input.note?.trim() || null;
  if (note && note.length > 500) fail("Ghi chú tối đa 500 ký tự");
  const shop = await getShopInfo(db);

  return mapRace(() =>
    db.$transaction(async (tx) => {
      const code = await nextOrderCode(tx, now);
      const order = await tx.order.create({
        data: {
          createdAt: now,
          code,
          accessToken: newAccessToken(),
          channel: "COUNTER",
          status: "COMPLETED",
          paymentStatus: "PAID",
          paidAt: now,
          completedAt: now,
          ...who,
          paymentMethod: input.paymentMethod,
          totalAmount: 0n,
          note,
          createdById: actor.id,
        },
        select: { id: true },
      });

      let total = 0n;
      for (const deviceId of deviceIds) {
        const snap = await sellDeviceInTx(tx, { deviceId, code, actorId: actor.id, now });
        await tx.orderItem.create({
          data: { orderId: order.id, deviceId, unitPrice: snap.listPrice, inspectionReportId: snap.reportId, cycleId: snap.cycleId },
        });
        await createWarrantyInTx(tx, { deviceId, orderId: order.id, customerPhone: who.customerPhone, condition: snap.condition, now, shop });
        total += snap.listPrice;
      }
      for (const a of input.accessories) {
        const price = await takeAccessoryInTx(tx, a.variantId, a.quantity);
        const item = await tx.orderItem.create({
          data: { orderId: order.id, variantId: a.variantId, quantity: a.quantity, unitPrice: price },
          select: { id: true },
        });
        // Giá vốn FIFO: lấy từ lô cũ nhất (dòng biến thể đã bị khóa bởi UPDATE trừ tồn ở trên).
        await takeFromLotsInTx(tx, a.variantId, a.quantity, { orderItemId: item.id, actorId: actor.id, now });
        total += price * BigInt(a.quantity);
      }
      await tx.order.update({ where: { id: order.id }, data: { totalAmount: total } });
      await logOrder(tx, order.id, null, "COMPLETED", actor.id, "Bán tại quầy", now);
      return { orderId: order.id, code };
    }),
  );
}

// ───────────── Đặt hàng online (P6) ─────────────

export type OnlineOrderInput = {
  deviceId: string;
  customerName: string;
  customerPhone: string;
  delivery: "PICKUP" | "DELIVERY";
  address?: string | null;
  paymentMethod: PaymentMethod;
  note?: string | null;
};

/** Khách đặt giữ một máy: đơn PENDING + giữ máy trong cùng giao dịch. Không cần đăng nhập. */
export async function createOnlineOrder(
  db: Db,
  input: OnlineOrderInput,
  deps: { now?: Date } = {},
): Promise<{ code: string; accessToken: string }> {
  const now = deps.now ?? new Date();
  const who = customer(input);
  if (input.paymentMethod !== "COD" && input.paymentMethod !== "BANK_TRANSFER") fail("Chọn hình thức thanh toán");
  const address = input.address?.trim() || null;
  if (input.delivery === "DELIVERY" && !address) fail("Vui lòng nhập địa chỉ nhận hàng");
  if (address && address.length > 300) fail("Địa chỉ tối đa 300 ký tự");
  const note = input.note?.trim() || null;
  if (note && note.length > 500) fail("Ghi chú tối đa 500 ký tự");
  const shop = await getShopInfo(db);
  const holdUntil = new Date(now.getTime() + shop.holdMinutes * 60_000);
  // Chống một người giữ hết máy: đơn chờ còn hạn của cùng SĐT. Kiểm tra mềm (ngoài khóa) là đủ — mục tiêu là
  // chặn lạm dụng, không phải bất biến tiền/hàng.
  const pending = await db.order.count({
    where: { customerPhone: who.customerPhone, status: "PENDING", holdUntil: { gt: now } },
  });
  if (pending >= MAX_PENDING_PER_PHONE) {
    fail("Số điện thoại này đang có đơn chờ xác nhận. Vui lòng gọi cửa hàng hoặc chờ đơn cũ được xử lý.");
  }

  return mapRace(() =>
    db.$transaction(async (tx) => {
      const device = await tx.device.findUnique({
        where: { id: input.deviceId },
        select: {
          listPrice: true,
          status: true,
          reservedUntil: true,
          reservedOrderId: true,
          variant: { select: { archived: true, product: { select: { archived: true } } } },
        },
      });
      if (!device || !device.listPrice || device.variant.archived || device.variant.product.archived) {
        fail("Máy không còn bán");
      }
      if (device!.status === "RESERVED" && device!.reservedOrderId && device!.reservedUntil && device!.reservedUntil < now) {
        await releaseStaleHoldInTx(tx, device!.reservedOrderId, now);
      }
      const code = await nextOrderCode(tx, now);
      const accessToken = newAccessToken();
      const order = await tx.order.create({
        data: {
          createdAt: now,
          code,
          accessToken,
          channel: "ONLINE",
          status: "PENDING",
          ...who,
          address: input.delivery === "DELIVERY" ? address : null,
          paymentMethod: input.paymentMethod,
          totalAmount: device!.listPrice!,
          holdUntil,
          note: [input.delivery === "PICKUP" ? "Lấy tại cửa hàng" : "Giao tận nơi", note].filter(Boolean).join(" · "),
        },
        select: { id: true },
      });
      // Giữ máy: compare-and-set; máy vừa bị bán/giữ ở kênh khác → DeviceConflictError → thông báo cho khách.
      await reserveDeviceInTx(tx, {
        deviceId: input.deviceId,
        holdMinutes: shop.holdMinutes,
        orderId: order.id,
        now,
        reason: `Khách đặt online (đơn ${code})`,
      });
      const report = await tx.inspectionReport.findFirst({
        where: { deviceId: input.deviceId },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      });
      await tx.orderItem.create({
        data: {
          orderId: order.id,
          deviceId: input.deviceId,
          unitPrice: device!.listPrice!,
          inspectionReportId: report?.id ?? null,
          cycleId: await openCycleId(tx, input.deviceId),
        },
      });
      await logOrder(tx, order.id, null, "PENDING", null, "Khách đặt online", now);
      return { code, accessToken };
    }),
  );
}

/** Chủ shop/nhân viên xác nhận đơn: giữ máy thêm CONFIRMED_HOLD_HOURS để kịp giao/khách tới lấy. */
export async function confirmOrder(db: Db, actor: SessionUser, orderId: string, deps: { now?: Date } = {}) {
  assertCan(actor.role, "order.sell");
  const now = deps.now ?? new Date();
  const holdUntil = new Date(now.getTime() + CONFIRMED_HOLD_HOURS * 3_600_000);
  await db.$transaction(async (tx) => {
    await moveOrder(tx, orderId, ["PENDING"], { status: "CONFIRMED", holdUntil });
    const items = await tx.orderItem.findMany({ where: { orderId, deviceId: { not: null }, releasedAt: null }, select: { deviceId: true } });
    for (const { deviceId } of items) {
      // Chỉ gia hạn khi máy vẫn đang giữ cho chính đơn này (giữ đã hết hạn và bị người khác lấy → không gia hạn được).
      const { count } = await tx.device.updateMany({
        where: { id: deviceId!, status: "RESERVED", reservedOrderId: orderId },
        data: { reservedUntil: holdUntil, version: { increment: 1 } },
      });
      if (count === 0) fail("Máy không còn được giữ cho đơn này (đã hết hạn và được bán/giữ cho khách khác)");
      await tx.deviceEvent.create({
        data: { deviceId: deviceId!, fromStatus: "RESERVED", toStatus: "RESERVED", actorId: actor.id, reason: "Xác nhận đơn, gia hạn giữ máy", createdAt: now },
      });
    }
    await logOrder(tx, orderId, "PENDING", "CONFIRMED", actor.id, "Xác nhận đơn", now);
  });
}

/** Đánh dấu đã nhận tiền (chuyển khoản / COD trước khi hoàn tất). */
export async function markPaid(db: Db, actor: SessionUser, orderId: string, deps: { now?: Date } = {}) {
  assertCan(actor.role, "order.sell");
  const now = deps.now ?? new Date();
  await db.$transaction(async (tx) => {
    const { count } = await tx.order.updateMany({
      where: { id: orderId, paymentStatus: "UNPAID", status: { in: ["PENDING", "CONFIRMED", "COMPLETED"] } },
      data: { paymentStatus: "PAID", paidAt: now },
    });
    if (count === 0) fail("Đơn đã được ghi nhận thanh toán hoặc không còn hiệu lực");
    const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true } });
    await logOrder(tx, orderId, o.status, o.status, actor.id, "Đã nhận tiền", now);
  });
}

/** Giao xong / khách nhận máy: bán máy đang giữ cho đơn, tạo phiếu bảo hành, đơn hoàn tất và đã thanh toán. */
export async function completeOrder(db: Db, actor: SessionUser, orderId: string, deps: { now?: Date } = {}) {
  assertCan(actor.role, "order.sell");
  const now = deps.now ?? new Date();
  const shop = await getShopInfo(db);
  await mapRace(() =>
    db.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: orderId }, select: { code: true, status: true, customerPhone: true, paidAt: true } });
      if (!order) fail("Không tìm thấy đơn");
      await moveOrder(tx, orderId, ["PENDING", "CONFIRMED"], {
        status: "COMPLETED",
        completedAt: now,
        paymentStatus: "PAID",
        paidAt: order!.paidAt ?? now,
      });
      const items = await tx.orderItem.findMany({ where: { orderId, deviceId: { not: null }, releasedAt: null } });
      for (const item of items) {
        const snap = await sellDeviceInTx(tx, { deviceId: item.deviceId!, code: order!.code, reservedFor: orderId, actorId: actor.id, now });
        // Giá giữ như lúc khách đặt; báo cáo kiểm định và vòng đời lấy theo lúc bán.
        await tx.orderItem.update({ where: { id: item.id }, data: { inspectionReportId: snap.reportId, cycleId: snap.cycleId } });
        await createWarrantyInTx(tx, { deviceId: item.deviceId!, orderId, customerPhone: order!.customerPhone, condition: snap.condition, now, shop });
      }
      await logOrder(tx, orderId, order!.status, "COMPLETED", actor.id, "Hoàn tất đơn", now);
    }),
  );
}

/** Hủy đơn chưa hoàn tất: thả máy đang giữ cho đơn về Đang bán, nhả dòng đơn. actor null = hệ thống (hết hạn). */
export async function cancelOrder(
  db: Db,
  actor: SessionUser | null,
  orderId: string,
  reason: string,
  deps: { now?: Date } = {},
) {
  if (actor) assertCan(actor.role, "order.sell");
  const now = deps.now ?? new Date();
  const why = reason.trim();
  if (!why) fail("Ghi lý do hủy");
  if (why.length > 300) fail("Lý do tối đa 300 ký tự");
  await db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId }, select: { status: true, paymentStatus: true } });
    if (!order) fail("Không tìm thấy đơn");
    // Đơn đã thu tiền (chuyển khoản trước) mà hủy → tiền phải trả lại khách; ghi REFUNDED + sự kiện để không "mất dấu".
    const refund = order!.paymentStatus === "PAID";
    await moveOrder(tx, orderId, ["PENDING", "CONFIRMED"], {
      status: "CANCELLED",
      cancelReason: why,
      ...(refund ? { paymentStatus: "REFUNDED" as const } : {}),
    });
    const held = await tx.device.findMany({ where: { reservedOrderId: orderId, status: "RESERVED" }, select: { id: true } });
    for (const d of held) {
      await transitionInTx(tx, { deviceId: d.id, from: "RESERVED", to: "LISTED", actorId: actor?.id ?? null, reason: `Hủy đơn: ${why}`, now });
    }
    await tx.orderItem.updateMany({ where: { orderId, releasedAt: null }, data: { releasedAt: now } });
    await logOrder(tx, orderId, order!.status, "CANCELLED", actor?.id ?? null, refund ? `${why} (đã hoàn tiền cho khách)` : why, now);
  });
}

/** Khách trả máy (đổi trả/bảo hành): SOLD → RETURNED (phải kiểm định lại mới lên kệ). Báo cáo ghi bút toán âm ở tháng trả (returnedAt). */
export async function returnDevice(
  db: Db,
  actor: SessionUser,
  orderId: string,
  deviceId: string,
  reason: string,
  deps: { now?: Date } = {},
) {
  assertCan(actor.role, "order.sell");
  const now = deps.now ?? new Date();
  const why = reason.trim();
  if (!why) fail("Ghi lý do trả máy");
  if (why.length > 300) fail("Lý do tối đa 300 ký tự");
  await mapRace(() =>
    db.$transaction(async (tx) => {
      const item = await tx.orderItem.findFirst({
        where: { orderId, deviceId, releasedAt: null, order: { status: "COMPLETED" } },
        select: { id: true },
      });
      if (!item) fail("Máy không thuộc đơn đã hoàn tất này hoặc đã được trả");
      await transitionInTx(tx, { deviceId, from: "SOLD", to: "RETURNED", actorId: actor.id, reason: `Khách trả máy: ${why}`, now });
      await tx.orderItem.update({ where: { id: item!.id }, data: { releasedAt: now, returnedAt: now } });
      // Máy đã trả về shop: bảo hành của đơn này chấm dứt (lần bán sau tạo bảo hành mới).
      await tx.warranty.updateMany({ where: { orderId, deviceId, endsAt: { gt: now } }, data: { endsAt: now } });
      await logOrder(tx, orderId, "COMPLETED", "COMPLETED", actor.id, `Khách trả máy: ${why}`, now);
    }),
  );
}

/** Cron: hủy đơn PENDING đã quá thời gian giữ máy. Trả về số đơn đã hủy. */
export async function expireOrders(db: Db, now: Date = new Date()): Promise<number> {
  const expired = await db.order.findMany({ where: { status: "PENDING", holdUntil: { lt: now } }, select: { id: true } });
  let n = 0;
  for (const o of expired) {
    try {
      await cancelOrder(db, null, o.id, "Hết thời gian giữ máy", { now });
      n++;
    } catch (e) {
      if (!(e instanceof OrderRuleError)) throw e; // đơn vừa được xác nhận/hoàn tất trong lúc dọn
    }
  }
  return n;
}
