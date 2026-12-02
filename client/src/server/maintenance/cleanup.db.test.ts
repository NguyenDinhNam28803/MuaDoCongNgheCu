import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createUser, resetDb, testDb as db } from "../../../test/db";
import type { SessionUser } from "../auth/session";
import { confirmOrder, counterSale, createOnlineOrder } from "../orders/service";
import { consumeRateLimit, isRateLimited, recordRateLimitHit } from "../rate-limit";
import { runCleanup } from "./cleanup";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

const NOW = new Date("2026-12-04T03:00:00Z");
const HOUR = 3_600_000;
let staff: SessionUser;
let deviceId: string;

beforeEach(async () => {
  const u = await createUser({ role: "STAFF" });
  staff = { id: u.id, name: u.name, phone: u.phone, role: u.role };
  const p = await db.product.create({
    data: { slug: "ip13", name: "iPhone 13", brand: "Apple", category: "PHONE", variants: { create: { sku: "IP13" } } },
    include: { variants: true },
  });
  deviceId = (
    await db.device.create({
      data: { variantId: p.variants[0].id, imei: "490154203237518", condition: "USED", costPrice: 1n, listPrice: 9_000_000n, status: "LISTED" },
    })
  ).id;
});

const online = () =>
  createOnlineOrder(
    db,
    { deviceId, customerName: "Khách", customerPhone: "0987654321", delivery: "PICKUP", paymentMethod: "COD" },
    { now: NOW },
  );
const sale = (now: Date) =>
  counterSale(db, staff, { customerName: "A", customerPhone: "0912345678", paymentMethod: "CASH", deviceIds: [deviceId], accessories: [] }, { now });

describe("runCleanup", () => {
  it("a confirmed order whose 72h hold lapsed is cancelled with its device; the device sells again afterwards", async () => {
    const r = await online();
    const order = await db.order.findUniqueOrThrow({ where: { code: r.code } });
    await confirmOrder(db, staff, order.id, { now: NOW });

    const later = new Date(NOW.getTime() + 73 * HOUR);
    const result = await runCleanup(db, later);
    expect(result.releasedDevices).toBe(1);
    expect(await db.device.findUniqueOrThrow({ where: { id: deviceId } })).toMatchObject({ status: "LISTED", reservedOrderId: null });
    expect(await db.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ status: "CANCELLED" });
    expect(await db.orderItem.count({ where: { deviceId, releasedAt: null } })).toBe(0);

    await expect(sale(later)).resolves.toBeTruthy();
  });

  it("expires pending orders, deletes expired sessions and old logs; running twice is harmless", async () => {
    await online();
    const u = await db.user.findFirstOrThrow();
    await db.session.create({ data: { id: "old", userId: u.id, expiresAt: new Date(NOW.getTime() - HOUR) } });
    await db.session.create({ data: { id: "live", userId: u.id, expiresAt: new Date(NOW.getTime() + 24 * HOUR) } });
    await db.loginAttempt.create({ data: { phone: "0912345678", success: false, createdAt: new Date(NOW.getTime() - 31 * 24 * HOUR) } });
    await db.rateLimitHit.create({ data: { key: "x", createdAt: new Date(NOW.getTime() - 31 * 24 * HOUR) } });
    await db.rateLimitHit.create({ data: { key: "x", createdAt: NOW } });

    const at = new Date(NOW.getTime() + 3 * HOUR);
    expect(await runCleanup(db, at)).toEqual({
      expiredOrders: 1,
      releasedDevices: 0, // máy đã được thả khi hủy đơn
      deletedSessions: 1,
      deletedLoginAttempts: 1,
      deletedRateLimitHits: 1,
      purgedSellerData: null, // không truyền kho ảnh → bỏ qua
      deletedOrphanPhotos: null,
    });
    expect(await db.device.findUniqueOrThrow({ where: { id: deviceId } })).toMatchObject({ status: "LISTED" });
    expect(await runCleanup(db, at)).toEqual({
      expiredOrders: 0,
      releasedDevices: 0,
      deletedSessions: 0,
      deletedLoginAttempts: 0,
      deletedRateLimitHits: 0,
      purgedSellerData: null,
      deletedOrphanPhotos: null,
    });
  });
});

describe("consumeRateLimit", () => {
  it("allows up to the limit inside the window, then refuses without recording", async () => {
    const rule = { limit: 2, windowMs: HOUR };
    expect(await consumeRateLimit(db, "ip:1", rule, NOW)).toBe(true);
    expect(await consumeRateLimit(db, "ip:1", rule, NOW)).toBe(true);
    expect(await consumeRateLimit(db, "ip:1", rule, NOW)).toBe(false);
    expect(await consumeRateLimit(db, "ip:2", rule, NOW)).toBe(true);
    expect(await db.rateLimitHit.count({ where: { key: "ip:1" } })).toBe(2);
    expect(await consumeRateLimit(db, "ip:1", rule, new Date(NOW.getTime() + HOUR + 1))).toBe(true);
  });
});

describe("isRateLimited / recordRateLimitHit", () => {
  it("checking alone never uses quota; only recorded hits count", async () => {
    const rule = { limit: 2, windowMs: HOUR };
    for (let i = 0; i < 5; i++) expect(await isRateLimited(db, "order:ip:1", rule, NOW)).toBe(false);
    await recordRateLimitHit(db, "order:ip:1", NOW);
    expect(await isRateLimited(db, "order:ip:1", rule, NOW)).toBe(false);
    await recordRateLimitHit(db, "order:ip:1", NOW);
    expect(await isRateLimited(db, "order:ip:1", rule, NOW)).toBe(true);
    expect(await isRateLimited(db, "order:ip:1", rule, new Date(NOW.getTime() + HOUR + 1))).toBe(false);
  });
});
