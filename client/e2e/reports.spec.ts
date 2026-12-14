import { expect, test } from "@playwright/test";
import { createUser, login, resetDb, testDb } from "./helpers";

test.beforeEach(async () => {
  await resetDb();
  await createUser({ phone: "0900000001", role: "OWNER", name: "Chủ shop" });
  await createUser({ phone: "0911111111", role: "STAFF", name: "Nhân viên Lan" });
  const p = await testDb.product.create({
    data: { slug: "iphone-13", name: "iPhone 13", brand: "Apple", category: "PHONE", variants: { create: { sku: "IP13", storage: "128GB" } } },
    include: { variants: true },
  });
  const d = await testDb.device.create({
    data: { variantId: p.variants[0].id, imei: "490154203237518", condition: "USED", grade: "A", costPrice: 6_000_000n, listPrice: 9_000_000n, status: "SOLD" },
  });
  const cycle = await testDb.deviceCycle.findFirstOrThrow({ where: { deviceId: d.id } });
  const now = new Date();
  await testDb.order.create({
    data: {
      code: "DH99990001",
      channel: "COUNTER",
      status: "COMPLETED",
      paymentMethod: "CASH",
      paymentStatus: "PAID",
      customerName: "=Khách lạ",
      customerPhone: "0912345678",
      totalAmount: 9_000_000n,
      accessToken: "e2e-report-token-0001",
      completedAt: now,
      paidAt: now,
      items: { create: { deviceId: d.id, cycleId: cycle.id, unitPrice: 9_000_000n, quantity: 1 } },
    },
  });

  // Phụ kiện: lô đầu kỳ chưa có giá (còn 3) + lô nhập 60k đã bán 2 cái trong đơn trên → lãi phụ kiện 2 × (250k − 60k).
  const acc = await testDb.product.create({
    data: {
      slug: "cu-sac-20w",
      name: "Củ sạc 20W",
      brand: "OEM",
      category: "ACCESSORY",
      variants: { create: { sku: "SAC20", isSerialized: false, newPrice: 250_000n, stockQty: 6 } },
    },
    include: { variants: true },
  });
  const v = acc.variants[0].id;
  const day = 24 * 3600_000;
  await testDb.accessoryLot.create({
    data: { id: "e2e-opening-lot", variantId: v, receivedQty: 3, remainingQty: 3, isOpening: true, createdAt: new Date(now.getTime() - 2 * day) },
  });
  const lot = await testDb.accessoryLot.create({
    data: { variantId: v, receivedQty: 5, remainingQty: 3, unitCost: 60_000n, createdAt: new Date(now.getTime() - day) },
  });
  const order = await testDb.order.findUniqueOrThrow({ where: { code: "DH99990001" } });
  const item = await testDb.orderItem.create({ data: { orderId: order.id, variantId: v, unitPrice: 250_000n, quantity: 2 } });
  await testDb.accessoryLotUse.create({ data: { lotId: lot.id, quantity: 2, orderItemId: item.id } });
  await testDb.order.update({ where: { id: order.id }, data: { totalAmount: 9_500_000n } });
});

test("chủ shop xem báo cáo lãi tháng này và tải sổ doanh thu CSV", async ({ page }) => {
  await login(page, "0900000001");
  await page.goto("/admin/bao-cao");
  await expect(page.getByRole("heading", { name: "Báo cáo", level: 1 })).toBeVisible();
  const month = page.getByRole("region", { name: /^Tháng/ });
  // Lãi gộp = lãi máy 3.000.000 + lãi phụ kiện 380.000.
  await expect(month.getByText("Lãi gộp", { exact: true }).locator("..")).toContainText("3.380.000");
  await expect(month.getByText("Phụ kiện", { exact: true }).locator("..")).toContainText("Lãi 380.000");
  await expect(month.getByRole("status")).toContainText("1 lô phụ kiện tồn đầu kỳ chưa nhập giá vốn");
  await expect(page.getByRole("list", { name: "Máy đã bán trong tháng" })).toContainText("DH99990001");

  const href = await page.getByRole("link", { name: /Sổ doanh thu .* \(CSV\)/ }).getAttribute("href");
  const res = await page.request.get(href!);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("text/csv");
  expect(res.headers()["content-disposition"]).toContain("attachment");
  const body = await res.text();
  expect(body.charCodeAt(0)).toBe(0xfeff);
  expect(body).toContain("DH99990001");
  // Tên khách bắt đầu bằng "=" bị vô hiệu hóa công thức.
  expect(body).toContain("'=Khách lạ");
});

