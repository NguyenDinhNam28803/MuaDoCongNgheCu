// Báo cáo cho Chủ (quyền report.viewProfit). Tính bằng SQL, nhóm theo tháng GIỜ VIỆT NAM.
//
// Quy ước số liệu (ghi lại vì kế toán sẽ hỏi):
// - Doanh thu ghi nhận theo ngày đơn HOÀN TẤT (completedAt), chỉ đơn COMPLETED.
// - Dòng khách đã trả máy (returnedAt) bị loại khỏi doanh thu/giá vốn — kể cả khi trả ở tháng sau
//   (số tháng cũ thay đổi lùi; đánh đổi để không phải hạch toán bút toán âm khi chưa có mẫu sổ kế toán).
// - Giá vốn máy = giá nhập của ĐÚNG vòng đời đã bán (DeviceCycle) + chi phí phát sinh trong vòng đó (DeviceCost).
// - Phụ kiện chưa có giá vốn theo lô → chỉ báo doanh thu, không tính vào lãi gộp.
import type { DeviceStatus, OrderChannel, PaymentMethod } from "@/generated/prisma/enums";
import type { Db } from "../db";
import { assertCan } from "../auth/permissions";
import type { SessionUser } from "../auth/session";
import { variantLabel } from "../catalog/products";
import { inventoryAgeDays } from "./profit";

const TZ = "Asia/Ho_Chi_Minh";
const DAY_MS = 86_400_000;
const IN_STOCK: DeviceStatus[] = ["INTAKE", "INSPECTING", "REFURBISHING", "LISTED", "RESERVED", "RETURNED"];

/** "YYYY-MM" của một thời điểm theo giờ VN. */
export function vnMonth(d: Date): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" }).formatToParts(d);
  return `${p.find((x) => x.type === "year")!.value}-${p.find((x) => x.type === "month")!.value}`;
}

/** Khoảng [đầu tháng, đầu tháng sau) theo giờ VN, dưới dạng UTC (VN = UTC+7, không có giờ mùa hè). */
export function vnMonthRange(month: string): { from: Date; to: Date } | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  return { from: new Date(Date.UTC(y, mo, 1) - 7 * 3_600_000), to: new Date(Date.UTC(y, mo + 1, 1) - 7 * 3_600_000) };
}

export type MonthSummary = {
  month: string;
  devicesSold: number;
  deviceRevenue: bigint;
  accessoryRevenue: bigint;
  deviceCost: bigint;
  /** Lãi gộp từ máy = doanh thu máy − giá vốn máy */
  grossProfit: bigint;
};

export async function monthlySummary(db: Db, viewer: SessionUser, opts: { months?: number; now?: Date } = {}): Promise<MonthSummary[]> {
  assertCan(viewer.role, "report.viewProfit");
  const now = opts.now ?? new Date();
  const months = Math.min(Math.max(opts.months ?? 12, 1), 36);
  const [y, m] = vnMonth(now).split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 - (months - 1), 1));
  const since = vnMonthRange(`${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, "0")}`)!.from;

  const rows = await db.$queryRaw<
    { month: string; devices_sold: bigint; device_revenue: bigint | null; accessory_revenue: bigint | null; device_cost: bigint | null }[]
  >`
    WITH items AS (
      SELECT to_char(o."completedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${TZ}, 'YYYY-MM') AS month,
             oi."deviceId", oi."cycleId", oi."unitPrice" * oi.quantity AS amount
      FROM "OrderItem" oi
      JOIN "Order" o ON o.id = oi."orderId"
      WHERE o.status = 'COMPLETED' AND oi."returnedAt" IS NULL AND o."completedAt" >= ${since}
    ),
    extra AS (SELECT "cycleId", SUM(amount) AS amount FROM "DeviceCost" GROUP BY "cycleId")
    SELECT i.month,
           COUNT(*) FILTER (WHERE i."deviceId" IS NOT NULL) AS devices_sold,
           SUM(i.amount) FILTER (WHERE i."deviceId" IS NOT NULL)::bigint AS device_revenue,
           SUM(i.amount) FILTER (WHERE i."deviceId" IS NULL)::bigint AS accessory_revenue,
           SUM(c."costPrice" + COALESCE(e.amount, 0)) FILTER (WHERE i."deviceId" IS NOT NULL)::bigint AS device_cost
    FROM items i
    LEFT JOIN "DeviceCycle" c ON c.id = i."cycleId"
    LEFT JOIN extra e ON e."cycleId" = i."cycleId"
    GROUP BY i.month
    ORDER BY i.month DESC`;

  const byMonth = new Map(rows.map((r) => [r.month, r]));
  const out: MonthSummary[] = [];
  for (let i = 0; i < months; i++) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const r = byMonth.get(key);
    const deviceRevenue = r?.device_revenue ?? 0n;
    const deviceCost = r?.device_cost ?? 0n;
    out.push({
      month: key,
      devicesSold: Number(r?.devices_sold ?? 0n),
      deviceRevenue,
      accessoryRevenue: r?.accessory_revenue ?? 0n,
      deviceCost,
      grossProfit: deviceRevenue - deviceCost,
    });
  }
  return out;
}

