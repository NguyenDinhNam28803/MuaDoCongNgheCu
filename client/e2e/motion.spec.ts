import { expect, test, type Page } from "@playwright/test";
import { clearShopCache, createUser, resetDb, testDb } from "./helpers";

// Hiệu ứng chuyển động: kiểm tra chúng bật khi người dùng không yêu cầu giảm chuyển động, tắt khi có,
// điều hướng có View Transition không làm hỏng trang, và trang không xô lệch bố cục (CLS).
test.use({ reducedMotion: "no-preference" });

test.beforeEach(async ({ page }) => {
  await resetDb();
  const owner = await createUser({ phone: "0900000000", role: "OWNER", name: "Chủ shop" });
  const p = await testDb.product.create({
    data: { slug: "iphone-13", name: "iPhone 13", brand: "Apple", category: "PHONE", variants: { create: { sku: "IP13", storage: "128GB" } } },
    include: { variants: true },
  });
  for (const [i, imei] of ["490154203237518", "490154203237526", "490154203237534"].entries()) {
    await testDb.device.create({
      data: {
        variantId: p.variants[0].id,
        imei,
        condition: "USED",
        grade: "A",
        batteryPct: 90 - i,
        costPrice: 6_000_000n,
        listPrice: 9_000_000n + BigInt(i) * 100_000n,
        status: "LISTED",
        listedAt: new Date(),
        inspections: {
          create: {
            inspectorId: owner.id,
            templateVersion: 1,
            checklist: [],
            photoKeys: [`devices/2026/11/${String(i + 1).padStart(24, "0")}.webp`],
            accountLocked: false,
            dataWiped: true,
            passed: true,
          },
        },
      },
    });
  }
  await clearShopCache(page);
});

const animationName = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => getComputedStyle(el).animationName);

test("bấm thẻ máy → sang trang máy (có chuyển cảnh ảnh), ảnh và nút đặt vẫn đúng", async ({ page }) => {
  await page.goto("/may");
  await page.getByRole("link", { name: /iPhone 13/ }).first().click();
  await expect(page).toHaveURL(/\/may\/iphone-13-128gb-/);
  await expect(page.getByRole("img", { name: "Ảnh thật 1 của iPhone 13" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Đặt giữ máy/ })).toHaveCount(1);
  await page.goBack();
  await expect(page.getByRole("link", { name: /iPhone 13/ })).toHaveCount(3);
});

test("hiệu ứng xuất hiện khi cuộn bật khi bình thường, tắt hẳn khi giảm chuyển động", async ({ page }) => {
  await page.goto("/");
  const supported = await page.evaluate(() => CSS.supports("animation-timeline: view()"));
  test.skip(!supported, "Trình duyệt chưa hỗ trợ scroll-driven animation");
  // Dev server có thể chèn CSS sau khi trang tải xong lần đầu → chờ tới khi style áp dụng.
  await expect.poll(() => animationName(page, ".reveal")).toBe("reveal-up");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => animationName(page, ".reveal")).toBe("none");
  // Mọi phần tử vẫn hiện đầy đủ (không kẹt ở trạng thái mờ).
  expect(await page.locator(".reveal").first().evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
});

test("trang chủ và danh sách máy không xô lệch bố cục khi tải + cuộn (CLS < 0.05)", async ({ page }) => {
  for (const path of ["/", "/may"]) {
    await page.goto(path);
    await page.evaluate(() => {
      (window as unknown as { __cls: number }).__cls = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
          if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    for (let y = 0; y < 6; y++) {
      await page.mouse.wheel(0, 600);
      await page.waitForTimeout(150);
    }
    const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
    expect(cls, `CLS của ${path}`).toBeLessThan(0.05);
  }
});
