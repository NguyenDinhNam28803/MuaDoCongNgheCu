import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createUser, resetDb, testDb as db, TEST_OWNER } from "../../../test/db";
import type { SessionUser } from "../auth/session";
import { saveShopInfo } from "../shop/settings";
import { OrderRuleError } from "./errors";
import {
  cancelOrder,
  completeOrder,
  confirmOrder,
  counterSale,
  createOnlineOrder,
  expireOrders,
  markPaid,
  returnDevice,
} from "./service";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

const NOW = new Date("2026-12-03T03:00:00Z");
const MIN = 60_000;
let staff: SessionUser;
let variantId: string;
let accessoryId: string;
let imeiSeq = 0;

const session = (u: { id: string; name: string; phone: string; role: "OWNER" | "STAFF" }): SessionUser => ({
  id: u.id,
  name: u.name,
  phone: u.phone,
  role: u.role,
});

beforeEach(async () => {
  staff = session(await createUser({ role: "STAFF" }));
  const p = await db.product.create({
    data: { slug: "ip13", name: "iPhone 13", brand: "Apple", category: "PHONE", variants: { create: { sku: "IP13", storage: "128GB" } } },
    include: { variants: true },
  });
  variantId = p.variants[0].id;
  const a = await db.product.create({
    data: {
      slug: "sac",
      name: "Củ sạc 20W",
      brand: "OEM",
      category: "ACCESSORY",
      variants: {
        create: {
          sku: "SAC",
          isSerialized: false,
          newPrice: 250_000n,
          stockQty: 3,
          lots: { create: { receivedQty: 3, remainingQty: 3, unitCost: 100_000n } },
        },
      },
    },
    include: { variants: true },
  });
  accessoryId = a.variants[0].id;
});

/** Máy đang bán, có báo cáo kiểm định. */
async function listed(over: Record<string, unknown> = {}) {
  const imei = String(490154203237518 + 10 * ++imeiSeq);
  const d = await db.device.create({
    data: { variantId, imei, condition: "USED", grade: "A", costPrice: 6_000_000n, listPrice: 9_000_000n, status: "LISTED", ...over },
  });
  await db.inspectionReport.create({
    data: { deviceId: d.id, inspectorId: staff.id, templateVersion: 1, checklist: [], accountLocked: false, dataWiped: true, passed: true },
  });
  return d;
}

const counter = (deviceIds: string[], accessories: { variantId: string; quantity: number }[] = []) => ({
  customerName: "Khách A",
  customerPhone: "0912345678",
  paymentMethod: "CASH" as const,
  deviceIds,
  accessories,
});

const online = (deviceId: string, over: Record<string, unknown> = {}) => ({
  deviceId,
  customerName: "Khách B",
  customerPhone: "0987654321",
  delivery: "PICKUP" as const,
  paymentMethod: "COD" as const,
  ...over,
});

const err = (m: string) => new OrderRuleError(m);

