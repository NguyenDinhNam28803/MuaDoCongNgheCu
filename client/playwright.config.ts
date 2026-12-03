import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";

// E2E chạy trên DB test (muaban_test) và Chrome cài sẵn trên máy, cổng 3100.
const PORT = 3100;
const testDbUrl = process.env.TEST_DATABASE_URL;
// GitHub Actions đặt CI=true. Cục bộ giữ cấu hình gọn: không retry, không ghi trace.
const ci = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  // CI: chặn test.only lọt vào main; chạy lại 1 lần (runner chậm ngẫu nhiên) — test qua ở lần 2 bị đánh dấu "flaky".
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  reporter: ci ? [["github"], ["html", { open: "never" }]] : "list",
  // Dev server biên dịch trang lần đầu có thể mất vài giây.
  expect: { timeout: 15_000 },
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: "chrome",
    // Chỉ ghi trace khi chạy lại test đã lỗi → lúc xanh không tốn CPU; trace nằm trong artifact playwright-report.
    trace: ci ? "on-first-retry" : "off",
    ...devices["Pixel 7"],
    // Test chức năng không chờ hiệu ứng → ổn định; hiệu ứng có spec riêng (e2e/motion.spec.ts) bật lại chuyển động.
    reducedMotion: "reduce",
  },
  webServer: {
    command: `pnpm exec next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/admin/login`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: { DATABASE_URL: testDbUrl ?? "", NEXT_DIST_DIR: ".next-e2e", E2E_TEST: "1" },
  },
});
