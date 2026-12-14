import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createUser, resetDb, testDb as db, TEST_OWNER } from "../../../test/db";
import type { SessionUser } from "../auth/session";
import { ForbiddenError } from "../auth/permissions";
import { createProduct, getProduct } from "../catalog/products";
import { reserveDevice, transition } from "../devices/service";
import { stockSummary } from "../reports/queries";
import { countDevicesByTab, countPipeline, countStale, getDeviceDetail, getIdDocViewUrl, listDevices } from "./queries";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

const NOW = new Date("2026-11-14T08:00:00Z");
const DAY = 86_400_000;
const DOC = "id-docs/2026/11/abcdef0123456789abcdef01.webp";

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
  owner = asSession(await createUser({ role: "OWNER", name: "Chủ" }));
  staff = asSession(await createUser({ role: "STAFF", name: "NV" }));
  const p = await createProduct(db, TEST_OWNER, {
    name: "iPhone 13",
    brand: "Apple",
    category: "PHONE",
    firstVariant: { storage: "128GB", color: "Xanh", isSerialized: true, referencePrice: 7_500_000n, newPrice: null },
  });
  variantId = (await getProduct(db, p.productId))!.variants[0].id;
});

async function device(over: Record<string, unknown> = {}) {
  const acq = await db.acquisition.create({
    data: {
      type: "TRADE_IN",
      sellerName: "Nguyễn Văn A",
      sellerPhone: "0912345678",
      sellerIdDocKey: DOC,
      originPledged: true,
      sellerConsent: true,
      totalPrice: 9_000_000n,
      createdById: owner.id,
    },
  });
  return db.device.create({
    data: {
      variantId,
      imei: "490154203237518",
      condition: "USED",
      costPrice: 9_000_000n,
      listPrice: 11_000_000n,
      status: "LISTED",
      listedAt: new Date(NOW.getTime() - 12 * DAY),
      acquisitionId: acq.id,
      // Vào kho 12 ngày trước NOW (trigger mở vòng 1 theo createdAt); +1ms mỗi máy để giữ thứ tự tạo.
      createdAt: new Date(NOW.getTime() - 12 * DAY - 1000 + ++seq),
      events: { create: { toStatus: "INTAKE", actorId: owner.id, reason: "Nhập máy" } },
      ...over,
    },
  });
}
let seq = 0;

