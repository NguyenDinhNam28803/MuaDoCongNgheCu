import { expect, test } from "@playwright/test";
import { clearShopCache, createUser, login, resetDb, testDb } from "./helpers";

const IMEI = "490154203237518";
let deviceId: string;

test.beforeEach(async ({ page }) => {
  await resetDb();
  const staff = await createUser({ phone: "0911111111", role: "STAFF", name: "Nhân viên Lan" });
  const iphone = await testDb.product.create({
    data: { slug: "iphone-13", name: "iPhone 13", brand: "Apple", category: "PHONE", variants: { create: { sku: "IP13", storage: "128GB" } } },
    include: { variants: true },
  });
  await testDb.product.create({
    data: {
      slug: "cu-sac",
      name: "Củ sạc 20W",
      brand: "OEM",
      category: "ACCESSORY",
      variants: {
        create: {
          sku: "SAC20",
          isSerialized: false,
          newPrice: 250_000n,
          stockQty: 5,
          lots: { create: { receivedQty: 5, remainingQty: 5, unitCost: 100_000n } },
        },
      },
    },
  });
  const d = await testDb.device.create({
    data: {
      variantId: iphone.variants[0].id,
      imei: IMEI,
      condition: "USED",
      grade: "A",
      costPrice: 6_000_000n,
      listPrice: 9_000_000n,
      status: "LISTED",
      listedAt: new Date(),
      inspections: {
        create: { inspectorId: staff.id, templateVersion: 1, checklist: [], accountLocked: false, dataWiped: true, passed: true },
      },
    },
  });
  deviceId = d.id;
  await clearShopCache(page);
});

test("bán tại quầy: quét IMEI + phụ kiện → đơn hoàn tất, máy biến khỏi website, in phiếu, trả máy", async ({ page }) => {
  await page.goto("/may");
  await expect(page.getByRole("link", { name: /iPhone 13/ })).toBeVisible();

  await login(page, "0911111111");
  await page.goto("/admin/ban-hang");
  await page.getByLabel("Quét hoặc gõ IMEI / serial").fill(IMEI);
  await page.getByRole("button", { name: "Thêm máy" }).click();
  await expect(page.getByRole("list", { name: "Máy trong đơn" })).toContainText("iPhone 13");

  await page.getByLabel("Thêm phụ kiện").fill("cu sac");
  await page.getByRole("button", { name: /Củ sạc 20W/ }).click();
  await page.getByRole("button", { name: "Thêm một" }).click();
  await expect(page.getByTestId("sale-total")).toHaveText(/9\.500\.000/);

  // Thiếu SĐT: báo lỗi, tên khách và hàng đã chọn vẫn còn.
  await page.getByLabel("Tên khách").fill("Nguyễn Văn A");
  await page.getByLabel("Số điện thoại (tra bảo hành)").fill("12");
  await page.getByRole("button", { name: "Bán & in phiếu" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Số điện thoại" })).toBeVisible();
  await expect(page.getByLabel("Tên khách")).toHaveValue("Nguyễn Văn A");
  await expect(page.getByTestId("sale-total")).toHaveText(/9\.500\.000/);

  await page.getByLabel("Số điện thoại (tra bảo hành)").fill("0912345678");
  await page.getByRole("button", { name: "Bán & in phiếu" }).click();
  await expect(page).toHaveURL(/\/admin\/don-hang\/[a-z0-9]+$/, { timeout: 30_000 });
  await expect(page.getByTestId("order-status")).toHaveText("Hoàn tất");
  expect((await testDb.productVariant.findFirstOrThrow({ where: { sku: "SAC20" } })).stockQty).toBe(3);
  // Phụ kiện lấy từ lô (FIFO): lô còn 3, có lượt dùng 2 cái gắn dòng đơn → báo cáo tính được giá vốn.
  const lot = await testDb.accessoryLot.findFirstOrThrow({ where: { variant: { sku: "SAC20" } }, include: { uses: true } });
  expect(lot.remainingQty).toBe(3);
  expect(lot.uses.map((u) => u.quantity)).toEqual([2]);

  // Máy đã bán không còn trên website.
  const orderUrl = page.url();
  await page.goto("/may");
  await expect(page.getByRole("link", { name: /iPhone 13/ })).toHaveCount(0);

  await page.goto(orderUrl);
  await page.getByRole("link", { name: "In phiếu bảo hành" }).click();
  await expect(page.getByText("Phiếu bán hàng & bảo hành")).toBeVisible();
  await expect(page.getByText(`IMEI ${IMEI}`)).toBeVisible();
  await expect(page.getByText(/Bảo hành: .* → /)).toBeVisible();

  await page.goto(orderUrl);
  await page.getByRole("button", { name: "Trả máy" }).click();
  await page.getByLabel("Lý do").fill("Loa rè trong 7 ngày");
  await page.getByRole("button", { name: "Nhận lại máy" }).click();
  await expect(page.getByText(/Khách đã trả máy/)).toBeVisible();
  expect((await testDb.device.findUniqueOrThrow({ where: { id: deviceId } })).status).toBe("RETURNED");

  // Máy trả về nằm trong hàng chờ xử lý (phải kiểm định lại).
  await page.goto("/admin/kho?tab=processing");
  await expect(page.getByRole("link", { name: /iPhone 13/ })).toBeVisible();
});

test("quét máy chưa lên kệ báo lỗi rõ ràng", async ({ page }) => {
  await testDb.device.update({ where: { id: deviceId }, data: { status: "INSPECTING" } });
  await login(page, "0911111111");
  await page.goto("/admin/ban-hang");
  await page.getByLabel("Quét hoặc gõ IMEI / serial").fill(IMEI);
  await page.getByRole("button", { name: "Thêm máy" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Máy chưa lên kệ" })).toHaveText("Máy chưa lên kệ (chưa kiểm định xong)");
  await expect(page.getByRole("button", { name: "Bán & in phiếu" })).toBeDisabled();
});
