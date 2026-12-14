import { expect, test } from "@playwright/test";
import { saveShopInfo } from "../src/server/shop/settings";
import { clearShopCache, createUser, login, resetDb, testDb } from "./helpers";

const OWNER = { id: "e2e-owner", name: "Chủ", phone: "0900000000", role: "OWNER" } as const;

const IMEI = "490154203237518";
const photo = (n: number) => `devices/2026/11/${String(n).padStart(24, "0")}.webp`;
let iphoneId: string;
let soldId: string;

async function listedDevice(variantId: string, over: Record<string, unknown> = {}) {
  const inspector = await testDb.user.findFirstOrThrow();
  return testDb.device.create({
    data: {
      variantId,
      imei: String(Math.floor(Math.random() * 1e15)).padStart(15, "1"),
      condition: "USED",
      grade: "B",
      batteryPct: 87,
      costPrice: 5_123_000n,
      listPrice: 9_000_000n,
      status: "LISTED",
      listedAt: new Date(),
      regionCode: "VN/A",
      inspections: {
        create: {
          inspectorId: inspector.id,
          templateVersion: 1,
          checklist: [
            { key: "power", label: "Lên nguồn, khởi động bình thường", result: "ok" },
            { key: "speaker_mic", label: "Loa trong, loa ngoài, micro", result: "issue", note: "Loa ngoài hơi rè" },
          ],
          photoKeys: [photo(1), photo(2), photo(3), photo(4)],
          replacedParts: ["Pin"],
          accountLocked: false,
          dataWiped: true,
          passed: true,
        },
      },
      ...over,
    },
  });
}

test.beforeEach(async ({ page }) => {
  await resetDb();
  await createUser({ phone: "0900000000", role: "OWNER", name: "Chủ shop" });
  const product = (name: string, category: "PHONE" | "LAPTOP", storage: string) =>
    testDb.product.create({
      data: { slug: name.toLowerCase().replace(/\s+/g, "-"), name, brand: "Apple", category, variants: { create: { sku: name, storage } } },
      include: { variants: true },
    });
  const iphone = await product("iPhone 13", "PHONE", "128GB");
  const macbook = await product("MacBook Air M2", "LAPTOP", "256GB");
  iphoneId = (await listedDevice(iphone.variants[0].id, { imei: IMEI })).id;
  await listedDevice(macbook.variants[0].id, { listPrice: 15_000_000n });
  soldId = (await listedDevice(iphone.variants[0].id, { status: "SOLD" })).id;
  await testDb.device.create({
    data: { variantId: iphone.variants[0].id, imei: "356938035643809", condition: "USED", costPrice: 1n, status: "INSPECTING" },
  });
  await clearShopCache(page);
});

test("trang chủ hiện máy đang bán, không hiện máy chưa kiểm định/đã bán", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Máy cũ minh bạch như máy mới" })).toBeVisible();
  await expect(page.getByText("Xem tất cả (2)")).toBeVisible();
  const latest = page.locator("section", { has: page.getByRole("heading", { name: "Mới lên kệ" }) });
  await expect(latest.getByRole("link", { name: /iPhone 13/ })).toHaveCount(1);
});

test("lọc laptop và tìm 'dien thoai' không dấu", async ({ page }) => {
  await page.goto("/may?category=LAPTOP");
  await expect(page.getByRole("link", { name: /MacBook Air M2/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /iPhone 13/ })).toHaveCount(0);

  await page.goto("/");
  await page.getByLabel("Tìm sản phẩm").fill("dien thoai");
  await page.getByLabel("Tìm sản phẩm").press("Enter");
  await expect(page).toHaveURL(/\/may\?q=dien\+thoai/);
  await expect(page.getByRole("link", { name: /iPhone 13/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /MacBook/ })).toHaveCount(0);

  await page.goto("/may?min=abc&max=10tr");
  // min sai bị bỏ qua; max 10tr loại MacBook 15tr.
  await expect(page.getByText("1 máy", { exact: true })).toBeVisible();
});