describe("listDevices", () => {
  it("never includes costPrice for STAFF, includes it for OWNER", async () => {
    await device();
    const forStaff = await listDevices(db, staff, { tab: "listed" }, NOW);
    expect(forStaff.total).toBe(1);
    expect("costPrice" in forStaff.items[0]).toBe(false);
    const forOwner = await listDevices(db, owner, { tab: "listed" }, NOW);
    expect(forOwner.items[0].costPrice).toBe(9_000_000n);
  });

  it("maps fields and inventory age", async () => {
    await device();
    const [item] = (await listDevices(db, owner, { tab: "listed" }, NOW)).items;
    expect(item).toMatchObject({
      imei: "490154203237518",
      productName: "iPhone 13",
      variantLabel: "128GB · Xanh",
      status: "LISTED",
      listPrice: 11_000_000n,
      ageDays: 12,
    });
  });

  it("treats an expired hold as listed, an active hold as reserved", async () => {
    await device({ status: "RESERVED", reservedUntil: new Date(NOW.getTime() - 1000) });
    expect((await listDevices(db, owner, { tab: "listed" }, NOW)).total).toBe(1);
    expect((await listDevices(db, owner, { tab: "reserved" }, NOW)).total).toBe(0);
    await db.device.updateMany({ data: { reservedUntil: new Date(NOW.getTime() + 60_000) } });
    expect((await listDevices(db, owner, { tab: "reserved" }, NOW)).total).toBe(1);
    expect((await listDevices(db, owner, { tab: "listed" }, NOW)).total).toBe(0);
  });

  it("puts INTAKE/INSPECTING/REFURBISHING/RETURNED under processing", async () => {
    await device({ status: "INTAKE", imei: "356938035643809" });
    await device({ status: "RETURNED" });
    expect((await listDevices(db, owner, { tab: "processing" }, NOW)).total).toBe(2);
  });

  it("step lọc nhóm con của Đang xử lý, khớp số của countPipeline; bị bỏ qua ở tab khác", async () => {
    await device({ status: "INTAKE", imei: "356938035643809" });
    await device({ status: "RETURNED" });
    await device({ status: "REFURBISHING", imei: "353918053915326" });
    const p = await countPipeline(db, NOW);
    const total = async (step: "intake" | "inspecting" | "refurbishing") =>
      (await listDevices(db, owner, { tab: "processing", step }, NOW)).total;
    expect([await total("intake"), await total("inspecting"), await total("refurbishing")]).toEqual([p.intake, p.inspecting, p.refurbishing]);
    expect([p.intake, p.inspecting, p.refurbishing]).toEqual([2, 0, 1]);
    expect((await listDevices(db, owner, { tab: "listed", step: "intake" }, NOW)).total).toBe(0);
  });

  it("searches by the last digits of IMEI or by model name", async () => {
    await device();
    expect((await listDevices(db, owner, { tab: "listed", q: "7518" }, NOW)).total).toBe(1);
    expect((await listDevices(db, owner, { tab: "listed", q: "iphone 13" }, NOW)).total).toBe(1);
    expect((await listDevices(db, owner, { tab: "listed", q: "galaxy" }, NOW)).total).toBe(0);
  });

  it("searches every status when no tab is given (quick search)", async () => {
    await device({ status: "SOLD" });
    await device({ status: "INTAKE", imei: "356938035643809" });
    expect((await listDevices(db, owner, { tab: "listed", q: "7518" }, NOW)).total).toBe(0);
    expect((await listDevices(db, owner, { q: "7518" }, NOW)).total).toBe(1);
    expect((await listDevices(db, owner, { q: "iphone 13" }, NOW)).total).toBe(2);
  });
});

describe("getDeviceDetail", () => {
  it("hides acquisition and cost from STAFF", async () => {
    const d = await device();
    const detail = await getDeviceDetail(db, staff, d.id, NOW);
    expect(detail).not.toBeNull();
    expect("acquisition" in detail!).toBe(false);
    expect("costPrice" in detail!).toBe(false);
    expect("cycles" in detail!).toBe(false);
    expect(detail!.events).toEqual([
      expect.objectContaining({ fromStatus: null, toStatus: "INTAKE", actorName: "Chủ", reason: "Nhập máy" }),
    ]);
  });

  it("shows acquisition to OWNER", async () => {
    const d = await device();
    const detail = await getDeviceDetail(db, owner, d.id, NOW);
    expect(detail?.acquisition).toMatchObject({
      type: "TRADE_IN",
      sellerName: "Nguyễn Văn A",
      sellerPhone: "0912345678",
      hasIdDoc: true,
      totalPrice: 9_000_000n,
    });
    expect(detail?.costPrice).toBe(9_000_000n);
  });

  it("lists every intake cycle with its own source, cost and extra costs to OWNER", async () => {
    const d = await device();
    const c1 = await db.deviceCycle.findFirstOrThrow({ where: { deviceId: d.id } });
    await db.deviceCost.create({ data: { deviceId: d.id, cycleId: c1.id, type: "REFURBISH", amount: 400_000n } });
    await db.deviceCycle.update({ where: { id: c1.id }, data: { endedAt: NOW } });
    await db.deviceCycle.create({ data: { deviceId: d.id, seq: 2, costPrice: 6_000_000n, startedAt: NOW } });

    const detail = await getDeviceDetail(db, owner, d.id, NOW);
    expect(detail?.cycles?.map((c) => [c.seq, c.costPrice, c.extraCosts, c.sellerName, c.endedAt === null])).toEqual([
      [2, 6_000_000n, 0n, null, true],
      [1, 9_000_000n, 400_000n, "Nguyễn Văn A", false],
    ]);
  });

  it("returns null for an unknown id", async () => {
    expect(await getDeviceDetail(db, owner, "khong-co", NOW)).toBeNull();
  });
});

