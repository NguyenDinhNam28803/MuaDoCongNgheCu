// Module lõi "Thiết bị + kho": Đơn hàng, Thu cũ, Bảo hành đổi trạng thái máy QUA ĐÂY,
// không ghi thẳng vào bảng Device.
import type { DeviceStatus } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "../db";
import { DeviceConflictError } from "./errors";
import { assertInspectionGate, assertTransition, requiresInspectionGate } from "./state-machine";

/**
 * Điều kiện "máy còn bán được": LISTED, hoặc RESERVED đã quá hạn giữ
 * (hết hạn giữ xử lý "lười" ngay khi truy vấn; cron chỉ dọn dẹp).
 */
export function availableForSaleWhere(now: Date): Prisma.DeviceWhereInput {
  return {
    OR: [{ status: "LISTED" }, { status: "RESERVED", reservedUntil: { lt: now } }],
  };
}

function statusWhere(from: DeviceStatus, now: Date): Prisma.DeviceWhereInput {
  return from === "LISTED" ? availableForSaleWhere(now) : { status: from };
}

export interface TransitionInput {
  deviceId: string;
  from: DeviceStatus;
  to: DeviceStatus;
  /** Truyền version đã đọc để phát hiện thay đổi đồng thời (khóa lạc quan). */
  expectedVersion?: number;
  actorId?: string | null;
  reason?: string;
  now?: Date;
}

export type Tx = Prisma.TransactionClient;

/**
 * Chuyển trạng thái + ghi DeviceEvent bên trong một giao dịch có sẵn (vd. phiếu nhập máy).
 * `data` được gộp vào cùng câu cập nhật có điều kiện (đổi giá vốn, phiếu nhập… cùng lúc).
 */
export async function transitionInTx(
  tx: Tx,
  input: TransitionInput & { data?: Prisma.DeviceUncheckedUpdateManyInput },
): Promise<void> {
  const { deviceId, from, to, expectedVersion, actorId = null, reason } = input;
  const now = input.now ?? new Date();
  assertTransition(from, to);

  if (requiresInspectionGate(from, to)) {
    const latest = await tx.inspectionReport.findFirst({
      where: { deviceId },
      orderBy: { createdAt: "desc" },
      select: { passed: true, accountLocked: true, dataWiped: true },
    });
    assertInspectionGate(latest);
  }

  const data: Prisma.DeviceUncheckedUpdateManyInput = {
    ...input.data,
    status: to,
    version: { increment: 1 },
    reservedUntil: null,
    reservedOrderId: null,
  };
  // listedAt = lần lên kệ (sau kiểm định / tân trang). Hủy giữ máy (RESERVED → LISTED) không phải lần lên kệ mới:
  // nếu ghi đè, máy nằm kệ lâu sẽ thành "hàng mới" trên website.
  if (to === "LISTED" && from !== "RESERVED") data.listedAt = now;
  if (to === "SOLD") data.soldAt = now;

  const { count } = await tx.device.updateMany({
    where: {
      id: deviceId,
      ...statusWhere(from, now),
      ...(expectedVersion !== undefined && { version: expectedVersion }),
    },
    data,
  });
  if (count === 0) throw new DeviceConflictError(deviceId);

  await tx.deviceEvent.create({
    data: { deviceId, fromStatus: from, toStatus: to, actorId, reason, createdAt: now },
  });
}

/** Chuyển trạng thái + ghi DeviceEvent trong cùng một giao dịch. */
export async function transition(db: Db, input: TransitionInput): Promise<void> {
  await db.$transaction((tx) => transitionInTx(tx, input));
}

export interface ReserveInput {
  deviceId: string;
  holdMinutes: number;
  /** Đơn online đang giữ máy (để hủy đơn thả đúng máy) */
  orderId?: string | null;
  actorId?: string | null;
  reason?: string;
  now?: Date;
}

/**
 * Giữ máy cho khách đặt online. Compare-and-set ở tầng DB:
 * chỉ một trong các yêu cầu đồng thời thành công; số dòng cập nhật = 0 → DeviceConflictError.
 */
export async function reserveDevice(db: Db, input: ReserveInput): Promise<{ reservedUntil: Date }> {
  return db.$transaction((tx) => reserveDeviceInTx(tx, input));
}