export type SoldDeviceRow = {
  orderId: string;
  orderCode: string;
  deviceId: string;
  name: string;
  imei: string | null;
  serial: string | null;
  soldAt: Date;
  salePrice: bigint;
  cost: bigint;
  profit: bigint;
  /** Số ngày từ lúc nhập (vòng đã bán) đến lúc bán */
  daysInStock: number;
};

/** Trần số máy đọc một lần (một cửa hàng bán vài trăm máy/tháng là nhiều); vượt thì báo `truncated`. */
export const SOLD_ROWS_CAP = 2000;

/**
 * Lãi từng máy bán trong tháng (giờ VN), lỗ lên đầu để chủ shop thấy ngay.
 * Sắp xếp theo lãi làm ở JS nên phải đọc ĐỦ cả tháng; nếu vượt trần thì `truncated = true` để trang nói rõ,
 * không âm thầm bỏ sót máy lỗ.
 */
export async function soldDevicesInMonth(
  db: Db,
  viewer: SessionUser,
  month: string,
): Promise<{ rows: SoldDeviceRow[]; truncated: boolean }> {
  assertCan(viewer.role, "report.viewProfit");
  const range = vnMonthRange(month);
  if (!range) return { rows: [], truncated: false };
  const items = await db.orderItem.findMany({
    where: {
      deviceId: { not: null },
      returnedAt: null,
      order: { status: "COMPLETED", completedAt: { gte: range.from, lt: range.to } },
    },
    orderBy: [{ order: { completedAt: "asc" } }, { id: "asc" }],
    take: SOLD_ROWS_CAP + 1,
    select: {
      unitPrice: true,
      order: { select: { id: true, code: true, completedAt: true } },
      device: { select: { id: true, imei: true, serial: true, variant: { select: { storage: true, ram: true, color: true, product: { select: { name: true } } } } } },
      cycle: { select: { costPrice: true, startedAt: true, costs: { select: { amount: true } } } },
    },
  });
  const truncated = items.length > SOLD_ROWS_CAP;
  const rows = items
    .slice(0, SOLD_ROWS_CAP)
    .map((it) => {
      const cost = (it.cycle?.costPrice ?? 0n) + (it.cycle?.costs ?? []).reduce((s, c) => s + c.amount, 0n);
      const soldAt = it.order.completedAt!;
      return {
        orderId: it.order.id,
        orderCode: it.order.code,
        deviceId: it.device!.id,
        name: `${it.device!.variant.product.name} ${variantLabel(it.device!.variant)}`,
        imei: it.device!.imei,
        serial: it.device!.serial,
        soldAt,
        salePrice: it.unitPrice,
        cost,
        profit: it.unitPrice - cost,
        daysInStock: it.cycle ? Math.max(0, Math.floor((soldAt.getTime() - it.cycle.startedAt.getTime()) / DAY_MS)) : 0,
      };
    })
    .sort((a, b) => (a.profit < b.profit ? -1 : a.profit > b.profit ? 1 : 0));
  return { rows, truncated };
}

