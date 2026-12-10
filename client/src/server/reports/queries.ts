// Báo cáo cho Chủ (quyền report.viewProfit). Tính bằng SQL, nhóm theo tháng GIỜ VIỆT NAM.
//
// Quy ước số liệu (ghi lại vì kế toán sẽ hỏi):
// - Doanh thu ghi nhận theo ngày đơn HOÀN TẤT (completedAt), chỉ đơn COMPLETED.
// - Khách trả máy KHÔNG sửa tháng đã bán: lần bán giữ nguyên ở tháng hoàn tất; lần trả là một BÚT TOÁN ÂM ở tháng
//   trả (theo returnedAt, giờ VN) — trừ đúng doanh thu và giá vốn của lần bán đó. Trả cùng tháng thì cộng lại bằng 0.
//   Nhờ vậy số của tháng đã chốt sổ không bao giờ đổi lùi. (Chưa có hoàn tiền một phần: đảo đủ giá bán.)
// - Giá vốn máy = giá nhập của ĐÚNG vòng đời đã bán (DeviceCycle) + chi phí phát sinh trong vòng đó (DeviceCost).
//   Máy khách trả về dùng tiếp vòng cũ, nên với dòng đã trả chỉ tính chi phí ghi TRƯỚC lúc trả (createdAt <= returnedAt):
//   tân trang lại sau khi trả thuộc về lần bán sau, không làm đổi giá vốn (và bút toán đảo) của lần bán cũ.
// - Giá vốn phụ kiện = FIFO theo lô nhập (AccessoryLotUse × AccessoryLot.unitCost). Dòng phụ kiện chỉ được tính lãi
//   khi MỌI cái trong dòng lấy từ lô đã có giá; dòng còn lại (bán từ lô tồn đầu kỳ chưa nhập giá, hoặc bán trước khi
//   có quản lý lô) xếp vào "doanh thu phụ kiện chưa có giá vốn" — không đoán lãi. Nhập giá lô đầu kỳ sau thì lãi các
//   tháng đã bán từ lô đó tự cập nhật (giá lô chỉ đặt được một lần).
import type { DeviceStatus, OrderChannel, PaymentMethod } from "@/generated/prisma/enums";
import type { Db } from "../db";
import { assertCan } from "../auth/permissions";
import type { SessionUser } from "../auth/session";
import { variantLabel } from "../catalog/products";
import { IN_STOCK_STATUSES, staleWhere } from "../inventory/queries";
import { costsForSale, inventoryAgeDays } from "./profit";

