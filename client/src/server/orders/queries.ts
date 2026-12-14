// Truy vấn đơn hàng. Như kho: trường nhạy cảm (giá vốn, lãi) chỉ được select khi người xem có quyền,
// nên DTO của nhân viên không có khóa đó. Trang công khai của khách (`getPublicOrder`) có DTO riêng, tối thiểu.
import type { Condition, Grade, OrderChannel, OrderStatus, PaymentMethod, PaymentStatus } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "../db";
import { assertCan, can } from "../auth/permissions";
import type { SessionUser } from "../auth/session";
import { normalizePhone } from "../auth/phone";
import { variantLabel } from "../catalog/products";
import { availableForSaleWhere } from "../devices/service";
import { publicUrl } from "../storage/s3";
import { thumbKeyOf } from "../storage/keys";
import { costsForSale, grossProfit } from "../reports/profit";
import { parseIdentifier } from "@/lib/device-id";

export const ORDER_PAGE_SIZE = 50;
export const ORDER_STATUSES = ["PENDING", "CONFIRMED", "COMPLETED", "CANCELLED"] as const;
export const ORDER_CHANNELS = ["ONLINE", "COUNTER"] as const;

export type OrderListItem = {
  id: string;
  code: string;
  channel: OrderChannel;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  customerName: string;
  customerPhone: string;
  totalAmount: bigint;
  itemCount: number;
  holdUntil: Date | null;
  createdAt: Date;
};

export type OrderLine = {
  id: string;
  kind: "device" | "accessory";
  deviceId: string | null;
  name: string;
  variantLabel: string;
  imei: string | null;
  serial: string | null;
  condition: Condition | null;
  grade: Grade | null;
  quantity: number;
  unitPrice: bigint;
  released: boolean;
  returnedAt: Date | null;
  /** Chỉ khi người xem có quyền xem giá vốn: máy theo đúng vòng đã bán; phụ kiện theo lô FIFO. */
  cost?: bigint;
  profit?: bigint;
  /** Phụ kiện lấy (một phần) từ lô chưa có giá vốn — chưa tính được lãi. Chỉ cho người xem được giá vốn. */
  costPending?: true;
};

export type OrderDetail = OrderListItem & {
  address: string | null;
  note: string | null;
  paymentMethod: PaymentMethod;
  paidAt: Date | null;
  completedAt: Date | null;
  cancelReason: string | null;
  accessToken: string;
  createdByName: string | null;
  lines: OrderLine[];
  warranties: { deviceId: string; startsAt: Date; endsAt: Date }[];
  events: { fromStatus: OrderStatus | null; toStatus: OrderStatus; actorName: string | null; reason: string | null; createdAt: Date }[];
  /** Chỉ Chủ: tổng lãi gộp các dòng còn hiệu lực. */
  profit?: bigint;
};

function searchWhere(q: string | undefined): Prisma.OrderWhereInput {
  const query = q?.trim().slice(0, 50);
  if (!query) return {};
  const or: Prisma.OrderWhereInput[] = [{ code: { contains: query.toUpperCase() } }];
  const phone = normalizePhone(query);
  if (phone) or.push({ customerPhone: phone });
  else if (/^\d{3,}$/.test(query)) or.push({ customerPhone: { contains: query } });
  if (/\p{L}/u.test(query)) or.push({ customerName: { contains: query, mode: "insensitive" } });
  return { OR: or };
}

export type OrderCounts = {
  byStatus: Record<OrderStatus, number>;
  all: number;
  /** Đơn chờ xác nhận CÒN hạn giữ máy: việc cần gọi khách (cùng điều kiện với giới hạn 2 đơn/SĐT khi đặt). */
  pendingActive: number;
  /**
   * Đơn chờ đã QUÁ hạn giữ: máy đã coi như mở bán lại (hết hạn giữ xử lý "lười"), cron dọn dẹp sẽ hủy đơn.
   * Không nhắc gọi khách; nếu số này lớn kéo dài nghĩa là cron chưa chạy.
   */
  pendingExpired: number;
};

