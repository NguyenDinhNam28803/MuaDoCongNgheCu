// Truy vấn kho cho trang quản trị. Ẩn trường theo quyền NGAY Ở SERVER:
// không có quyền thì không select, DTO không có khóa đó → không thể lọt xuống trình duyệt.
import type { AcquisitionType, Condition, DeviceStatus, Grade } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { matchingVariantIds } from "../search";
import type { Db } from "../db";
import { assertCan, can } from "../auth/permissions";
import type { SessionUser } from "../auth/session";
import { variantLabel } from "../catalog/products";
import { availableForSaleWhere } from "../devices/service";
import { inventoryAgeDays } from "../reports/profit";
import { createViewUrl } from "../storage/s3";

export const INVENTORY_TABS = ["processing", "listed", "reserved", "sold", "rejected"] as const;
export type InventoryTab = (typeof INVENTORY_TABS)[number];

export const PAGE_SIZE = 50;

/** Nhóm con của tab "Đang xử lý" — khớp ba bước Mới nhập / Kiểm định / Tân trang ở Tổng quan (`countPipeline`). */
export const PROCESSING_STEPS = ["intake", "inspecting", "refurbishing"] as const;
export type ProcessingStep = (typeof PROCESSING_STEPS)[number];

const STEP_STATUSES: Record<ProcessingStep, DeviceStatus[]> = {
  intake: ["INTAKE", "RETURNED"], // máy khách trả cũng phải kiểm định lại như máy mới nhập
  inspecting: ["INSPECTING"],
  refurbishing: ["REFURBISHING"],
};

export function isProcessingStep(v: string | undefined): v is ProcessingStep {
  return PROCESSING_STEPS.includes(v as ProcessingStep);
}

export type DeviceListItem = {
  id: string;
  imei: string | null;
  serial: string | null;
  productName: string;
  variantLabel: string;
  condition: Condition;
  grade: Grade | null;
  status: DeviceStatus;
  listPrice: bigint | null;
  ageDays: number;
  costPrice?: bigint;
};

export type DeviceEventItem = {
  fromStatus: DeviceStatus | null;
  toStatus: DeviceStatus;
  actorName: string | null;
  reason: string | null;
  createdAt: Date;
};

export type AcquisitionInfo = {
  type: AcquisitionType;
  createdAt: Date;
  sellerName: string | null;
  sellerPhone: string | null;
  sourceName: string | null;
  hasIdDoc: boolean;
  totalPrice: bigint;
  /** Đã xóa tên/SĐT/ảnh giấy tờ người bán vì hết thời hạn lưu (Cài đặt) */
  sellerDataPurgedAt: Date | null;
};

/** Một lần nhập của máy (chỉ Chủ xem): nguồn, giá vốn và chi phí riêng của vòng đó. */
export type DeviceCycleInfo = {
  seq: number;
  startedAt: Date;
  endedAt: Date | null;
  costPrice: bigint;
  extraCosts: bigint;
  acquisitionType: AcquisitionType | null;
  sellerName: string | null;
  sourceName: string | null;
};

export type DeviceDetail = DeviceListItem & {
  cycles?: DeviceCycleInfo[];
  regionCode: string | null;
  batteryPct: number | null;
  isRefurbished: boolean;
  events: DeviceEventItem[];
  acquisition?: AcquisitionInfo;
};

export function tabWhere(tab: InventoryTab, now: Date): Prisma.DeviceWhereInput {
  switch (tab) {
    case "processing":
      return { status: { in: ["INTAKE", "INSPECTING", "REFURBISHING", "RETURNED"] } };
    case "listed":
      return availableForSaleWhere(now);
    case "reserved":
      return { status: "RESERVED", reservedUntil: { gt: now } };
    case "sold":
      return { status: "SOLD" };
    case "rejected":
      return { status: "REJECTED" };
  }
}

async function searchWhere(db: Db, q: string | undefined): Promise<Prisma.DeviceWhereInput> {
  const query = q?.trim();
  if (!query) return {};

  // Tên model: so khớp không dấu trong DB.
  const ids = await matchingVariantIds(db, query);
  const or: Prisma.DeviceWhereInput[] = [{ variantId: { in: ids } }];

  // Đuôi IMEI / một phần serial (≥ 4 ký tự, có chữ số).
  const compact = query.replace(/[\s-]/g, "");
  if (/^[A-Za-z0-9]{4,}$/.test(compact) && /\d/.test(compact)) {
    or.push({ imei: { contains: compact } }, { serial: { contains: compact.toUpperCase() } });
  }
  return { OR: or };
}

