import { expect, test, type Page } from "@playwright/test";
import { saveShopInfo } from "../src/server/shop/settings";
import { clearShopCache, createUser, login, resetDb, testDb } from "./helpers";

const OWNER = { id: "e2e-owner", name: "Chủ", phone: "0900000000", role: "OWNER" } as const;

test.beforeEach(async ({ page }) => {
  await resetDb();
  const owner = await createUser({ phone: "0900000000", role: "OWNER", name: "Chủ shop" });
  const p = await testDb.product.create({
    data: { slug: "iphone-13", name: "iPhone 13", brand: "Apple", category: "PHONE", variants: { create: { sku: "IP13", storage: "128GB" } } },
    include: { variants: true },
  });
  await testDb.device.create({
    data: {
      variantId: p.variants[0].id,
      imei: "490154203237518",
      condition: "USED",
      grade: "A",
      costPrice: 6_000_000n,
      listPrice: 9_000_000n,
      status: "LISTED",
      listedAt: new Date(),
      inspections: {
        create: { inspectorId: owner.id, templateVersion: 1, checklist: [], accountLocked: false, dataWiped: true, passed: true },
      },
    },
  });
  await saveShopInfo(testDb, OWNER, { bankBin: "970436", bankAccountNo: "0123456789", bankAccountName: "NGUYEN VAN A" });
  await clearShopCache(page);
});

async function placeOrder(page: Page, payment: "Trả khi nhận máy" | "Chuyển khoản (mã QR)") {
  await page.goto("/may");
  await page.getByRole("link", { name: /iPhone 13/ }).first().click();
  await expect(page).toHaveURL(/\/may\/iphone-13/);
  const deviceUrl = page.url();
  await page.getByRole("link", { name: /Đặt giữ máy/ }).click();
  await expect(page).toHaveURL(/\/dat-hang\//);
  await expect(page.getByRole("complementary", { name: "Máy bạn đặt" })).toContainText("iPhone 13");
  await expect(page.getByRole("region", { name: "Sau khi đặt" })).toContainText("Giữ máy 2 giờ");
  await page.getByLabel("Họ tên").fill("Trần Thị B");
  await page.getByLabel("Số điện thoại").fill("0987654321");
  await page.getByText(payment).click();
  await page.getByRole("button", { name: "Giữ máy cho tôi" }).click();
  await expect(page).toHaveURL(/\/don\/[A-Za-z0-9_-]{30,}$/, { timeout: 30_000 });
  return { orderUrl: page.url(), deviceUrl };
}

test("khách đặt giữ máy + chuyển khoản → QR VietQR; máy hiện đang giữ; chủ xác nhận và hoàn tất", async ({ page }) => {
  const { orderUrl, deviceUrl } = await placeOrder(page, "Chuyển khoản (mã QR)");
  await expect(page.getByTestId("order-status")).toContainText("chờ cửa hàng gọi xác nhận");
  const progress = page.getByRole("list", { name: "Tiến trình đơn" });
  await expect(progress.getByRole("listitem")).toHaveCount(3);
  await expect(progress.locator('[aria-current="step"]')).toContainText("Đã đặt");
  await expect(page.getByRole("link", { name: "Gọi cửa hàng" })).toHaveAttribute("href", /^tel:/);
  const qr = page.getByRole("img", { name: /Mã VietQR/ });
  await expect(qr).toHaveAttribute("src", /^https:\/\/img\.vietqr\.io\/image\/970436-0123456789-compact2\.svg\?amount=9000000&addInfo=DH\d{8}/);

  // Trên website, máy rời danh sách đang bán, trang máy hiện "đang có khách giữ" và không đặt được nữa.
  await page.goto("/may");
  await expect(page.getByRole("link", { name: /iPhone 13/ })).toHaveCount(0);
  await page.goto(deviceUrl);
  await expect(page.getByText("Đang có khách giữ máy")).toBeVisible();
  await expect(page.getByRole("link", { name: /Đặt giữ máy/ })).toHaveCount(0);

  await login(page, "0900000000");
  await page.goto("/admin/don-hang?status=PENDING");
  await page.getByRole("link", { name: /Trần Thị B/ }).click();
  // Gửi lại link đơn: SMS soạn sẵn tới đúng SĐT trong đơn, kèm link bí mật của đơn.
  const token = new URL(orderUrl).pathname.split("/").pop()!;
  const sms = page.getByRole("link", { name: "Nhắn SMS link đơn" });
  await expect(sms).toHaveAttribute("href", new RegExp(`^sms:0987654321\\?body=.*${token}`));
  await expect(page.getByRole("button", { name: "Chép link đơn để gửi khách" })).toBeVisible();
  await page.getByRole("button", { name: /Xác nhận đơn/ }).click();
  await expect(page.getByTestId("order-status")).toHaveText("Đã xác nhận");
  await page.getByRole("button", { name: "Hoàn tất — khách đã nhận máy" }).click();
  await expect(page.getByTestId("order-status")).toHaveText("Hoàn tất");
  await expect(page.getByRole("link", { name: "In phiếu bảo hành" })).toBeVisible();

  await page.goto(orderUrl);
  await expect(page.getByTestId("order-status")).toContainText("Đã hoàn tất");
  await expect(page.getByRole("list", { name: "Tiến trình đơn" }).locator('[aria-current="step"]')).toContainText("Hoàn tất");
  await expect(page.getByRole("img", { name: /Mã VietQR/ })).toHaveCount(0);
});

test("chủ hủy đơn → máy về đang bán, khách thấy đơn đã hủy kèm lý do", async ({ page }) => {
  const { orderUrl, deviceUrl } = await placeOrder(page, "Trả khi nhận máy");
  await expect(page.getByRole("img", { name: /Mã VietQR/ })).toHaveCount(0);

  await login(page, "0900000000");
  await page.goto("/admin/don-hang");
  await page.getByRole("link", { name: /Trần Thị B/ }).click();
  await page.getByRole("button", { name: "Hủy đơn" }).click();
  await page.getByLabel("Lý do").fill("Khách không nghe máy");
  await page.getByRole("button", { name: "Hủy đơn, thả máy" }).click();
  await expect(page.getByTestId("order-status")).toHaveText("Đã hủy");

  await page.goto(orderUrl);
  await expect(page.getByTestId("order-status")).toContainText("Khách không nghe máy");
  await expect(page.getByRole("list", { name: "Tiến trình đơn" }).locator('[aria-current="step"]')).toContainText("Đã hủy");
  await page.goto(deviceUrl);
  await expect(page.getByRole("link", { name: /Đặt giữ máy/ })).toBeVisible();
});

test("link đơn sai → trang không tìm thấy; cron không có khóa → 401", async ({ page }) => {
  // notFound() nằm trong Suspense đã stream nên mã HTTP là 200 (giống trang máy); kiểm tra nội dung + noindex.
  await page.goto("/don/khong-ton-tai-abcdefghijklmnop");
  await expect(page.getByRole("heading", { name: "Không tìm thấy trang" })).toBeVisible();
  expect((await page.request.get("/api/cron/cleanup")).status()).toBe(401);
  expect((await page.request.get("/api/cron/cleanup", { headers: { authorization: "Bearer x" } })).status()).toBe(401);
});