/** Số đơn theo trạng thái cho chip lọc, badge menu và trang Tổng quan. */
export async function countOrdersByStatus(db: Db, viewer: SessionUser, now: Date = new Date()): Promise<OrderCounts> {
  assertCan(viewer.role, "order.sell");
  const [groups, pendingActive] = await Promise.all([
    db.order.groupBy({ by: ["status"], _count: { _all: true } }),
    db.order.count({ where: { status: "PENDING", holdUntil: { gt: now } } }),
  ]);
  const byStatus = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0])) as Record<OrderStatus, number>;
  for (const g of groups) byStatus[g.status] = g._count._all;
  return {
    byStatus,
    all: groups.reduce((n, g) => n + g._count._all, 0),
    pendingActive,
    pendingExpired: byStatus.PENDING - pendingActive,
  };
}

export async function listOrders(
  db: Db,
  viewer: SessionUser,
  filter: { status?: OrderStatus; channel?: OrderChannel; q?: string; page?: number },
): Promise<{ items: OrderListItem[]; total: number }> {
  assertCan(viewer.role, "order.sell");
  const where: Prisma.OrderWhereInput = {
    ...(filter.status && { status: filter.status }),
    ...(filter.channel && { channel: filter.channel }),
    ...searchWhere(filter.q),
  };
  const page = Math.max(1, filter.page ?? 1);
  const [rows, total] = await Promise.all([
    db.order.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * ORDER_PAGE_SIZE,
      take: ORDER_PAGE_SIZE,
      include: { _count: { select: { items: true } } },
    }),
    db.order.count({ where }),
  ]);
  return {
    total,
    items: rows.map((o) => ({
      id: o.id,
      code: o.code,
      channel: o.channel,
      status: o.status,
      paymentStatus: o.paymentStatus,
      customerName: o.customerName,
      customerPhone: o.customerPhone,
      totalAmount: o.totalAmount,
      itemCount: o._count.items,
      holdUntil: o.holdUntil,
      createdAt: o.createdAt,
    })),
  };
}

const variantSelect = { storage: true, ram: true, color: true, product: { select: { name: true } } } as const;
const lotUseSelect = { select: { quantity: true, lot: { select: { unitCost: true } } } } as const;
const cycleSelect = { select: { costPrice: true, costs: { select: { type: true, amount: true, createdAt: true } } } } as const;