const baseSelect = {
  id: true,
  imei: true,
  serial: true,
  condition: true,
  grade: true,
  status: true,
  listPrice: true,
  listedAt: true,
  createdAt: true,
  // Vòng đang mở: tuổi kho tính từ lúc máy vào kho lần này (cùng cách tính với trang Báo cáo).
  cycles: { where: { endedAt: null }, take: 1, select: { startedAt: true } },
  variant: { select: { storage: true, ram: true, color: true, product: { select: { name: true } } } },
} as const;

type BaseRow = Prisma.DeviceGetPayload<{ select: typeof baseSelect }> & { costPrice?: bigint };

function toListItem(row: BaseRow, showCost: boolean, now: Date): DeviceListItem {
  const item: DeviceListItem = {
    id: row.id,
    imei: row.imei,
    serial: row.serial,
    productName: row.variant.product.name,
    variantLabel: variantLabel(row.variant),
    condition: row.condition,
    grade: row.grade,
    status: row.status,
    listPrice: row.listPrice,
    ageDays: inventoryAgeDays(row.cycles[0]?.startedAt ?? row.createdAt, now),
  };
  if (showCost && row.costPrice !== undefined) item.costPrice = row.costPrice;
  return item;
}

export async function listDevices(
  db: Db,
  viewer: SessionUser,
  /** Không có tab: tìm trên mọi trạng thái (ô tìm nhanh). */
  /** `step` chỉ có tác dụng khi `tab` là "processing". */
  filter: { tab?: InventoryTab; step?: ProcessingStep; q?: string; page?: number },
  now: Date = new Date(),
): Promise<{ items: DeviceListItem[]; total: number }> {
  const showCost = can(viewer.role, "device.viewCost");
  const where: Prisma.DeviceWhereInput = {
    AND: [
      filter.tab ? tabWhere(filter.tab, now) : {},
      filter.tab === "processing" && filter.step ? { status: { in: STEP_STATUSES[filter.step] } } : {},
      await searchWhere(db, filter.q),
    ],
  };
  const page = Math.max(1, Math.floor(filter.page ?? 1));

  const [rows, total] = await Promise.all([
    db.device.findMany({
      where,
      select: { ...baseSelect, ...(showCost && { costPrice: true }) },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }], // id: máy cùng phiếu nhập có thể trùng createdAt
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    db.device.count({ where }),
  ]);
  return { items: rows.map((r) => toListItem(r as BaseRow, showCost, now)), total };
}

export async function countTab(db: Db, tab: InventoryTab, now: Date = new Date()): Promise<number> {
  return db.device.count({ where: tabWhere(tab, now) });
}

export async function countDevicesByTab(db: Db, now: Date = new Date()): Promise<Record<InventoryTab, number>> {
  const counts = await Promise.all(INVENTORY_TABS.map((tab) => db.device.count({ where: tabWhere(tab, now) })));
  return Object.fromEntries(INVENTORY_TABS.map((tab, i) => [tab, counts[i]])) as Record<InventoryTab, number>;
}

export type PipelineCounts = {
  /** Mới nhập hoặc khách trả về, chưa kiểm định */
  intake: number;
  inspecting: number;
  refurbishing: number;
  listed: number;
  reserved: number;
  /** Đã bán (tổng) */
  sold: number;
};

/** Số máy ở từng bước trên đường đi qua cửa hàng (trang Tổng quan). */
export async function countPipeline(db: Db, now: Date = new Date()): Promise<PipelineCounts> {
  const [byStatus, listed, reserved] = await Promise.all([
    db.device.groupBy({
      by: ["status"],
      where: { status: { in: ["INTAKE", "RETURNED", "INSPECTING", "REFURBISHING", "SOLD"] } },
      _count: { _all: true },
    }),
    db.device.count({ where: tabWhere("listed", now) }),
    db.device.count({ where: tabWhere("reserved", now) }),
  ]);
  const n = (s: DeviceStatus) => byStatus.find((r) => r.status === s)?._count._all ?? 0;
  return {
    intake: n("INTAKE") + n("RETURNED"),
    inspecting: n("INSPECTING"),
    refurbishing: n("REFURBISHING"),
    listed,
    reserved,
    sold: n("SOLD"),
  };
}

/** Máy còn trong kho (chưa bán, chưa loại). */
export const IN_STOCK_STATUSES: DeviceStatus[] = ["INTAKE", "INSPECTING", "REFURBISHING", "LISTED", "RESERVED", "RETURNED"];

/**
 * Máy tồn kho quá `staleDays` ngày — định nghĩa DUY NHẤT dùng cho Tổng quan, Kho và Báo cáo: máy còn trong kho,
 * tuổi tính từ ngày vào kho của vòng hiện tại (`inventoryAgeDays` > staleDays). Không dựa vào `listedAt`, nên khách
 * đặt rồi hủy không làm máy "trẻ" lại.
 */
