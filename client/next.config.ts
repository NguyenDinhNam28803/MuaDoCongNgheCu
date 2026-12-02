import type { NextConfig } from "next";
import { securityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  // E2E (playwright.config.ts) chạy dev server riêng với thư mục build riêng.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // Ảnh chia sẻ (opengraph-image) đọc font bằng readFile lúc chạy → khai báo để bản deploy mang theo file font.
  outputFileTracingIncludes: {
    "/may/\\[slug\\]/**": ["./assets/fonts/**/*"],
  },
  // Header được tính lúc build: biến S3_* phải có trong môi trường build để CSP cho phép đúng host kho ảnh.
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders(process.env, process.env.NODE_ENV === "production") }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