/** Như reserveDevice, nhưng chạy trong giao dịch có sẵn (vd. tạo đơn online + giữ máy là một thao tác). */
export async function reserveDeviceInTx(tx: Tx, input: ReserveInput): Promise<{ reservedUntil: Date }> {
  const now = input.now ?? new Date();
  const reservedUntil = new Date(now.getTime() + input.holdMinutes * 60_000);

  // Ghi đúng trạng thái trước đó: LISTED, hoặc RESERVED đã quá hạn (giữ lại sau khi hết hạn giữ).
  const current = await tx.device.findUnique({ where: { id: input.deviceId }, select: { status: true } });
  if (!current) throw new DeviceConflictError(input.deviceId);
  const { count } = await tx.device.updateMany({
    where: { id: input.deviceId, status: current.status, ...availableForSaleWhere(now) },
    data: { status: "RESERVED", reservedUntil, reservedOrderId: input.orderId ?? null, version: { increment: 1 } },
  });
  if (count === 0) throw new DeviceConflictError(input.deviceId);

  await tx.deviceEvent.create({
    data: {
      deviceId: input.deviceId,
      fromStatus: current.status,
      toStatus: "RESERVED",
      actorId: input.actorId ?? null,
      reason: input.reason ?? `Giữ máy đến ${reservedUntil.toISOString()}`,
      createdAt: now,
    },
  });

  return { reservedUntil };
}

/** Cron dọn dẹp: đưa máy giữ quá hạn về LISTED. Trả về số máy đã dọn. */
/**
 * Hết hạn giữ máy được xử lý "lười": máy RESERVED quá hạn được coi như đang bán. Khi máy đó được bán/giữ cho khách
 * khác (hoặc cron thả máy), đơn cũ vẫn đang ôm dòng đơn của máy → hủy đơn cũ ngay trong giao dịch này,
 * nếu không ràng buộc "một máy chỉ ở một dòng đơn còn hiệu lực" sẽ chặn mọi lần bán sau.
 */
export async function releaseStaleHoldInTx(tx: Tx, staleOrderId: string, now: Date): Promise<void> {
  const stale = await tx.order.findUnique({ where: { id: staleOrderId }, select: { paymentStatus: true } });
  // Khách đã chuyển khoản mà hết hạn giữ: hệ thống không tự hoàn tiền được → giữ PAID và ghi rõ để chủ shop xử lý.
  const paid = stale?.paymentStatus === "PAID";
  const reason = paid ? "Hết thời gian giữ máy — khách ĐÃ chuyển khoản, cần hoàn tiền" : "Hết thời gian giữ máy";
  const { count } = await tx.order.updateMany({
    where: { id: staleOrderId, status: { in: ["PENDING", "CONFIRMED"] } },
    data: { status: "CANCELLED", cancelReason: reason },
  });
  await tx.orderItem.updateMany({ where: { orderId: staleOrderId, releasedAt: null }, data: { releasedAt: now } });
  if (count > 0) {
    await tx.orderEvent.create({ data: { orderId: staleOrderId, toStatus: "CANCELLED", reason: `${reason}, máy đã được thả`, createdAt: now } });
  }
}

export async function releaseExpiredReservations(db: Db, now = new Date()): Promise<number> {
  const expired = await db.device.findMany({
    where: { status: "RESERVED", reservedUntil: { lt: now } },
    select: { id: true, reservedOrderId: true },
  });

  let released = 0;
  for (const { id, reservedOrderId } of expired) {
    await db.$transaction(async (tx) => {
      const { count } = await tx.device.updateMany({
        where: { id, status: "RESERVED", reservedUntil: { lt: now } },
        data: { status: "LISTED", reservedUntil: null, reservedOrderId: null, version: { increment: 1 } },
      });
      if (count === 0) return; // đã được bán / gia hạn trong lúc dọn
      if (reservedOrderId) await releaseStaleHoldInTx(tx, reservedOrderId, now);
      await tx.deviceEvent.create({
        data: { deviceId: id, fromStatus: "RESERVED", toStatus: "LISTED", reason: "Hết hạn giữ máy", createdAt: now },
      });
      released++;
    });
  }
  return released;
}