export async function getOrder(db: Db, viewer: SessionUser, id: string): Promise<OrderDetail | null> {
  assertCan(viewer.role, "order.sell");
  const showCost = can(viewer.role, "device.viewCost");
  const o = await db.order.findUnique({
    where: { id },
    include: {
      createdBy: { select: { name: true } },
      items: {
        orderBy: { id: "asc" },
        include: {
          device: { select: { imei: true, serial: true, condition: true, grade: true, variant: { select: variantSelect } } },
          variant: { select: variantSelect },
          // Nhân viên: không select giá vốn (kiểu vẫn là kiểu đầy đủ, giá trị là undefined).
          cycle: (showCost ? cycleSelect : false) as typeof cycleSelect,
          // Phụ kiện: lượt lấy lô (giá vốn FIFO) — cũng chỉ khi được xem giá vốn.
          lotUses: (showCost ? lotUseSelect : false) as typeof lotUseSelect,
        },
      },
      warranties: { select: { deviceId: true, startsAt: true, endsAt: true } },
      events: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { actor: { select: { name: true } } } },
    },
  });
  if (!o) return null;

  let profit = 0n;
  const lines: OrderLine[] = o.items.map((it) => {
    const v = it.device?.variant ?? it.variant;
    const line: OrderLine = {
      id: it.id,
      kind: it.deviceId ? "device" : "accessory",
      deviceId: it.deviceId,
      name: v?.product.name ?? "—",
      variantLabel: v ? variantLabel(v) : "",
      imei: it.device?.imei ?? null,
      serial: it.device?.serial ?? null,
      condition: it.device?.condition ?? null,
      grade: it.device?.grade ?? null,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      released: it.releasedAt !== null,
      returnedAt: it.returnedAt,
    };
    // Lãi chỉ cộng vào đơn khi dòng không bị trả.
    if (showCost && it.cycle) {
      // Dòng đã trả: chỉ chi phí ghi trước lúc trả (tân trang sau khi trả thuộc lần bán sau) — cùng quy ước báo cáo.
      const costs = costsForSale(it.cycle.costs, it.returnedAt);
      const g = grossProfit({ salePrice: it.unitPrice, costPrice: it.cycle.costPrice, costs });
      line.cost = g.totalCost;
      line.profit = g.profit;
      if (!it.returnedAt && o.status === "COMPLETED") profit += g.profit;
    } else if (showCost && !it.deviceId) {
      // Phụ kiện: có lãi khi MỌI cái trong dòng lấy từ lô đã có giá (cùng quy ước với báo cáo tháng).
      const uses = it.lotUses ?? [];
      const pricedQty = uses.reduce((n, u) => n + (u.lot.unitCost === null ? 0 : u.quantity), 0);
      if (pricedQty === it.quantity) {
        const cost = uses.reduce((sum, u) => sum + BigInt(u.quantity) * u.lot.unitCost!, 0n);
        line.cost = cost;
        line.profit = it.unitPrice * BigInt(it.quantity) - cost;
        if (o.status === "COMPLETED") profit += line.profit;
      } else {
        line.costPending = true;
      }
    }
    return line;
  });

  const detail: OrderDetail = {
    id: o.id,
    code: o.code,
    channel: o.channel,
    status: o.status,
    paymentStatus: o.paymentStatus,
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    totalAmount: o.totalAmount,
    itemCount: o.items.length,
    holdUntil: o.holdUntil,
    createdAt: o.createdAt,
    address: o.address,
    note: o.note,
    paymentMethod: o.paymentMethod,
    paidAt: o.paidAt,
    completedAt: o.completedAt,
    cancelReason: o.cancelReason,
    accessToken: o.accessToken,
    createdByName: o.createdBy?.name ?? null,
    lines,
    warranties: o.warranties,
    events: o.events.map((e) => ({
      fromStatus: e.fromStatus,
      toStatus: e.toStatus,
      actorName: e.actor?.name ?? null,
      reason: e.reason,
      createdAt: e.createdAt,
    })),
  };
  if (showCost) detail.profit = profit;
  return detail;
}

/** Trang khách xem đơn qua link bí mật: không có id nội bộ, IMEI, người tạo, nhật ký. */
export type PublicOrder = {
  code: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  customerName: string;
  delivery: "PICKUP" | "DELIVERY";
  totalAmount: bigint;
  holdUntil: Date | null;
  createdAt: Date;
  cancelReason: string | null;
  lines: {
    name: string;
    variantLabel: string;
    grade: Grade | null;
    quantity: number;
    unitPrice: bigint;
    /** Ảnh đầu của biên bản kiểm định lúc đặt (bản 480px nếu có); null với phụ kiện / máy chưa có ảnh. */
    photoUrl: string | null;
  }[];
};

export async function getPublicOrder(db: Db, accessToken: string): Promise<PublicOrder | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(accessToken)) return null;
  const o = await db.order.findUnique({
    where: { accessToken },
    include: {
      items: {
        orderBy: { id: "asc" },
        include: {
          device: { select: { grade: true, variant: { select: variantSelect } } },
          variant: { select: variantSelect },
          inspectionReport: { select: { photoKeys: true, hasThumbs: true } },
        },
      },
    },
  });
  if (!o) return null;
  const photoOf = (r: { photoKeys: string[]; hasThumbs: boolean } | null) => {
    const key = r?.photoKeys[0];
    return key ? publicUrl(r.hasThumbs ? thumbKeyOf(key) : key) : null;
  };
  return {
    code: o.code,
    status: o.status,
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    customerName: o.customerName,
    delivery: o.address ? "DELIVERY" : "PICKUP",
    totalAmount: o.totalAmount,
    holdUntil: o.holdUntil,
    createdAt: o.createdAt,
    cancelReason: o.cancelReason,
    lines: o.items.map((it) => {
      const v = it.device?.variant ?? it.variant;
      return {
        name: v?.product.name ?? "—",
        variantLabel: v ? variantLabel(v) : "",
        grade: it.device?.grade ?? null,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        photoUrl: photoOf(it.inspectionReport),
      };
    }),
  };
}

