import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createUser, resetDb, testDb as db } from "../../../test/db";
import type { SessionUser } from "../auth/session";
import { counterSale, createOnlineOrder, returnDevice } from "./service";
import { countOrdersByStatus, findSellableDevice, getOrder, getPublicOrder, listOrders, listWarrantiesByPhone } from "./queries";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

const NOW = new Date("2026-12-03T03:00:00Z");
let owner: SessionUser;
let staff: SessionUser;
let variantId: string;

const asSession = (u: { id: string; name: string; phone: string; role: "OWNER" | "STAFF" }): SessionUser => ({
  id: u.id,
  name: u.name,
  phone: u.phone,
  role: u.role,
});

beforeEach(async () => {
  owner = asSession(await createUser({ role: "OWNER" }));
  staff = asSession(await createUser({ role: "STAFF" }));
  const p = await db.product.create({
    data: { slug: "ip13", name: "iPhone 13", brand: "Apple", category: "PHONE", variants: { create: { sku: "IP13", storage: "128GB" } } },
    include: { variants: true },
  });
  variantId = p.variants[0].id;
});

async function listed(imei: string, over: Record<string, unknown> = {}) {
  const d = await db.device.create({
    data: { variantId, imei, condition: "USED", grade: "A", costPrice: 6_000_000n, listPrice: 9_000_000n, status: "LISTED", ...over },
  });
  const cycle = await db.deviceCycle.findFirstOrThrow({ where: { deviceId: d.id } });
  await db.deviceCost.create({ data: { deviceId: d.id, cycleId: cycle.id, type: "REFURBISH", amount: 500_000n } });
  return d;
}

const sale = (deviceIds: string[]) => ({
  customerName: "Nguyễn Văn A",
  customerPhone: "0912345678",
  paymentMethod: "CASH" as const,
  deviceIds,
  accessories: [],
});

describe("getOrder", () => {
  it("owner sees cost and profit of the sold cycle; staff gets no cost keys at all", async () => {
    const d = await listed("490154203237518");
    const { orderId } = await counterSale(db, staff, sale([d.id]), { now: NOW });

    const forOwner = await getOrder(db, owner, orderId);
    expect(forOwner?.lines[0]).toMatchObject({ kind: "device", imei: "490154203237518", cost: 6_500_000n, profit: 2_500_000n });
    expect(forOwner?.profit).toBe(2_500_000n);
    expect(forOwner?.warranties).toHaveLength(1);

    const forStaff = await getOrder(db, staff, orderId);
    expect(forStaff?.lines[0]).not.toHaveProperty("cost");
    expect(forStaff?.lines[0]).not.toHaveProperty("profit");
    expect(forStaff).not.toHaveProperty("profit");
    expect(JSON.stringify(forStaff, (_, v) => (typeof v === "bigint" ? String(v) : v))).not.toContain("6000000");
  });
});

describe("listOrders", () => {
  it("filters by status/channel and searches by code, phone and name", async () => {
    const a = await listed("490154203237518");
    const b = await listed("490154203237526");
    const sold = await counterSale(db, staff, sale([a.id]), { now: NOW });
    await createOnlineOrder(
      db,
      { deviceId: b.id, customerName: "Trần Thị B", customerPhone: "0987654321", delivery: "PICKUP", paymentMethod: "COD" },
      { now: NOW },
    );

    expect((await listOrders(db, staff, {})).total).toBe(2);
    expect((await listOrders(db, staff, { status: "PENDING" })).items.map((o) => o.customerName)).toEqual(["Trần Thị B"]);
    expect((await listOrders(db, staff, { channel: "COUNTER" })).items[0].code).toBe(sold.code);
    expect((await listOrders(db, staff, { q: sold.code.toLowerCase() })).total).toBe(1);
    expect((await listOrders(db, staff, { q: "0987 654 321" })).total).toBe(1);
    expect((await listOrders(db, staff, { q: "trần" })).total).toBe(1);
  });
});

describe("countOrdersByStatus", () => {
  it("đếm theo trạng thái; đơn chờ quá hạn giữ tách riêng, không tính là việc cần gọi khách", async () => {
    const a = await listed("490154203237518");
    const b = await listed("490154203237526");
    const c = await listed("490154203237534");
    await counterSale(db, staff, sale([a.id]), { now: NOW });
    const online = (deviceId: string, customerPhone: string) => ({
      deviceId, customerName: "Khách", customerPhone, delivery: "PICKUP" as const, paymentMethod: "COD" as const,
    });
    await createOnlineOrder(db, online(b.id, "0987654321"), { now: new Date(NOW.getTime() - 5 * 3_600_000) }); // giữ 2h → quá hạn
    await createOnlineOrder(db, online(c.id, "0987654322"), { now: NOW }); // còn hạn

    const r = await countOrdersByStatus(db, staff, NOW);
    expect(r.byStatus).toEqual({ PENDING: 2, CONFIRMED: 0, COMPLETED: 1, CANCELLED: 0 });
    expect(r.all).toBe(3);
    expect(r.pendingActive).toBe(1);
    expect(r.pendingExpired).toBe(1);
  });
});