export type StockSummary = {
  /** Số máy đang nằm trong kho (chưa bán, chưa loại) */
  devices: number;
  /** Tiền vốn đang nằm trong kho: giá nhập + chi phí của vòng hiện tại */
  capital: bigint;
  /** Tổng giá niêm yết của máy đang bán */
  listedValue: bigint;
  stale: {
    id: string;
    name: string;
    imei: string | null;
    serial: string | null;
    status: DeviceStatus;
    ageDays: number;
    listPrice: bigint | null;
    cost: bigint;
  }[];
};

/** Tiền đang nằm trong kho + máy tồn quá `staleDays` ngày (tính từ lúc nhập vòng hiện tại). */
export async function stockSummary(db: Db, viewer: SessionUser, staleDays: number, now: Date = new Date()): Promise<StockSummary> {
  assertCan(viewer.role, "report.viewProfit");
  const devices = await db.device.findMany({
    where: { status: { in: IN_STOCK } },
    select: {
      id: true,
      imei: true,
      serial: true,
      status: true,
      listPrice: true,
      createdAt: true,
      variant: { select: { storage: true, ram: true, color: true, product: { select: { name: true } } } },
      cycles: { where: { endedAt: null }, take: 1, select: { costPrice: true, startedAt: true, costs: { select: { amount: true } } } },
    },
  });
  let capital = 0n;
  let listedValue = 0n;
  const stale: StockSummary["stale"] = [];
  for (const d of devices) {
    const c = d.cycles[0];
    const cost = (c?.costPrice ?? 0n) + (c?.costs ?? []).reduce((s, x) => s + x.amount, 0n);
    capital += cost;
    if ((d.status === "LISTED" || d.status === "RESERVED") && d.listPrice) listedValue += d.listPrice;
    const ageDays = inventoryAgeDays(c?.startedAt ?? d.createdAt, now);
    if (ageDays > staleDays) {
      stale.push({
        id: d.id,
        name: `${d.variant.product.name} ${variantLabel(d.variant)}`,
        imei: d.imei,
        serial: d.serial,
        status: d.status,
        ageDays,
        listPrice: d.listPrice,
        cost,
      });
    }
  }
  stale.sort((a, b) => b.ageDays - a.ageDays || (a.id < b.id ? -1 : 1));
  return { devices: devices.length, capital, listedValue, stale };
}

export type LedgerRow = {
  completedAt: Date;
  code: string;
  channel: OrderChannel;
  item: string;
  identifier: string | null;
  quantity: number;
  unitPrice: bigint;
  amount: bigint;
  paymentMethod: PaymentMethod;
  customerName: string;
};

/** Sổ doanh thu (mỗi dòng hàng một dòng) cho khoảng tháng [fromMonth, toMonth], tối đa 24 tháng. */
export async function revenueLedger(db: Db, viewer: SessionUser, fromMonth: string, toMonth: string): Promise<LedgerRow[] | null> {
  assertCan(viewer.role, "report.viewProfit");
  const from = vnMonthRange(fromMonth);
  const to = vnMonthRange(toMonth);
  if (!from || !to || from.from > to.from) return null;
  if (to.to.getTime() - from.from.getTime() > 24 * 31 * DAY_MS) return null;
  const items = await db.orderItem.findMany({
    where: { returnedAt: null, order: { status: "COMPLETED", completedAt: { gte: from.from, lt: to.to } } },
    orderBy: [{ order: { completedAt: "asc" } }, { order: { code: "asc" } }, { id: "asc" }],
    select: {
      quantity: true,
      unitPrice: true,
      order: { select: { code: true, channel: true, completedAt: true, paymentMethod: true, customerName: true } },
      device: { select: { imei: true, serial: true, variant: { select: { storage: true, ram: true, color: true, product: { select: { name: true } } } } } },
      variant: { select: { storage: true, ram: true, color: true, product: { select: { name: true } } } },
    },
  });
  return items.map((it) => {
    const v = it.device?.variant ?? it.variant;
    return {
      completedAt: it.order.completedAt!,
      code: it.order.code,
      channel: it.order.channel,
      item: v ? `${v.product.name} ${variantLabel(v)}` : "—",
      identifier: it.device?.imei ?? it.device?.serial ?? null,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      amount: it.unitPrice * BigInt(it.quantity),
      paymentMethod: it.order.paymentMethod,
      customerName: it.order.customerName,
    };
  });
}