test("chip bộ lọc đang bật: bấm ✕ bỏ đúng bộ lọc đó", async ({ page }) => {
  await page.goto("/may?category=PHONE&grade=B");
  await expect(page.getByRole("link", { name: /iPhone 13/ })).toBeVisible();
  await page.getByRole("link", { name: "Bỏ lọc Hạng B" }).click();
  await expect(page).toHaveURL(/\/may\?category=PHONE$/);
  await expect(page.getByRole("link", { name: "Bỏ lọc Hạng B" })).toHaveCount(0);
});

test("điện thoại: nút Lọc mở ngăn lọc, áp dụng thì lọc và đóng ngăn", async ({ page }) => {
  await page.goto("/may");
  const sheet = page.getByRole("complementary", { name: "Lọc máy" });
  await expect(sheet).toBeHidden();
  await page.getByRole("link", { name: /^Lọc/ }).click();
  await expect(sheet).toBeVisible();
  await sheet.getByText("Laptop", { exact: true }).click();
  await sheet.getByRole("button", { name: "Áp dụng" }).click();
  await expect(page).toHaveURL(/category=LAPTOP/);
  await expect(page.getByRole("link", { name: /MacBook Air M2/ })).toBeVisible();
  await expect(sheet).toBeHidden();
});

test("phụ kiện: chip nhóm lọc theo tên, có nút hỏi Zalo", async ({ page }) => {
  for (const [name, qty] of [
    ["Củ sạc 20W", 12],
    ["Kính cường lực iPhone 14", 2],
  ] as const) {
    await testDb.product.create({
      data: {
        slug: name.toLowerCase().replace(/\s+/g, "-"),
        name,
        brand: "OEM",
        category: "ACCESSORY",
        variants: { create: { sku: name, isSerialized: false, newPrice: 150_000n, stockQty: qty } },
      },
    });
  }
  await clearShopCache(page);

  await page.goto("/phu-kien");
  await expect(page.getByRole("heading", { name: "Phụ kiện cho máy của bạn" })).toBeVisible();
  await expect(page.getByText("Chỉ còn 2")).toBeVisible();
  await expect(page.getByRole("link", { name: "Hỏi qua Zalo về Củ sạc 20W" })).toBeVisible();

  await page.getByRole("navigation", { name: "Nhóm phụ kiện" }).getByRole("link", { name: /Ốp & cường lực/ }).click();
  await expect(page).toHaveURL(/\/phu-kien\?nhom=protect$/);
  await expect(page.getByText("Kính cường lực iPhone 14")).toBeVisible();
  await expect(page.getByText("Củ sạc 20W")).toHaveCount(0);
  // Ảnh minh họa theo nhóm (trang trí, alt rỗng): thẻ cường lực dùng ảnh nhóm "bảo vệ".
  await expect(page.locator('img[src="/accessories/protect.svg"]')).toHaveCount(1);
});

test("chính sách: 3 thẻ hạng máy, ô tóm tắt bảo hành và đổi trả", async ({ page }) => {
  await page.goto("/chinh-sach#hang-may");
  const grades = page.locator("#hang-may");
  for (const g of ["A", "B", "C"]) await expect(grades.getByRole("heading", { name: `Hạng ${g}` })).toBeVisible();
  await expect(page.locator("#bao-hanh")).toContainText("30 ngày");
  await expect(page.locator("#doi-tra")).toContainText("7 ngày");
  await expect(page.getByRole("navigation", { name: "Mục lục" }).first()).toBeVisible();
});