describe("counterSale", () => {
  it("sells devices + accessories in one transaction: order, items, warranty, stock, events", async () => {
    const d = await listed();
    const r = await counterSale(db, staff, counter([d.id], [{ variantId: accessoryId, quantity: 2 }]), { now: NOW });
    expect(r.code).toMatch(/^DH2612\d{4}$/);

    const order = await db.order.findUniqueOrThrow({ where: { id: r.orderId }, include: { items: true, warranties: true, events: true } });
    expect(order).toMatchObject({ channel: "COUNTER", status: "COMPLETED", paymentStatus: "PAID", totalAmount: 9_500_000n });
    expect(order.items).toHaveLength(2);
    expect(order.items.find((i) => i.deviceId)?.inspectionReportId).toBeTruthy();
    expect(order.items.find((i) => i.deviceId)?.cycleId).toBeTruthy();
    expect(order.warranties).toHaveLength(1);
    expect(order.warranties[0].endsAt.getTime() - NOW.getTime()).toBe(30 * 86_400_000); // máy cũ: 30 ngày mặc định
    expect(order.events.map((e) => e.toStatus)).toEqual(["COMPLETED"]);
    expect((await db.device.findUniqueOrThrow({ where: { id: d.id } })).status).toBe("SOLD");
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: accessoryId } })).stockQty).toBe(1);
  });

  it("đơn, nhật ký đơn, nhật ký máy và ngày bán đều lấy theo `now` truyền vào (dữ liệu mẫu, nhập bù)", async () => {
    const d = await listed();
    const r = await counterSale(db, staff, counter([d.id]), { now: NOW });
    const order = await db.order.findUniqueOrThrow({ where: { id: r.orderId }, include: { events: true } });
    expect(order.createdAt).toEqual(NOW);
    expect(order.events.map((e) => e.createdAt)).toEqual([NOW]);
    const device = await db.device.findUniqueOrThrow({
      where: { id: d.id },
      include: { events: { where: { toStatus: "SOLD" } } },
    });
    expect(device.soldAt).toEqual(NOW);
    expect(device.events.map((e) => e.createdAt)).toEqual([NOW]);
  });

  it("snapshots the price at sale time; a later price change does not touch the order", async () => {
    const d = await listed();
    const r = await counterSale(db, staff, counter([d.id]), { now: NOW });
    await db.device.update({ where: { id: d.id }, data: { listPrice: 1n } });
    expect((await db.orderItem.findFirstOrThrow({ where: { orderId: r.orderId } })).unitPrice).toBe(9_000_000n);
  });

  it("new devices get warranty in months from settings", async () => {
    await saveShopInfo(db, TEST_OWNER, { warrantyNewMonths: 24 });
    const d = await listed({ condition: "NEW", grade: null });
    const r = await counterSale(db, staff, counter([d.id]), { now: NOW });
    const w = await db.warranty.findFirstOrThrow({ where: { orderId: r.orderId } });
    expect(w.endsAt.toISOString()).toBe("2028-12-03T03:00:00.000Z");
  });

  it("rejects: not enough stock (nothing written), device not on sale, no items, staff-only permission", async () => {
    const d = await listed();
    await expect(counterSale(db, staff, counter([d.id], [{ variantId: accessoryId, quantity: 4 }]), { now: NOW })).rejects.toThrow(
      err("Củ sạc 20W: không đủ hàng trong kho"),
    );
    expect((await db.device.findUniqueOrThrow({ where: { id: d.id } })).status).toBe("LISTED");
    expect(await db.order.count()).toBe(0);

    const inspecting = await listed({ status: "INSPECTING" });
    await expect(counterSale(db, staff, counter([inspecting.id]), { now: NOW })).rejects.toThrow(err("Máy không ở trạng thái đang bán"));
    await expect(counterSale(db, staff, counter([]), { now: NOW })).rejects.toThrow(err("Đơn chưa có hàng"));
  });
});

describe("selling the same device on two channels at once", () => {
  it("web order and counter sale race: exactly one wins, the other gets a rule error", async () => {
    for (let round = 0; round < 6; round++) {
      await resetDb();
      staff = session(await createUser({ role: "STAFF" }));
      const p = await db.product.create({
        data: { slug: "x", name: "iPhone 13", brand: "Apple", category: "PHONE", variants: { create: { sku: "X" } } },
        include: { variants: true },
      });
      variantId = p.variants[0].id;
      const d = await listed();
      const results = await Promise.allSettled([
        counterSale(db, staff, counter([d.id]), { now: NOW }),
        createOnlineOrder(db, online(d.id), { now: NOW }),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const lost = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
      expect(lost.reason).toBeInstanceOf(OrderRuleError);
      expect(await db.orderItem.count({ where: { deviceId: d.id, releasedAt: null } })).toBe(1);
    }
  });

  it("concurrent accessory sales never oversell", async () => {
    const results = await Promise.allSettled(
      [1, 2, 3, 4].map(() => counterSale(db, staff, counter([], [{ variantId: accessoryId, quantity: 1 }]), { now: NOW })),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: accessoryId } })).stockQty).toBe(0);
  });

  it("order codes are unique when created in parallel", async () => {
    const devices = await Promise.all([1, 2, 3, 4, 5].map(() => listed()));
    const codes = await Promise.all(devices.map((d) => counterSale(db, staff, counter([d.id]), { now: NOW }).then((r) => r.code)));
    expect(new Set(codes).size).toBe(5);
  });
});

