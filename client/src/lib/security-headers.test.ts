import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, securityHeaders, storageOrigins } from "./security-headers";

const dev = {
  S3_ENDPOINT: "http://localhost:8333",
  S3_PUBLIC_BASE_URL: "http://localhost:8333/muaban-public",
  S3_PUBLIC_BUCKET: "muaban-public",
  S3_PRIVATE_BUCKET: "muaban-private",
  S3_FORCE_PATH_STYLE: "true",
};

const r2 = {
  S3_ENDPOINT: "https://acc123.r2.cloudflarestorage.com",
  S3_PUBLIC_BASE_URL: "https://img.example.vn",
  S3_PUBLIC_BUCKET: "muaban-public",
  S3_PRIVATE_BUCKET: "muaban-private",
  S3_FORCE_PATH_STYLE: "false",
  SITE_URL: "https://shop.example.vn",
};

describe("storageOrigins", () => {
  it("path style: chỉ origin endpoint", () => {
    expect(storageOrigins(dev)).toEqual(["http://localhost:8333"]);
  });

  it("virtual-hosted (R2): domain công khai + endpoint + host theo bucket", () => {
    expect(storageOrigins(r2)).toEqual([
      "https://img.example.vn",
      "https://acc123.r2.cloudflarestorage.com",
      "https://muaban-public.acc123.r2.cloudflarestorage.com",
      "https://muaban-private.acc123.r2.cloudflarestorage.com",
    ]);
  });

  it("thiếu hoặc sai env: không lỗi, không thêm host", () => {
    expect(storageOrigins({})).toEqual([]);
    expect(storageOrigins({ S3_ENDPOINT: "not a url" })).toEqual([]);
  });
});

describe("contentSecurityPolicy", () => {
  it("cho phép ảnh và PUT tới kho ảnh, không cho ai nhúng trang, chỉ nhúng bản đồ Google", () => {
    const csp = contentSecurityPolicy(r2);
    const imgSrc = csp.split("; ").find((d) => d.startsWith("img-src"));
    expect(imgSrc).toMatch(/^img-src 'self' data: blob: https:\/\/img\.example\.vn /);
    expect(imgSrc?.endsWith(" https://img.vietqr.io")).toBe(true); // ảnh QR trên trang đơn của khách
    expect(csp).not.toMatch(/connect-src[^;]*vietqr/);
    expect(csp).toContain("connect-src 'self' https://img.example.vn https://acc123.r2.cloudflarestorage.com");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("frame-src https://www.google.com;"); // chỉ bản đồ Google, không iframe nào khác
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain("jsdelivr");
  });
});

describe("securityHeaders", () => {
  const keys = (h: { key: string }[]) => h.map((x) => x.key);

  it("dev: không CSP/HSTS (hot reload cần eval, http)", () => {
    expect(keys(securityHeaders(dev, false))).not.toContain("Content-Security-Policy");
    expect(keys(securityHeaders(dev, false))).toContain("X-Frame-Options");
  });

  it("production https: có CSP + HSTS + nâng cấp request", () => {
    const h = securityHeaders(r2, true);
    expect(keys(h)).toEqual(
      expect.arrayContaining(["Content-Security-Policy", "Strict-Transport-Security", "X-Frame-Options"]),
    );
    expect(h.find((x) => x.key === "Content-Security-Policy")?.value).toContain("upgrade-insecure-requests");
  });

  it("production trên http (localhost/staging): có CSP nhưng không HSTS, không nâng cấp request", () => {
    const h = securityHeaders(dev, true);
    expect(keys(h)).toContain("Content-Security-Policy");
    expect(keys(h)).not.toContain("Strict-Transport-Security");
    expect(h.find((x) => x.key === "Content-Security-Policy")?.value).not.toContain("upgrade-insecure-requests");
  });
});
