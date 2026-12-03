import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { saveShopInfo } from "../src/server/shop/settings";
import { clearShopCache, createUser, resetDb, testDb } from "./helpers";

// Khả năng truy cập của website: axe-core quét các trang chính theo WCAG 2.2 AA. Chỉ chặn vi phạm mức
// serious/critical (tương phản, thiếu nhãn, vùng chạm quá nhỏ…) để CI không đỏ vì gợi ý nhỏ; axe không thay được
// việc thử bằng bàn phím và trình đọc màn hình thật.
const OWNER = { id: "e2e-owner", name: "Chủ", phone: "0900000000", role: "OWNER" } as const;
let deviceUrl = "";
let orderUrl = "";
let deviceId = "";

test.beforeEach(async ({ page }) => {
  await resetDb();
  const owner = await createUser({ phone: "0900000000", role: "OWNER", name: "Chủ shop" });
  const p = await testDb.product.create({
    data: { slug: "iphone-13", name: "iPhone 13", brand: "Apple", category: "PHONE", variants: { create: { sku: "IP13", storage: "128GB" } } },
    include: { variants: true },
  });
  const d = await testDb.device.create({
    data: {
      variantId: p.variants[0].id,
      imei: "490154203237518",
      condition: "USED",
      grade: "B",
      batteryPct: 87,
      costPrice: 6_000_000n,
      listPrice: 9_000_000n,
      status: "LISTED",
      listedAt: new Date(),
      inspections: {
        create: {
          inspectorId: owner.id,
          templateVersion: 1,
          checklist: [{ key: "power", label: "Lên nguồn, khởi động bình thường", result: "ok" }],
          photoKeys: [1, 2].map((n) => `devices/2026/11/${String(n).padStart(24, "0")}.webp`),
          accountLocked: false,
          dataWiped: true,
          passed: true,
        },
      },
    },
  });
  deviceId = d.id;
  deviceUrl = `/may/iphone-13-128gb-${d.id}`;
  await testDb.product.create({
    data: {
      slug: "cu-sac-20w",
      name: "Củ sạc 20W",
      brand: "OEM",
      category: "ACCESSORY",
      variants: { create: { sku: "SAC20", isSerialized: false, newPrice: 150_000n, stockQty: 5 } },
    },
  });
  await saveShopInfo(testDb, OWNER, { address: "12 Lê Lợi, Quận 1, TP.HCM", bankBin: "970436", bankAccountNo: "0123456789" });
  const order = await testDb.order.create({
    data: {
      code: "DH26120001",
      accessToken: "a".repeat(43),
      channel: "ONLINE",
      status: "PENDING",
      paymentMethod: "BANK_TRANSFER",
      customerName: "Khách",
      customerPhone: "0987654321",
      totalAmount: 9_000_000n,
      holdUntil: new Date(Date.now() + 3_600_000),
      items: { create: { variantId: p.variants[0].id, unitPrice: 9_000_000n } },
    },
  });
  orderUrl = `/don/${order.accessToken}`;
  await clearShopCache(page);
});

async function expectNoSeriousViolations(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("main")).toBeVisible();
  await page.waitForLoadState("networkidle");
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    // Bản đồ Google (iframe bên ngoài) không thuộc quyền mình sửa.
    .exclude('iframe[title="Bản đồ đường tới cửa hàng"]')
    .analyze();
  const serious = violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes.slice(0, 5).map((n) => n.target.join(" ")).join("\n  ")}`);
  expect(serious, `Vi phạm a11y trên ${path}`).toEqual([]);
}

const PAGES: [string, () => string][] = [
  ["trang chủ", () => "/"],
  ["danh sách máy", () => "/may"],
  ["danh sách máy có bộ lọc", () => "/may?category=PHONE&grade=B"],
  ["trang máy", () => deviceUrl],
  ["đặt giữ máy", () => `/dat-hang/${deviceId}`],
  ["theo dõi đơn", () => orderUrl],
  ["phụ kiện", () => "/phu-kien"],
  ["chính sách", () => "/chinh-sach"],
  ["404", () => "/khong-co-trang-nay"],
];

for (const [name, path] of PAGES) {
  test(`a11y: ${name}`, async ({ page }) => {
    await expectNoSeriousViolations(page, path());
  });
}
