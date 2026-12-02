import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createUser, resetDb, testDb as db } from "../../../test/db";
import type { PhotoKind } from "../storage/keys";
import type { PhotoStore, StoredObject } from "../storage/store";
import { runCleanup } from "./cleanup";
import { deleteOrphanPhotos, MAX_DELETE_PER_RUN, ORPHAN_GRACE_HOURS } from "./photos";
import { monthsBefore, purgeExpiredSellerData } from "./retention";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

const NOW = new Date("2026-12-05T03:00:00Z");
const HOUR = 3_600_000;
const key = (kind: PhotoKind, n: number) => `${kind === "device" ? "devices" : "id-docs"}/2026/11/${n.toString(16).padStart(24, "0")}.webp`;

/** Kho ảnh giả: ghi lại mọi lần xóa, có thể cấu hình để lỗi. */
function fakeStore(objects: Record<PhotoKind, StoredObject[]>, opts: { failDelete?: boolean } = {}) {
  const deleted: Record<PhotoKind, string[]> = { device: [], "id-doc": [] };
  const store: PhotoStore = {
    async *list(kind) {
      for (const o of objects[kind]) if (!deleted[kind].includes(o.key)) yield o;
    },
    async delete(kind, keys) {
      if (opts.failDelete) throw new Error("S3 down");
      deleted[kind].push(...keys);
    },
  };
  return { store, deleted };
}

let ownerId: string;
beforeEach(async () => {
  ownerId = (await createUser({ role: "OWNER" })).id;
});

const acquisition = (createdAt: Date, idDocKey: string | null = null) =>
  db.acquisition.create({
    data: {
      type: "TRADE_IN",
      sellerName: "Người bán",
      sellerPhone: "0912345678",
      sellerIdDocKey: idDocKey,
      sellerConsent: true,
      totalPrice: 5_000_000n,
      createdById: ownerId,
      createdAt,
    },
  });

describe("monthsBefore", () => {
  it("clamps to the last day of a shorter month", () => {
    expect(monthsBefore(new Date("2026-03-31T10:00:00Z"), 1).toISOString()).toBe("2026-02-28T10:00:00.000Z");
    expect(monthsBefore(new Date("2028-03-31T10:00:00Z"), 1).toISOString()).toBe("2028-02-29T10:00:00.000Z");
    expect(monthsBefore(new Date("2026-12-05T03:00:00Z"), 24).toISOString()).toBe("2024-12-05T03:00:00.000Z");
  });
});

describe("purgeExpiredSellerData", () => {
  it("deletes the ID photo and erases name + phone only for acquisitions older than the retention period", async () => {
    const old = await acquisition(new Date("2024-12-01T00:00:00Z"), key("id-doc", 1));
    const recent = await acquisition(new Date("2025-01-01T00:00:00Z"), key("id-doc", 2));
    const { store, deleted } = fakeStore({ device: [], "id-doc": [] });

    expect(await purgeExpiredSellerData(db, store, 24, NOW)).toBe(1);
    expect(deleted["id-doc"]).toEqual([key("id-doc", 1)]);
    const a = await db.acquisition.findUniqueOrThrow({ where: { id: old.id } });
    expect(a).toMatchObject({ sellerName: null, sellerPhone: null, sellerIdDocKey: null, sellerDataPurgedAt: NOW, totalPrice: 5_000_000n });
    expect((await db.acquisition.findUniqueOrThrow({ where: { id: recent.id } })).sellerName).toBe("Người bán");

    // Chạy lại: không làm gì thêm (idempotent).
    expect(await purgeExpiredSellerData(db, store, 24, NOW)).toBe(0);
  });

  it("keeps the record untouched when the photo store fails, so the next run retries", async () => {
    const old = await acquisition(new Date("2020-01-01T00:00:00Z"), key("id-doc", 1));
    const { store } = fakeStore({ device: [], "id-doc": [] }, { failDelete: true });
    expect(await purgeExpiredSellerData(db, store, 24, NOW)).toBe(0);
    expect(await db.acquisition.findUniqueOrThrow({ where: { id: old.id } })).toMatchObject({
      sellerIdDocKey: key("id-doc", 1),
      sellerDataPurgedAt: null,
    });
  });

  it("purges acquisitions without an ID photo without touching the store", async () => {
    await acquisition(new Date("2020-01-01T00:00:00Z"));
    const { store } = fakeStore({ device: [], "id-doc": [] }, { failDelete: true });
    expect(await purgeExpiredSellerData(db, store, 24, NOW)).toBe(1);
  });
});