describe("getIdDocViewUrl", () => {
  it("is forbidden for STAFF", async () => {
    const d = await device();
    await expect(getIdDocViewUrl(db, staff, d.id)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("returns null when there is no document", async () => {
    const d = await db.device.create({ data: { variantId, imei: "356938035643809", condition: "NEW", costPrice: 1n } });
    expect(await getIdDocViewUrl(db, owner, d.id)).toBeNull();
  });

  it("signs a view url for OWNER", async () => {
    const d = await device();
    expect(await getIdDocViewUrl(db, owner, d.id)).toContain(DOC);
  });
});

describe("countDevicesByTab", () => {
  it("counts each tab with the same rules as listDevices", async () => {
    await device({ status: "INTAKE", imei: "356938035643809" });
    await device({ status: "RESERVED", reservedUntil: new Date(NOW.getTime() - 1000) });
    expect(await countDevicesByTab(db, NOW)).toEqual({ processing: 1, listed: 1, reserved: 0, sold: 0, rejected: 0 });
  });
});

describe("countPipeline", () => {
  it("counts each step; RETURNED joins new intake, an expired hold counts as listed", async () => {
    await device({ status: "INTAKE", imei: "356938035643809" });
    await device({ status: "RETURNED", imei: null, serial: "SN-RET-1" });
    await device({ status: "INSPECTING", imei: null, serial: "SN-INS-1" });
    await device({ status: "RESERVED", reservedUntil: new Date(NOW.getTime() - 1000) });
    await device({ status: "RESERVED", imei: null, serial: "SN-RES-1", reservedUntil: new Date(NOW.getTime() + 60_000) });
    await device({ status: "SOLD", imei: null, serial: "SN-SOLD-1" });
    expect(await countPipeline(db, NOW)).toEqual({ intake: 2, inspecting: 1, refurbishing: 0, listed: 1, reserved: 1, sold: 1 });
  });
});

describe("countStale — một định nghĩa tuổi kho cho Tổng quan, Kho, Báo cáo", () => {
  const ago = (d: number) => new Date(NOW.getTime() - d * DAY);

  it("đếm máy còn trong kho có vòng hiện tại quá staleDays; trùng với stockSummary và cột tuổi kho", async () => {
    await device({ createdAt: ago(31) }); // đang bán, 31 ngày > 30 → tồn lâu
    await device({ imei: "356938035643809", createdAt: ago(30) }); // đúng 30 ngày → chưa
    await device({ imei: null, serial: "SN-OLD-INTAKE", status: "INTAKE", listedAt: null, createdAt: ago(40) }); // chưa kiểm định vẫn giam vốn
    await device({ imei: null, serial: "SN-OLD-SOLD", status: "SOLD", createdAt: ago(90) }); // đã bán: không tính
    expect(await countStale(db, 30, NOW)).toBe(2);
    expect((await stockSummary(db, owner, 30, NOW)).stale).toHaveLength(2);
    const ages = (await listDevices(db, owner, { tab: "listed" }, NOW)).items.map((d) => d.ageDays).sort();
    expect(ages).toEqual([30, 31]);
  });

  it("máy nằm kệ lâu, khách đặt giữ rồi hủy: tuổi kho không bị đặt lại", async () => {
    const d = await device({ createdAt: ago(60), listedAt: ago(59) });
    await reserveDevice(db, { deviceId: d.id, holdMinutes: 60, now: NOW });
    await transition(db, { deviceId: d.id, from: "RESERVED", to: "LISTED", reason: "Hủy đơn", now: NOW });
    const after = await db.device.findUniqueOrThrow({ where: { id: d.id } });
    expect(after.listedAt).toEqual(ago(59)); // website không đẩy máy lên đầu như hàng mới
    expect((await listDevices(db, owner, { tab: "listed" }, NOW)).items[0].ageDays).toBe(60);
    expect(await countStale(db, 30, NOW)).toBe(1);
  });
});