describe("getPublicOrder", () => {
  it("returns a minimal DTO by token only; junk tokens never hit a match", async () => {
    const d = await listed("490154203237518");
    const r = await createOnlineOrder(
      db,
      { deviceId: d.id, customerName: "Khách", customerPhone: "0987654321", delivery: "PICKUP", paymentMethod: "BANK_TRANSFER" },
      { now: NOW },
    );
    const pub = await getPublicOrder(db, r.accessToken);
    expect(pub).toMatchObject({ code: r.code, status: "PENDING", delivery: "PICKUP", totalAmount: 9_000_000n });
    expect(Object.keys(pub!)).not.toContain("id");
    expect(JSON.stringify(pub, (_, v) => (typeof v === "bigint" ? String(v) : v))).not.toContain("490154203237518");
    expect(pub?.lines[0].photoUrl).toBeNull(); // máy chưa có biên bản kèm ảnh
    expect(await getPublicOrder(db, "x")).toBeNull();
    expect(await getPublicOrder(db, r.accessToken.slice(0, -1) + "A")).toBeNull();
  });

  it("shows the first photo of the report snapshotted at order time (480px when available)", async () => {
    const d = await listed("490154203237518");
    const key = `devices/2026/11/${"a".repeat(24)}.webp`;
    await db.inspectionReport.create({
      data: { deviceId: d.id, inspectorId: staff.id, templateVersion: 1, checklist: [], photoKeys: [key], hasThumbs: true, accountLocked: false, dataWiped: true, passed: true },
    });
    const r = await createOnlineOrder(
      db,
      { deviceId: d.id, customerName: "Khách", customerPhone: "0987654321", delivery: "PICKUP", paymentMethod: "COD" },
      { now: NOW },
    );
    const pub = await getPublicOrder(db, r.accessToken);
    expect(pub?.lines[0].photoUrl).toMatch(/\/devices\/2026\/11\/a{24}_480\.webp$/);
  });
});

describe("findSellableDevice", () => {
  it("finds a listed device by scanned IMEI; explains why others cannot be sold", async () => {
    const d = await listed("490154203237518");
    expect(await findSellableDevice(db, staff, "IMEI 490154203237518", NOW)).toMatchObject({
      device: { id: d.id, listPrice: 9_000_000n, name: "iPhone 13" },
    });
    await listed("490154203237526", { status: "INSPECTING", listPrice: null });
    expect(await findSellableDevice(db, staff, "490154203237526", NOW)).toEqual({ error: "Máy chưa lên kệ (chưa kiểm định xong)" });
    expect(await findSellableDevice(db, staff, "353456789012348", NOW)).toEqual({ error: "Không tìm thấy máy trong kho" });

    await counterSale(db, staff, sale([d.id]), { now: NOW });
    expect(await findSellableDevice(db, staff, "490154203237518", NOW)).toEqual({ error: "Máy này đã bán" });
  });
});

describe("listWarrantiesByPhone", () => {
  it("tra theo SĐT (nhập kiểu nào cũng được): còn hạn xếp trước, máy đã trả hết bảo hành; SĐT sai → null", async () => {
    const a = await listed("490154203237518");
    const b = await listed("490154203237526");
    const c = await listed("490154203237534");
    const first = await counterSale(db, staff, sale([b.id]), { now: NOW });
    const second = await counterSale(db, staff, sale([a.id]), { now: new Date(NOW.getTime() + 60_000) });
    await counterSale(db, staff, { ...sale([c.id]), customerPhone: "0987654321" }, { now: NOW });
    const later = new Date(NOW.getTime() + 86_400_000);
    await returnDevice(db, owner, first.orderId, b.id, "Khách đổi ý", { now: later });

    const items = await listWarrantiesByPhone(db, staff, "+84 912 345 678", later);
    expect(items?.map((w) => [w.imei, w.orderCode, w.active, w.returned])).toEqual([
      ["490154203237518", second.code, true, false],
      ["490154203237526", first.code, false, true],
    ]);
    expect(items?.[0]).toMatchObject({ productName: "iPhone 13", customerName: "Nguyễn Văn A" });

    const expired = await listWarrantiesByPhone(db, staff, "0912345678", new Date(NOW.getTime() + 5 * 365 * 86_400_000));
    expect(expired?.every((w) => !w.active)).toBe(true);
    expect(await listWarrantiesByPhone(db, staff, "iphone", later)).toBeNull();
    expect(await listWarrantiesByPhone(db, staff, "0900000000", later)).toEqual([]);
  });
});