export type SellableDevice = {
  id: string;
  imei: string | null;
  serial: string | null;
  name: string;
  variantLabel: string;
  condition: Condition;
  grade: Grade | null;
  listPrice: bigint;
};

/** Quét IMEI/serial ở quầy → máy đang bán được (LISTED hoặc giữ đã hết hạn). */
export async function findSellableDevice(
  db: Db,
  viewer: SessionUser,
  identifier: string,
  now: Date = new Date(),
): Promise<{ device: SellableDevice } | { error: string }> {
  assertCan(viewer.role, "order.sell");
  const id = parseIdentifier(identifier);
  if ("error" in id) return { error: id.error };
  const d = await db.device.findFirst({
    where: "imei" in id ? { imei: id.imei } : { serial: id.serial },
    select: {
      id: true,
      imei: true,
      serial: true,
      status: true,
      reservedUntil: true,
      condition: true,
      grade: true,
      listPrice: true,
      variant: { select: variantSelect },
    },
  });
  if (!d) return { error: "Không tìm thấy máy trong kho" };
  const sellable = await db.device.count({ where: { id: d.id, ...availableForSaleWhere(now) } });
  if (!sellable) {
    if (d.status === "RESERVED") return { error: "Máy đang được giữ cho khách đặt online — mở đơn để hoàn tất" };
    if (d.status === "SOLD") return { error: "Máy này đã bán" };
    return { error: "Máy chưa lên kệ (chưa kiểm định xong)" };
  }
  if (d.listPrice === null) return { error: "Máy chưa có giá bán" };
  return {
    device: {
      id: d.id,
      imei: d.imei,
      serial: d.serial,
      name: d.variant.product.name,
      variantLabel: variantLabel(d.variant),
      condition: d.condition,
      grade: d.grade,
      listPrice: d.listPrice,
    },
  };
}

export type WarrantyLookupItem = {
  id: string;
  orderId: string;
  orderCode: string;
  customerName: string;
  deviceId: string;
  productName: string;
  variantLabel: string;
  imei: string | null;
  serial: string | null;
  startsAt: Date;
  endsAt: Date;
  /** Khách đã trả máy: bảo hành kết thúc ngày trả (returnDevice đặt endsAt = lúc trả). */
  returned: boolean;
  active: boolean;
};

/**
 * Tra bảo hành theo SĐT khách (khách gọi hỏi "máy tôi còn bảo hành không?"). Dùng index `Warranty.customerPhone`.
 * Trả `null` khi chuỗi không phải SĐT hợp lệ — để trang tìm nhanh biết không cần hiện khối bảo hành.
 * Còn hạn xếp trước, rồi theo ngày hết hạn mới nhất.
 */
export async function listWarrantiesByPhone(db: Db, viewer: SessionUser, rawPhone: string, now: Date): Promise<WarrantyLookupItem[] | null> {
  assertCan(viewer.role, "order.sell");
  const phone = normalizePhone(rawPhone);
  if (!phone) return null;
  const rows = await db.warranty.findMany({
    where: { customerPhone: phone },
    orderBy: [{ endsAt: "desc" }, { id: "desc" }],
    take: 50,
    select: {
      id: true,
      deviceId: true,
      startsAt: true,
      endsAt: true,
      order: {
        select: { id: true, code: true, customerName: true, items: { where: { returnedAt: { not: null } }, select: { deviceId: true } } },
      },
      device: { select: { imei: true, serial: true, variant: { select: variantSelect } } },
    },
  });
  const items = rows.map((w) => {
    const returned = w.order.items.some((i) => i.deviceId === w.deviceId);
    return {
      id: w.id,
      orderId: w.order.id,
      orderCode: w.order.code,
      customerName: w.order.customerName,
      deviceId: w.deviceId,
      productName: w.device.variant.product.name,
      variantLabel: variantLabel(w.device.variant),
      imei: w.device.imei,
      serial: w.device.serial,
      startsAt: w.startsAt,
      endsAt: w.endsAt,
      returned,
      active: !returned && w.endsAt > now,
    };
  });
  return items.sort((a, b) => Number(b.active) - Number(a.active));
}
