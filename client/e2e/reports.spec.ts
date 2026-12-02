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
});

test("chủ shop xem báo cáo lãi tháng này và tải sổ doanh thu CSV", async ({ page }) => {
  await login(page, "0900000001");
  await page.goto("/admin/bao-cao");
  await expect(page.getByRole("heading", { name: "Báo cáo", level: 1 })).toBeVisible();
  await expect(page.getByText("Lãi gộp máy").locator("..")).toContainText("3.000.000");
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

test("nhân viên không vào được báo cáo và không tải được CSV", async ({ page }) => {
  await login(page, "0911111111");
  await page.goto("/admin/bao-cao");
  await expect(page.getByRole("heading", { name: "Không tìm thấy trang" })).toBeVisible();
  const res = await page.request.get("/admin/bao-cao/so-doanh-thu?tu=2026-12&den=2026-12");
  expect(res.status()).toBe(404);
});