describe("deleteOrphanPhotos", () => {
  const OLD = new Date(NOW.getTime() - (ORPHAN_GRACE_HOURS + 1) * HOUR);
  const FRESH = new Date(NOW.getTime() - HOUR);

  async function inspectionWith(photoKeys: string[]) {
    const p = await db.product.create({
      data: { slug: "ip13", name: "iPhone 13", brand: "Apple", category: "PHONE", variants: { create: { sku: "IP13" } } },
      include: { variants: true },
    });
    const d = await db.device.create({ data: { variantId: p.variants[0].id, imei: "490154203237518", condition: "USED", costPrice: 1n } });
    await db.inspectionReport.create({
      data: { deviceId: d.id, inspectorId: ownerId, templateVersion: 1, checklist: [], photoKeys, accountLocked: false, dataWiped: true, passed: true },
    });
  }

  it("deletes only old, unreferenced keys with the system format", async () => {
    await inspectionWith([key("device", 1)]);
    await acquisition(NOW, key("id-doc", 10));
    const { store, deleted } = fakeStore({
      device: [
        { key: key("device", 1), lastModified: OLD }, // đang dùng trong báo cáo kiểm định
        { key: key("device", 2), lastModified: OLD }, // mồ côi → xóa
        { key: key("device", 3), lastModified: FRESH }, // mới tải, có thể form chưa gửi
        { key: "devices/khac/file-la.jpg", lastModified: OLD }, // không phải key hệ thống
      ],
      "id-doc": [
        { key: key("id-doc", 10), lastModified: OLD }, // phiếu nhập đang dùng
        { key: key("id-doc", 11), lastModified: OLD }, // mồ côi → xóa
      ],
    });
    expect(await deleteOrphanPhotos(db, store, NOW)).toBe(2);
    expect(deleted).toEqual({ device: [key("device", 2)], "id-doc": [key("id-doc", 11)] });
  });

  it("treats a thumbnail as orphaned exactly when its main photo is", async () => {
    await inspectionWith([key("device", 1)]);
    const thumb = (n: number) => key("device", n).replace(".webp", "_480.webp");
    const { store, deleted } = fakeStore({
      device: [
        { key: thumb(1), lastModified: OLD }, // ảnh gốc đang dùng → giữ
        { key: thumb(2), lastModified: OLD }, // ảnh gốc không ai dùng → xóa
        { key: "devices/2026/11/khong-hop-le_480.webp", lastModified: OLD },
      ],
      "id-doc": [],
    });
    expect(await deleteOrphanPhotos(db, store, NOW)).toBe(1);
    expect(deleted.device).toEqual([thumb(2)]);
  });

  it("stops at the per-run cap", async () => {
    const many = Array.from({ length: MAX_DELETE_PER_RUN + 50 }, (_, i) => ({ key: key("device", i + 1), lastModified: OLD }));
    const { store, deleted } = fakeStore({ device: many, "id-doc": [{ key: key("id-doc", 1), lastModified: OLD }] });
    expect(await deleteOrphanPhotos(db, store, NOW)).toBe(MAX_DELETE_PER_RUN);
    expect(deleted.device).toHaveLength(MAX_DELETE_PER_RUN);
    expect(deleted["id-doc"]).toHaveLength(0);
  });
});

describe("runCleanup with a photo store", () => {
  it("uses the retention period from Settings and reports counts; without a store both steps are skipped", async () => {
    await db.shopSetting.create({ data: { key: "shop.info", value: { sellerDataMonths: 6 } } });
    await acquisition(new Date("2026-05-01T00:00:00Z"));
    expect(await runCleanup(db, NOW)).toMatchObject({ purgedSellerData: null, deletedOrphanPhotos: null });

    const { store } = fakeStore({ device: [], "id-doc": [] });
    expect(await runCleanup(db, NOW, { store })).toMatchObject({ purgedSellerData: 1, deletedOrphanPhotos: 0 });
  });
});
