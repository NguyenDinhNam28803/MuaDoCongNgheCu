import { expect, test } from "@playwright/test";
import { createUser, login, resetDb, testDb } from "./helpers";

const IMEI = "490154203237518";
const HOUR = 3_600_000;

test.beforeEach(async () => {
  await resetDb();
  await createUser({ phone: "0900000000", role: "OWNER", name: "Chủ shop" });
  await createUser({ phone: "0911111111", role: "STAFF", name: "Nhân viên A" });
  const iphone = await testDb.product.create({
    data: { slug: "iphone-13", name: "iPhone 13", brand: "Apple", category: "PHONE", variants: { create: { sku: "IP13", storage: "128GB" } } },
    include: { variants: true },
  });
  const sold = await testDb.device.create({
    data: {
      variantId: iphone.variants[0].id,
      imei: IMEI,
      condition: "USED",
      grade: "A",
      costPrice: 6_120_000n,
      listPrice: 9_000_000n,
      status: "SOLD",
      soldAt: new Date(),
    },
  });
  const counter = await testDb.order.create({
    data: {
      code: "DH26120007",
      accessToken: "tok-quay",
      channel: "COUNTER",
      status: "COMPLETED",
      paymentStatus: "PAID",
      paymentMethod: "CASH",
      customerName: "Trần Thị Bình",
      customerPhone: "0987654321",
      totalAmount: 9_000_000n,
      completedAt: new Date(),
      items: { create: { deviceId: sold.id, unitPrice: 9_000_000n } },
    },
  });
  await testDb.warranty.create({
    data: { deviceId: sold.id, orderId: counter.id, customerPhone: "0987654321", startsAt: new Date(), endsAt: new Date(Date.now() + 90 * 24 * HOUR) },
  });
  // Một đơn website còn hạn giữ, một đơn đã quá hạn (cron chưa chạy).
  const online = (code: string, holdUntil: Date) =>
    testDb.order.create({
      data: {
        code,
        accessToken: `tok-${code}`,
        channel: "ONLINE",
        status: "PENDING",
        paymentMethod: "COD",
        customerName: "Khách web",
        customerPhone: "0977000111",
        totalAmount: 1_000_000n,
        holdUntil,
      },
    });
  await online("DH26120008", new Date(Date.now() + HOUR));
  await online("DH26120009", new Date(Date.now() - HOUR));
});

test("điện thoại: nút tìm ở header → tìm máy đã bán theo IMEI, mã đơn, SĐT", async ({ page }) => {
  await login(page, "0900000000");
  await page.getByRole("banner").getByRole("link", { name: "Tìm nhanh" }).click();
  await expect(page).toHaveURL(/\/admin\/tim$/);

  const search = async (q: string) => {
    await page.getByLabel("Từ khóa").fill(q);
    await page.getByRole("button", { name: "Tìm", exact: true }).click();
    await expect(page.getByRole("heading", { name: `Kết quả cho “${q}”` })).toBeVisible();
  };

  await search("7518"); // 4 số cuối IMEI
  await expect(page.getByRole("list", { name: "Máy tìm thấy" })).toContainText("iPhone 13");
  await expect(page.getByRole("list", { name: "Máy tìm thấy" })).toContainText("Đã bán");

  await search("DH26120007");
  await expect(page.getByRole("list", { name: "Đơn tìm thấy" })).toContainText("Trần Thị Bình");

  await search("0987 654 321");
  await expect(page.getByRole("list", { name: "Đơn tìm thấy" })).toContainText("DH26120007");
  // Gõ SĐT → tra luôn bảo hành.
  const warranty = page.getByRole("list", { name: "Bảo hành tìm thấy" });
  await expect(warranty).toContainText("iPhone 13");
  await expect(warranty).toContainText("Còn bảo hành");

  await search("DH26120007");
  await expect(page.getByRole("list", { name: "Bảo hành tìm thấy" })).toHaveCount(0);
});

test("nhân viên tìm được máy nhưng không thấy giá vốn", async ({ page }) => {
  await login(page, "0911111111");
  await page.goto(`/admin/tim?q=${IMEI}`);
  await expect(page.getByRole("list", { name: "Máy tìm thấy" })).toContainText("iPhone 13");
  await expect(page.getByRole("main")).not.toContainText("6.120.000");
});

test("số đơn chờ chỉ gồm đơn còn hạn giữ; điện thoại thấy số ở nút Thêm", async ({ page }) => {
  await login(page, "0900000000");
  await expect(page.getByRole("link", { name: /Đơn chờ xác nhận/ })).toContainText("1");
  await expect(page.getByText("1 đơn website chờ xác nhận")).toBeVisible();
  await expect(page.getByText("1 đơn website đã quá hạn giữ máy")).toBeVisible();

  const more = page.getByRole("navigation", { name: "Điều hướng chính" }).getByRole("button", { name: /Thêm/ });
  await expect(more).toContainText("1");
  await more.click();
  await expect(page.getByRole("dialog").getByRole("link", { name: /Đơn hàng/ })).toContainText("1");

  await page.getByRole("dialog").getByRole("link", { name: /Đơn hàng/ }).click();
  await expect(page).toHaveURL(/\/admin\/don-hang$/);
  await expect(page.getByText("1 đơn chờ xác nhận.")).toBeVisible();
  await expect(page.getByText("Quá hạn giữ", { exact: true })).toBeVisible();
});