test("trang máy hiện hộ chiếu, không lộ giá vốn hay IMEI", async ({ page }) => {
  await page.goto("/may");
  await page.getByRole("link", { name: /iPhone 13/ }).click();
  await expect(page).toHaveURL(new RegExp(`/may/iphone-13-128gb-${iphoneId}$`));
  const passport = page.getByRole("region", { name: "Hộ chiếu thiết bị" });
  await expect(passport).toContainText("Hạng B");
  await expect(passport).toContainText("87%");
  await expect(passport).toContainText("Pin");
  await expect(passport).toContainText("Loa ngoài hơi rè");
  await expect(passport).toContainText("Đã qua sử dụng, nguyên trạng");
  await expect(page.getByText("9.000.000 ₫").first()).toBeVisible();
  await expect(page.getByRole("img", { name: /Ảnh thật/ })).toHaveCount(4);
  // Tóm tắt hộ chiếu ngay dưới giá, dẫn xuống phần chi tiết.
  await expect(page.getByRole("link", { name: /Đã kiểm định · Hạng B · Pin 87%/ })).toHaveAttribute("href", "#passport");

  // Bấm ảnh → xem phóng to toàn màn hình, ← → đổi ảnh, Esc đóng.
  await page.getByRole("link", { name: "Phóng to ảnh 1" }).click();
  const zoom = page.getByRole("dialog");
  await expect(zoom).toContainText("1 / 4");
  await page.keyboard.press("ArrowRight");
  await expect(zoom).toContainText("2 / 4");
  await zoom.getByRole("button", { name: "Ảnh sau" }).click();
  await expect(zoom).toContainText("3 / 4");
  await page.keyboard.press("ArrowLeft");
  await expect(zoom).toContainText("2 / 4");
  await page.keyboard.press("Escape");
  await expect(zoom).toHaveCount(0);
  await expect(page.getByRole("img", { name: /Ảnh thật/ })).toHaveCount(4); // ảnh phóng to không tính trùng

  const html = await page.content();
  expect(html).not.toContain("5123000");
  expect(html).not.toContain("5.123.000");
  expect(html).not.toContain(IMEI);
  expect(html).toContain('"@type":"Product"');
});

test("máy còn bán cũng có mục Máy tương tự cùng loại", async ({ page }) => {
  const p14 = await testDb.product.create({
    data: { slug: "iphone-14", name: "iPhone 14", brand: "Apple", category: "PHONE", variants: { create: { sku: "IP14", storage: "128GB" } } },
    include: { variants: true },
  });
  await listedDevice(p14.variants[0].id, { listPrice: 12_000_000n });
  await clearShopCache(page);

  await page.goto(`/may/iphone-13-128gb-${iphoneId}`);
  const similar = page.getByRole("region", { name: "Máy tương tự" });
  await expect(similar.getByRole("link", { name: /iPhone 14/ })).toBeVisible();
  await expect(similar).not.toContainText("MacBook"); // khác loại máy
  await expect(page.getByRole("link", { name: /Đặt giữ máy/ })).toHaveCount(1);
});

test("slug sai chuyển về đúng URL; máy đã bán hiện thông báo", async ({ page }) => {
  await page.goto(`/may/ten-sai-${iphoneId}`);
  await expect(page).toHaveURL(new RegExp(`/may/iphone-13-128gb-${iphoneId}$`));

  await page.goto(`/may/iphone-13-128gb-${soldId}`);
  await expect(page.getByRole("heading", { name: "Máy đã bán" })).toBeVisible();
  await expect(page.getByRole("link", { name: /iPhone 13/ })).toBeVisible();

  await page.goto("/may/khong-ton-tai-abc");
  await expect(page.getByRole("heading", { name: "Không tìm thấy trang" })).toBeVisible();
});

test("URL lạ ở gốc ra 404 của shop: có header, ô tìm và gợi ý máy đang bán", async ({ page }) => {
  const res = await page.goto("/abc-khong-co");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Không tìm thấy trang" })).toBeVisible();
  await expect(page.getByRole("banner")).toBeVisible();
  const onSale = page.getByRole("region", { name: "Máy đang bán" });
  await expect(onSale.getByRole("link", { name: /iPhone 13/ })).toBeVisible();

  await page.getByRole("searchbox", { name: "Tìm máy" }).fill("iphone");
  await page.getByRole("button", { name: "Tìm", exact: true }).click();
  await expect(page).toHaveURL(/\/may\?q=iphone/);
});