const TZ = "Asia/Ho_Chi_Minh";
const DAY_MS = 86_400_000;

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
  /** Số máy bán trong tháng (chưa trừ máy trả) */
  devicesSold: number;
  /** Số máy khách trả trong tháng (bút toán âm, có thể của đơn bán tháng trước) */
  devicesReturned: number;
  /** Doanh thu máy THUẦN = bán trong tháng − giá bán của máy trả trong tháng */
  deviceRevenue: bigint;
  /** Giá bán của các máy trả trong tháng (số dương; đã trừ trong deviceRevenue) */
  returnRevenue: bigint;
  accessoryRevenue: bigint;
  /** Giá vốn máy THUẦN = giá vốn máy bán − giá vốn của máy trả trong tháng */
  deviceCost: bigint;
  /** Giá vốn của các máy trả trong tháng (số dương; đã trừ trong deviceCost) */
  returnCost: bigint;
  /** Doanh thu phụ kiện của các dòng đã có đủ giá vốn theo lô */
  accessoryCostedRevenue: bigint;
  /** Giá vốn FIFO của các dòng phụ kiện trên */
  accessoryCost: bigint;
  /** = accessoryCostedRevenue − accessoryCost */
  accessoryProfit: bigint;
  /** Doanh thu phụ kiện chưa có giá vốn (không tính vào lãi) */
  accessoryUncostedRevenue: bigint;
  /** Lãi gộp = (doanh thu máy − giá vốn máy) + lãi phụ kiện đã có giá vốn */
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
    {
      month: string;
      devices_sold: bigint;
      devices_returned: bigint;
      device_revenue: bigint | null;
      return_revenue: bigint | null;
      accessory_revenue: bigint | null;
      device_cost: bigint | null;
      return_cost: bigint | null;
      accessory_costed_revenue: bigint | null;
      accessory_cost: bigint | null;
    }[]
  >`
    WITH lines AS (
      SELECT oi.id, oi.quantity, oi."deviceId", oi."unitPrice" * oi.quantity AS amount,
             o."completedAt", oi."returnedAt",
             c."costPrice" + COALESCE((
               SELECT SUM(dc.amount) FROM "DeviceCost" dc
               WHERE dc."cycleId" = oi."cycleId" AND (oi."returnedAt" IS NULL OR dc."createdAt" <= oi."returnedAt")
             ), 0) AS device_cost
      FROM "OrderItem" oi
      JOIN "Order" o ON o.id = oi."orderId"
      LEFT JOIN "DeviceCycle" c ON c.id = oi."cycleId"
      WHERE o.status = 'COMPLETED' AND (o."completedAt" >= ${since} OR oi."returnedAt" >= ${since})
    ),
    -- Bán: ghi ở tháng hoàn tất. Trả: bút toán âm ở tháng trả (chỉ máy — chưa có luồng trả phụ kiện).
    entries AS (
      SELECT to_char(l."completedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${TZ}, 'YYYY-MM') AS month, false AS is_return, l.*
      FROM lines l WHERE l."completedAt" >= ${since}
      UNION ALL
      SELECT to_char(l."returnedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${TZ}, 'YYYY-MM'), true, l.*
      FROM lines l WHERE l."returnedAt" >= ${since} AND l."deviceId" IS NOT NULL
    ),
    -- Mỗi dòng phụ kiện: bao nhiêu cái lấy từ lô đã có giá, và giá vốn của chúng
    acc AS (
      SELECT u."orderItemId",
             SUM(u.quantity) FILTER (WHERE l."unitCost" IS NOT NULL) AS priced_qty,
             SUM(u.quantity * l."unitCost") AS cost
      FROM "AccessoryLotUse" u
      JOIN "AccessoryLot" l ON l.id = u."lotId"
      WHERE u."orderItemId" IS NOT NULL
      GROUP BY u."orderItemId"
    )
    SELECT e.month,
           COUNT(*) FILTER (WHERE e."deviceId" IS NOT NULL AND NOT e.is_return) AS devices_sold,
           COUNT(*) FILTER (WHERE e.is_return) AS devices_returned,
           SUM(e.amount) FILTER (WHERE e."deviceId" IS NOT NULL AND NOT e.is_return)::bigint AS device_revenue,
           SUM(e.amount) FILTER (WHERE e.is_return)::bigint AS return_revenue,
           SUM(e.amount) FILTER (WHERE e."deviceId" IS NULL)::bigint AS accessory_revenue,
           SUM(e.device_cost) FILTER (WHERE e."deviceId" IS NOT NULL AND NOT e.is_return)::bigint AS device_cost,
           SUM(e.device_cost) FILTER (WHERE e.is_return)::bigint AS return_cost,
           SUM(e.amount) FILTER (WHERE e."deviceId" IS NULL AND a.priced_qty = e.quantity)::bigint AS accessory_costed_revenue,
           SUM(a.cost) FILTER (WHERE e."deviceId" IS NULL AND a.priced_qty = e.quantity)::bigint AS accessory_cost
    FROM entries e
    LEFT JOIN acc a ON a."orderItemId" = e.id
    GROUP BY e.month
    ORDER BY e.month DESC`;

  const byMonth = new Map(rows.map((r) => [r.month, r]));
  const out: MonthSummary[] = [];
  for (let i = 0; i < months; i++) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const r = byMonth.get(key);
    const returnRevenue = r?.return_revenue ?? 0n;
    const returnCost = r?.return_cost ?? 0n;
    const deviceRevenue = (r?.device_revenue ?? 0n) - returnRevenue;
    const deviceCost = (r?.device_cost ?? 0n) - returnCost;
    const accessoryRevenue = r?.accessory_revenue ?? 0n;
    const accessoryCostedRevenue = r?.accessory_costed_revenue ?? 0n;
    const accessoryCost = r?.accessory_cost ?? 0n;
    const accessoryProfit = accessoryCostedRevenue - accessoryCost;
    out.push({
      month: key,
      devicesSold: Number(r?.devices_sold ?? 0n),
      devicesReturned: Number(r?.devices_returned ?? 0n),
      deviceRevenue,
      returnRevenue,
      accessoryRevenue,
      deviceCost,
      returnCost,
      accessoryCostedRevenue,
      accessoryCost,
      accessoryProfit,
      accessoryUncostedRevenue: accessoryRevenue - accessoryCostedRevenue,
      grossProfit: deviceRevenue - deviceCost + accessoryProfit,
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
  /** Ngày khách trả máy (nếu có) — lần bán vẫn tính ở tháng bán, lần trả là bút toán âm ở tháng trả */
  returnedAt: Date | null;
  salePrice: bigint;
  cost: bigint;
  profit: bigint;
  /** Số ngày từ lúc nhập (vòng đã bán) đến lúc bán */
  daysInStock: number;
};

/** Trần số máy đọc một lần (một cửa hàng bán vài trăm máy/tháng là nhiều); vượt thì báo `truncated`. */
export const SOLD_ROWS_CAP = 2000;

const soldItemSelect = {
  unitPrice: true,
  returnedAt: true,
  order: { select: { id: true, code: true, completedAt: true } },
  device: { select: { id: true, imei: true, serial: true, variant: { select: { storage: true, ram: true, color: true, product: { select: { name: true } } } } } },
  cycle: { select: { costPrice: true, startedAt: true, costs: { select: { amount: true, createdAt: true } } } },
} as const;

type SoldItem = {
  unitPrice: bigint;
  returnedAt: Date | null;
  order: { id: string; code: string; completedAt: Date | null };
  device: { id: string; imei: string | null; serial: string | null; variant: Parameters<typeof variantLabel>[0] & { product: { name: string } } } | null;
  cycle: { costPrice: bigint; startedAt: Date; costs: { amount: bigint; createdAt: Date }[] } | null;
};

function toSoldRow(it: SoldItem): SoldDeviceRow {
  const costs = costsForSale(it.cycle?.costs ?? [], it.returnedAt);
  const cost = (it.cycle?.costPrice ?? 0n) + costs.reduce((s, c) => s + c.amount, 0n);
  const soldAt = it.order.completedAt!;
  return {
    orderId: it.order.id,
    orderCode: it.order.code,
    deviceId: it.device!.id,
    name: `${it.device!.variant.product.name} ${variantLabel(it.device!.variant)}`,
    imei: it.device!.imei,
    serial: it.device!.serial,
    soldAt,
    returnedAt: it.returnedAt,
    salePrice: it.unitPrice,
    cost,
    profit: it.unitPrice - cost,
    daysInStock: it.cycle ? Math.max(0, Math.floor((soldAt.getTime() - it.cycle.startedAt.getTime()) / DAY_MS)) : 0,
  };
}

const byProfitAsc = (a: SoldDeviceRow, b: SoldDeviceRow) => (a.profit < b.profit ? -1 : a.profit > b.profit ? 1 : 0);

/**
 * Lãi từng máy bán trong tháng (giờ VN), lỗ lên đầu để chủ shop thấy ngay. Gồm cả máy khách trả sau đó (có `returnedAt`):
 * lần bán vẫn thuộc tháng này, lần trả nằm ở `returnedDevicesInMonth` của tháng trả.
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
    where: { deviceId: { not: null }, order: { status: "COMPLETED", completedAt: { gte: range.from, lt: range.to } } },
    orderBy: [{ order: { completedAt: "asc" } }, { id: "asc" }],
    take: SOLD_ROWS_CAP + 1,
    select: soldItemSelect,
  });
  return { rows: items.slice(0, SOLD_ROWS_CAP).map(toSoldRow).sort(byProfitAsc), truncated: items.length > SOLD_ROWS_CAP };
}

/**
 * Máy khách trả trong tháng (theo ngày trả, giờ VN) — các bút toán âm của tháng. `salePrice`/`cost`/`profit` là số của
 * lần bán gốc (dương); tháng này bị trừ đúng các số đó. Mới trả lên đầu.
 */
export async function returnedDevicesInMonth(
  db: Db,
  viewer: SessionUser,
  month: string,
): Promise<{ rows: SoldDeviceRow[]; truncated: boolean }> {
  assertCan(viewer.role, "report.viewProfit");
  const range = vnMonthRange(month);
  if (!range) return { rows: [], truncated: false };
  const items = await db.orderItem.findMany({
    where: { deviceId: { not: null }, returnedAt: { gte: range.from, lt: range.to }, order: { status: "COMPLETED" } },
    orderBy: [{ returnedAt: "desc" }, { id: "asc" }],
    take: SOLD_ROWS_CAP + 1,
    select: soldItemSelect,
  });
  return { rows: items.slice(0, SOLD_ROWS_CAP).map(toSoldRow), truncated: items.length > SOLD_ROWS_CAP };
}

export type StockSummary = {
  /** Số máy đang nằm trong kho (chưa bán, chưa loại) */
  devices: number;
  /** Tiền vốn đang nằm trong kho: giá nhập + chi phí của vòng hiện tại */
  capital: bigint;
  /** Tổng giá niêm yết của máy đang bán */
  listedValue: bigint;
  /** Vốn phụ kiện còn trong kho = Σ còn lại × giá lô (lô đã có giá) */
  accessoryCapital: bigint;
  /** Số lô tồn đầu kỳ chưa nhập giá vốn (vốn phụ kiện chưa đủ, báo cáo lãi chưa đủ) */
  unpricedLots: number;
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

/**
 * Tiền đang nằm trong kho + máy tồn quá `staleDays` ngày (tính từ lúc nhập vòng hiện tại).
 * Tổng (số máy, vốn, giá niêm yết) tính bằng một truy vấn SQL tổng hợp — không tải cả kho vào bộ nhớ; chỉ danh sách
 * máy tồn lâu được tải từng dòng, lọc bằng đúng `staleWhere` mà Tổng quan dùng để đếm (`countStale`), nên hai nơi luôn khớp.
 * Mỗi máy có tối đa một vòng đang mở (partial unique `DeviceCycle_one_open_per_device`) nên JOIN không nhân đôi dòng.
 */
export async function stockSummary(db: Db, viewer: SessionUser, staleDays: number, now: Date = new Date()): Promise<StockSummary> {
  assertCan(viewer.role, "report.viewProfit");
  const statuses: string[] = IN_STOCK_STATUSES;
  const [totalsRows, staleDevices, accRows] = await Promise.all([
    db.$queryRaw<{ devices: bigint; capital: bigint; listed_value: bigint }[]>`
      SELECT COUNT(*)::bigint AS devices,
             COALESCE(SUM(c."costPrice" + COALESCE(e.amount, 0)), 0)::bigint AS capital,
             COALESCE(SUM(d."listPrice") FILTER (WHERE d.status IN ('LISTED', 'RESERVED')), 0)::bigint AS listed_value
      FROM "Device" d
      LEFT JOIN "DeviceCycle" c ON c."deviceId" = d.id AND c."endedAt" IS NULL
      LEFT JOIN (SELECT "cycleId", SUM(amount) AS amount FROM "DeviceCost" GROUP BY "cycleId") e ON e."cycleId" = c.id
      WHERE d.status::text = ANY(${statuses}::text[])`,
    db.device.findMany({
      where: staleWhere(staleDays, now),
      select: {
        id: true,
        imei: true,
        serial: true,
        status: true,
        listPrice: true,
        variant: { select: { storage: true, ram: true, color: true, product: { select: { name: true } } } },
        cycles: { where: { endedAt: null }, take: 1, select: { costPrice: true, startedAt: true, costs: { select: { amount: true } } } },
      },
    }),
    db.$queryRaw<{ capital: bigint; unpriced: bigint }[]>`
      SELECT COALESCE(SUM("remainingQty" * "unitCost"), 0)::bigint AS capital,
             COUNT(*) FILTER (WHERE "unitCost" IS NULL)::bigint AS unpriced
      FROM "AccessoryLot"`,
  ]);
  const totals = totalsRows[0];
  const stale: StockSummary["stale"] = staleDevices.map((d) => {
    const c = d.cycles[0]; // staleWhere bảo đảm có vòng đang mở
    return {
      id: d.id,
      name: `${d.variant.product.name} ${variantLabel(d.variant)}`,
      imei: d.imei,
      serial: d.serial,
      status: d.status,
      ageDays: inventoryAgeDays(c.startedAt, now),
      listPrice: d.listPrice,
      cost: c.costPrice + c.costs.reduce((s, x) => s + x.amount, 0n),
    };
  });
  stale.sort((a, b) => b.ageDays - a.ageDays || (a.id < b.id ? -1 : 1));
  return {
    devices: Number(totals.devices),
    capital: totals.capital,
    listedValue: totals.listed_value,
    accessoryCapital: accRows[0].capital,
    unpricedLots: Number(accRows[0].unpriced),
    stale,
  };
}

export type LedgerRow = {
  /** Ngày ghi sổ: ngày hoàn tất đơn (dòng bán) hoặc ngày khách trả (dòng trả) */
  date: Date;
  /** "sale" = dòng bán; "return" = bút toán âm khi khách trả máy (SL âm, thành tiền âm) */
  kind: "sale" | "return";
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

const ledgerSelect = {
  id: true,
  quantity: true,
  unitPrice: true,
  returnedAt: true,
  order: { select: { code: true, channel: true, completedAt: true, paymentMethod: true, customerName: true } },
  device: { select: { imei: true, serial: true, variant: { select: { storage: true, ram: true, color: true, product: { select: { name: true } } } } } },
  variant: { select: { storage: true, ram: true, color: true, product: { select: { name: true } } } },
} as const;

/**
 * Sổ doanh thu cho khoảng tháng [fromMonth, toMonth], tối đa 24 tháng: mỗi dòng hàng bán một dòng (ngày hoàn tất), cộng
 * một dòng ÂM cho mỗi máy khách trả trong khoảng (ngày trả, SL −1, thành tiền âm, cùng mã đơn gốc). Tổng cột thành tiền
 * = doanh thu thuần của khoảng, khớp trang Báo cáo.
 */
export async function revenueLedger(db: Db, viewer: SessionUser, fromMonth: string, toMonth: string): Promise<LedgerRow[] | null> {
  assertCan(viewer.role, "report.viewProfit");
  const from = vnMonthRange(fromMonth);
  const to = vnMonthRange(toMonth);
  if (!from || !to || from.from > to.from) return null;
  if (to.to.getTime() - from.from.getTime() > 24 * 31 * DAY_MS) return null;
  const range = { gte: from.from, lt: to.to };
  const [sales, returns] = await Promise.all([
    db.orderItem.findMany({ where: { order: { status: "COMPLETED", completedAt: range } }, select: ledgerSelect }),
    db.orderItem.findMany({ where: { deviceId: { not: null }, returnedAt: range, order: { status: "COMPLETED" } }, select: ledgerSelect }),
  ]);
  const rows = [
    ...sales.map((it) => ({ it, kind: "sale" as const, date: it.order.completedAt! })),
    ...returns.map((it) => ({ it, kind: "return" as const, date: it.returnedAt! })),
  ];
  rows.sort(
    (a, b) =>
      a.date.getTime() - b.date.getTime() ||
      (a.it.order.code < b.it.order.code ? -1 : a.it.order.code > b.it.order.code ? 1 : 0) ||
      (a.kind === b.kind ? 0 : a.kind === "sale" ? -1 : 1) ||
      (a.it.id < b.it.id ? -1 : 1),
  );
  return rows.map(({ it, kind, date }) => {
    const v = it.device?.variant ?? it.variant;
    const quantity = kind === "return" ? -it.quantity : it.quantity;
    return {
      date,
      kind,
      code: it.order.code,
      channel: it.order.channel,
      item: v ? `${v.product.name} ${variantLabel(v)}` : "—",
      identifier: it.device?.imei ?? it.device?.serial ?? null,
      quantity,
      unitPrice: it.unitPrice,
      amount: it.unitPrice * BigInt(quantity),
      paymentMethod: it.order.paymentMethod,
      customerName: it.order.customerName,
    };
  });
}