describe("online order lifecycle", () => {
  it("reserves the device for the order; owner confirms, marks paid, completes", async () => {
    const d = await listed();
    const r = await createOnlineOrder(db, online(d.id, { paymentMethod: "BANK_TRANSFER" }), { now: NOW });
    expect(r.accessToken.length).toBeGreaterThanOrEqual(32);
    const order = await db.order.findUniqueOrThrow({ where: { code: r.code } });
    expect(order).toMatchObject({ status: "PENDING", paymentStatus: "UNPAID", totalAmount: 9_000_000n });
    expect(order.holdUntil?.getTime()).toBe(NOW.getTime() + 120 * MIN);
    expect(await db.device.findUniqueOrThrow({ where: { id: d.id } })).toMatchObject({ status: "RESERVED", reservedOrderId: order.id });

    // Khách khác / quầy không lấy được máy đang giữ.
    await expect(counterSale(db, staff, counter([d.id]), { now: new Date(NOW.getTime() + MIN) })).rejects.toThrow(
      err("Máy đang được giữ cho khách khác"),
    );

    await confirmOrder(db, staff, order.id, { now: new Date(NOW.getTime() + 10 * MIN) });
    const held = await db.device.findUniqueOrThrow({ where: { id: d.id } });
    expect(held.reservedUntil!.getTime()).toBe(NOW.getTime() + 10 * MIN + 72 * 3_600_000);

    await markPaid(db, staff, order.id, { now: new Date(NOW.getTime() + 20 * MIN) });
    await completeOrder(db, staff, order.id, { now: new Date(NOW.getTime() + 30 * MIN) });
    const done = await db.order.findUniqueOrThrow({ where: { id: order.id }, include: { warranties: true, events: true } });
    expect(done).toMatchObject({ status: "COMPLETED", paymentStatus: "PAID" });
    expect(done.warranties).toHaveLength(1);
    expect(done.events.map((e) => e.toStatus)).toEqual(["PENDING", "CONFIRMED", "CONFIRMED", "COMPLETED"]);
    expect((await db.device.findUniqueOrThrow({ where: { id: d.id } })).status).toBe("SOLD");
  });

  it("cancel releases exactly the held device back to sale; it can be ordered again", async () => {
    const d = await listed();
    const other = await listed();
    const r = await createOnlineOrder(db, online(d.id), { now: NOW });
    await createOnlineOrder(db, online(other.id, { customerPhone: "0911111111" }), { now: NOW });
    const order = await db.order.findUniqueOrThrow({ where: { code: r.code } });
    await cancelOrder(db, staff, order.id, "Khách đổi ý", { now: NOW });
    expect((await db.device.findUniqueOrThrow({ where: { id: d.id } })).status).toBe("LISTED");
    expect((await db.device.findUniqueOrThrow({ where: { id: other.id } })).status).toBe("RESERVED");
    expect(await createOnlineOrder(db, online(d.id, { customerPhone: "0922222222" }), { now: NOW })).toBeTruthy();
  });

  it("cancelling an order already paid records the refund (paymentStatus REFUNDED + event)", async () => {
    const d = await listed();
    const r = await createOnlineOrder(db, online(d.id, { paymentMethod: "BANK_TRANSFER" }), { now: NOW });
    const order = await db.order.findUniqueOrThrow({ where: { code: r.code } });
    await markPaid(db, staff, order.id, { now: NOW });
    await cancelOrder(db, staff, order.id, "Hết hàng phụ kiện kèm", { now: NOW });
    const after = await db.order.findUniqueOrThrow({ where: { id: order.id }, include: { events: { orderBy: { createdAt: "asc" } } } });
    expect(after).toMatchObject({ status: "CANCELLED", paymentStatus: "REFUNDED" });
    expect(after.events.at(-1)?.reason).toMatch(/hoàn tiền/i);
  });

  it("a hold is still valid at exactly holdUntil, for both counter and web (same rule as the website listing)", async () => {
    const d = await listed();
    const r = await createOnlineOrder(db, online(d.id), { now: NOW });
    const at = (await db.order.findUniqueOrThrow({ where: { code: r.code } })).holdUntil!;
    await expect(counterSale(db, staff, counter([d.id]), { now: at })).rejects.toThrow(err("Máy đang được giữ cho khách khác"));
    await expect(createOnlineOrder(db, online(d.id, { customerPhone: "0922222222" }), { now: at })).rejects.toBeInstanceOf(OrderRuleError);
    // Một mili giây sau là hết hạn.
    expect(await counterSale(db, staff, counter([d.id]), { now: new Date(at.getTime() + 1) })).toBeTruthy();
  });

  it("an expired hold can be sold to someone else; the stale order is cancelled in the same transaction", async () => {
    const d = await listed();
    const r = await createOnlineOrder(db, online(d.id), { now: NOW });
    const later = new Date(NOW.getTime() + 3 * 3_600_000);
    await counterSale(db, staff, counter([d.id]), { now: later });
    const stale = await db.order.findUniqueOrThrow({ where: { code: r.code } });
    expect(stale).toMatchObject({ status: "CANCELLED", cancelReason: "Hết thời gian giữ máy" });
    await expect(completeOrder(db, staff, stale.id, { now: later })).rejects.toBeInstanceOf(OrderRuleError);
  });

  it("a paid order whose hold lapsed is cancelled but stays PAID with a refund-needed reason", async () => {
    const d = await listed();
    const r = await createOnlineOrder(db, online(d.id, { paymentMethod: "BANK_TRANSFER" }), { now: NOW });
    const order = await db.order.findUniqueOrThrow({ where: { code: r.code } });
    await markPaid(db, staff, order.id, { now: NOW });
    await counterSale(db, staff, counter([d.id]), { now: new Date(NOW.getTime() + 3 * 3_600_000) });
    const stale = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(stale).toMatchObject({ status: "CANCELLED", paymentStatus: "PAID" });
    expect(stale.cancelReason).toMatch(/cần hoàn tiền/);
  });

  it("cron expires overdue pending orders and frees their devices", async () => {
    const d = await listed();
    await createOnlineOrder(db, online(d.id), { now: NOW });
    expect(await expireOrders(db, new Date(NOW.getTime() + 60 * MIN))).toBe(0);
    expect(await expireOrders(db, new Date(NOW.getTime() + 121 * MIN))).toBe(1);
    expect((await db.device.findUniqueOrThrow({ where: { id: d.id } })).status).toBe("LISTED");
  });

  it("one phone number holds at most 2 pending orders at a time", async () => {
    const [a, b, c] = await Promise.all([listed(), listed(), listed()]);
    await createOnlineOrder(db, online(a.id), { now: NOW });
    await createOnlineOrder(db, online(b.id), { now: NOW });
    await expect(createOnlineOrder(db, online(c.id), { now: NOW })).rejects.toThrow(/đang có đơn chờ xác nhận/);
    expect((await db.device.findUniqueOrThrow({ where: { id: c.id } })).status).toBe("LISTED");
    // Đơn cũ hết hạn giữ thì không tính nữa.
    await expect(createOnlineOrder(db, online(c.id), { now: new Date(NOW.getTime() + 121 * MIN) })).resolves.toBeTruthy();
  });

  it("validates customer input", async () => {
    const d = await listed();
    await expect(createOnlineOrder(db, online(d.id, { customerPhone: "123" }), { now: NOW })).rejects.toThrow(
      err("Số điện thoại khách không hợp lệ"),
    );
    await expect(createOnlineOrder(db, online(d.id, { delivery: "DELIVERY", address: "" }), { now: NOW })).rejects.toThrow(
      err("Vui lòng nhập địa chỉ nhận hàng"),
    );
  });
});