test("sitemap có URL máy đang bán, robots chặn /admin", async ({ page }) => {
  const sitemap = await (await page.request.get("/sitemap.xml")).text();
  expect(sitemap).toContain(`/may/iphone-13-128gb-${iphoneId}`);
  expect(sitemap).not.toContain(soldId);
  const robots = await (await page.request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /admin");
});

test("chủ đổi thông tin cửa hàng → website cập nhật ngay", async ({ page }) => {
  await login(page, "0900000000");
  await page.goto("/admin/cai-dat");
  await page.getByLabel("Tên cửa hàng").fill("Táo Xanh Store");
  await page.getByLabel("Số điện thoại").fill("0912 345 678");
  await page.getByRole("button", { name: "Lưu cài đặt" }).click();
  await expect(page.getByText("Đã lưu — website cập nhật ngay.")).toBeVisible();

  await page.goto("/");
  await expect(page.getByRole("banner").getByRole("link", { name: "Táo Xanh Store" })).toBeVisible();
  await expect(page.getByRole("contentinfo")).toContainText("0912345678");
  // Chưa nhập địa chỉ thật → không có mục bản đồ.
  await expect(page.getByRole("region", { name: "Ghé cửa hàng" })).toHaveCount(0);
});

test("đã nhập địa chỉ → trang chủ có mục Ghé cửa hàng: chỉ đường + bản đồ nhúng", async ({ page }) => {
  await saveShopInfo(testDb, OWNER, { address: "12 Lê Lợi, Quận 1, TP.HCM" });
  await clearShopCache(page);
  await page.goto("/");
  const visit = page.getByRole("region", { name: "Ghé cửa hàng" });
  await expect(visit).toContainText("12 Lê Lợi, Quận 1, TP.HCM");
  await expect(visit.getByRole("link", { name: "Chỉ đường" })).toHaveAttribute("href", /google\.com\/maps\/search\/\?api=1&query=12%20L/);
  const map = visit.locator('iframe[title="Bản đồ đường tới cửa hàng"]');
  await expect(map).toHaveAttribute("src", /^https:\/\/www\.google\.com\/maps\?q=12%20L.*&output=embed$/);
  await expect(map).toHaveAttribute("loading", "lazy");
});

test("chia sẻ: og:image là thẻ ảnh ghép; nút Chia sẻ dùng Web Share, máy tính thì có Facebook + chép link", async ({ page, context }) => {
  const path = `/may/iphone-13-128gb-${iphoneId}`;
  // Điện thoại có Web Share API: gọi navigator.share với tên máy, tóm tắt và link.
  await page.addInitScript(() => {
    (window as unknown as { __shared: unknown[] }).__shared = [];
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (data: unknown) => void (window as unknown as { __shared: unknown[] }).__shared.push(data),
    });
  });
  await page.goto(path);
  const og = await page.locator('meta[property="og:image"]').first().getAttribute("content");
  expect(og).toContain(`${path}/opengraph-image`);
  const img = await page.request.get(new URL(og!).pathname + new URL(og!).search);
  expect(img.status()).toBe(200);
  expect(img.headers()["content-type"]).toBe("image/png");
  expect((await img.body()).length).toBeGreaterThan(5_000);

  await page.getByRole("button", { name: "Chia sẻ máy này" }).click();
  const shared = await page.evaluate(() => (window as unknown as { __shared: { title: string; text: string; url: string }[] }).__shared);
  expect(shared).toHaveLength(1);
  expect(shared[0].title).toBe("iPhone 13 128GB");
  expect(shared[0].text).toContain("Hạng B · Pin 87% · 9.000.000 ₫");
  expect(shared[0].url).toMatch(new RegExp(`${path}$`));

  // Trình duyệt không có Web Share (máy tính): hiện Facebook + chép link.
  const desktop = await context.newPage();
  await desktop.addInitScript(() => Object.defineProperty(navigator, "share", { configurable: true, value: undefined }));
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await desktop.goto(path);
  await desktop.getByRole("button", { name: "Chia sẻ máy này" }).click();
  const fb = desktop.getByRole("link", { name: "Facebook" });
  await expect(fb).toHaveAttribute("href", /facebook\.com\/sharer\/sharer\.php\?u=http/);
  await desktop.getByRole("button", { name: /Chép link/ }).click();
  await expect(desktop.getByRole("button", { name: "Đã chép link" })).toBeVisible();
  expect(await desktop.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp(`${path}$`));
});