export function staleWhere(staleDays: number, now: Date): Prisma.DeviceWhereInput {
  const cut = new Date(now.getTime() - (staleDays + 1) * 86_400_000); // tuổi ≥ staleDays + 1 ngày tròn
  return { status: { in: IN_STOCK_STATUSES }, cycles: { some: { endedAt: null, startedAt: { lte: cut } } } };
}

export async function countStale(db: Db, staleDays: number, now: Date = new Date()): Promise<number> {
  return db.device.count({ where: staleWhere(staleDays, now) });
}

export async function getDeviceDetail(
  db: Db,
  viewer: SessionUser,
  deviceId: string,
  now: Date = new Date(),
): Promise<DeviceDetail | null> {
  const showCost = can(viewer.role, "device.viewCost");
  const showSeller = can(viewer.role, "acquisition.viewSeller");

  const row = await db.device.findUnique({
    where: { id: deviceId },
    select: {
      ...baseSelect,
      ...(showCost && { costPrice: true }),
      regionCode: true,
      batteryPct: true,
      isRefurbished: true,
      events: {
        orderBy: { createdAt: "asc" },
        select: { fromStatus: true, toStatus: true, reason: true, createdAt: true, actor: { select: { name: true } } },
      },
      ...(showCost &&
        showSeller && {
          cycles: {
            orderBy: { seq: "desc" },
            select: {
              seq: true,
              startedAt: true,
              endedAt: true,
              costPrice: true,
              costs: { select: { amount: true } },
              acquisition: { select: { type: true, sellerName: true, sourceName: true } },
            },
          },
        }),
      ...(showSeller && {
        acquisition: {
          select: {
            type: true,
            createdAt: true,
            sellerName: true,
            sellerPhone: true,
            sourceName: true,
            sellerIdDocKey: true,
            totalPrice: true,
            sellerDataPurgedAt: true,
          },
        },
      }),
    },
  });
  if (!row) return null;

  const detail: DeviceDetail = {
    ...toListItem(row as unknown as BaseRow, showCost, now),
    regionCode: row.regionCode,
    batteryPct: row.batteryPct,
    isRefurbished: row.isRefurbished,
    events: row.events.map((e) => ({
      fromStatus: e.fromStatus,
      toStatus: e.toStatus,
      actorName: e.actor?.name ?? null,
      reason: e.reason,
      createdAt: e.createdAt,
    })),
  };

  // `cycles` luôn có trong row (baseSelect lấy vòng đang mở để tính tuổi kho) → quyết định theo quyền, không theo
  // việc trường có mặt hay không, kẻo lộ lịch sử nhập/giá vốn cho nhân viên.
  const cycles = showCost && showSeller ? (row as unknown as { cycles: CycleRow[] }).cycles : undefined;
  if (cycles) {
    detail.cycles = cycles.map((c) => ({
      seq: c.seq,
      startedAt: c.startedAt,
      endedAt: c.endedAt,
      costPrice: c.costPrice,
      extraCosts: c.costs.reduce((sum, x) => sum + x.amount, 0n),
      acquisitionType: c.acquisition?.type ?? null,
      sellerName: c.acquisition?.sellerName ?? null,
      sourceName: c.acquisition?.sourceName ?? null,
    }));
  }

  const acq = (row as { acquisition?: { sellerIdDocKey: string | null } & Omit<AcquisitionInfo, "hasIdDoc"> | null })
    .acquisition;
  if (showSeller && acq) {
    detail.acquisition = {
      type: acq.type,
      createdAt: acq.createdAt,
      sellerName: acq.sellerName,
      sellerPhone: acq.sellerPhone,
      sourceName: acq.sourceName,
      hasIdDoc: !!acq.sellerIdDocKey,
      totalPrice: acq.totalPrice,
      sellerDataPurgedAt: acq.sellerDataPurgedAt,
    };
  }
  return detail;
}

type CycleRow = {
  seq: number;
  startedAt: Date;
  endedAt: Date | null;
  costPrice: bigint;
  costs: { amount: bigint }[];
  acquisition: { type: AcquisitionType; sellerName: string | null; sourceName: string | null } | null;
};

export async function getIdDocViewUrl(db: Db, viewer: SessionUser, deviceId: string): Promise<string | null> {
  assertCan(viewer.role, "acquisition.viewSeller");
  const row = await db.device.findUnique({
    where: { id: deviceId },
    select: { acquisition: { select: { sellerIdDocKey: true } } },
  });
  const key = row?.acquisition?.sellerIdDocKey;
  return key ? createViewUrl("id-doc", key) : null;
}