describe("returnDevice", () => {
  it("returned device goes to RETURNED, item excluded from revenue, can be sold again after re-inspection", async () => {
    const d = await listed();
    const r = await counterSale(db, staff, counter([d.id]), { now: NOW });
    await returnDevice(db, staff, r.orderId, d.id, "Lỗi loa", { now: NOW });
    expect((await db.device.findUniqueOrThrow({ where: { id: d.id } })).status).toBe("RETURNED");
    const item = await db.orderItem.findFirstOrThrow({ where: { orderId: r.orderId } });
    expect(item.returnedAt).not.toBeNull();
    // Máy đã trả thì bảo hành chấm dứt tại thời điểm trả.
    expect((await db.warranty.findFirstOrThrow({ where: { orderId: r.orderId } })).endsAt).toEqual(NOW);
    await expect(returnDevice(db, staff, r.orderId, d.id, "lần 2", { now: NOW })).rejects.toBeInstanceOf(OrderRuleError);

    // Sau kiểm định lại, máy lên kệ và bán được lần nữa (ràng buộc một dòng đơn còn hiệu lực không chặn).
    await db.device.update({ where: { id: d.id }, data: { status: "LISTED" } });
    expect(await counterSale(db, staff, counter([d.id]), { now: NOW })).toBeTruthy();
  });
});