test("nhập giá cho lô tồn đầu kỳ ở Catalog → báo cáo hết cảnh báo", async ({ page }) => {
  await login(page, "0900000001");
  await page.goto("/admin/bao-cao");
  await page.getByRole("link", { name: "Nhập giá ở Catalog" }).click();
  await page.getByRole("link", { name: /Củ sạc 20W/ }).first().click();
  const lots = page.getByRole("list", { name: "Lô nhập còn hàng" });
  await expect(lots).toContainText("Tồn đầu kỳ");
  await expect(lots).toContainText("Chưa có giá vốn");
  const form = lots.getByRole("form", { name: "Nhập giá vốn tồn đầu kỳ" });
  await form.getByLabel("Giá vốn mỗi cái").fill("50k");
  await form.getByRole("button", { name: "Lưu giá vốn" }).click();
  await expect(lots).toContainText("50.000 ₫/cái");
  await expect(lots.getByRole("form")).toHaveCount(0);

  await page.goto("/admin/bao-cao");
  await expect(page.getByRole("heading", { name: "Báo cáo", level: 1 })).toBeVisible();
  await expect(page.getByText(/tồn đầu kỳ chưa nhập giá vốn/)).toHaveCount(0);
  // Vốn phụ kiện trong kho = 3 × 50k + 3 × 60k.
  await expect(page.getByText("Vốn phụ kiện trong kho").locator("..")).toContainText("330.000");
});

test("máy bán tháng trước, khách trả tháng này: trừ ở tháng này, CSV có dòng âm \"Trả hàng\"", async ({ page }) => {
  // Bán 45 ngày trước (luôn thuộc tháng trước hoặc sớm hơn, vẫn trong 12 tháng), khách trả hôm nay.
  const variant = await testDb.productVariant.findFirstOrThrow({ where: { sku: "IP13" } });
  const d = await testDb.device.create({
    data: { variantId: variant.id, imei: "356938035643809", condition: "USED", grade: "B", costPrice: 5_000_000n, listPrice: 7_000_000n, status: "RETURNED" },
  });
  const cycle = await testDb.deviceCycle.findFirstOrThrow({ where: { deviceId: d.id } });
  const now = new Date();
  const soldAt = new Date(now.getTime() - 45 * 24 * 3600_000);
  await testDb.order.create({
    data: {
      code: "DH99990002",
      channel: "COUNTER",
      status: "COMPLETED",
      paymentMethod: "CASH",
      paymentStatus: "PAID",
      customerName: "Khách trả",
      customerPhone: "0912345679",
      totalAmount: 7_000_000n,
      accessToken: "e2e-report-token-0002",
      completedAt: soldAt,
      paidAt: soldAt,
      items: { create: { deviceId: d.id, cycleId: cycle.id, unitPrice: 7_000_000n, quantity: 1, releasedAt: now, returnedAt: now } },
    },
  });

  await login(page, "0900000001");
  await page.goto("/admin/bao-cao");
  const month = page.getByRole("region", { name: /^Tháng/ });
  await expect(month.getByText("Doanh thu máy", { exact: true }).locator("..")).toContainText("Đã trừ 1 máy khách trả (−7.000.000");
  // Lãi gộp = 3.000.000 + 380.000 − lãi của lần bán bị đảo (7tr − 5tr).
  await expect(month.getByText("Lãi gộp", { exact: true }).locator("..")).toContainText("1.380.000");
  await expect(page.getByRole("list", { name: "Máy khách trả trong tháng" })).toContainText("DH99990002");

  const href = await page.getByRole("link", { name: /Sổ doanh thu .* \(CSV\)/ }).getAttribute("href");
  const body = await (await page.request.get(href!)).text();
  const line = body.split("\r\n").find((l) => l.includes("DH99990002"));
  expect(line).toContain(",Trả hàng,");
  expect(line).toContain(",-1,7000000,-7000000,");
});

test("nhân viên không vào được báo cáo và không tải được CSV", async ({ page }) => {
  await login(page, "0911111111");
  await page.goto("/admin/bao-cao");
  await expect(page.getByRole("heading", { name: "Không tìm thấy trang" })).toBeVisible();
  const res = await page.request.get("/admin/bao-cao/so-doanh-thu?tu=2026-12&den=2026-12");
  expect(res.status()).toBe(404);
});
