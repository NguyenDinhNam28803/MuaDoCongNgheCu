import { describe, expect, it } from "vitest";
import { checkEnv } from "./env";

const prod = {
  DATABASE_URL: "postgresql://u:p@db.example.com:5432/muaban",
  SITE_URL: "https://taoxanh.vn",
  S3_ENDPOINT: "https://acc.r2.cloudflarestorage.com",
  S3_ACCESS_KEY_ID: "k",
  S3_SECRET_ACCESS_KEY: "secret-value-not-logged",
  S3_PUBLIC_BUCKET: "pub",
  S3_PRIVATE_BUCKET: "priv",
  S3_PUBLIC_BASE_URL: "https://img.taoxanh.vn",
  CRON_SECRET: "a".repeat(32),
};

describe("checkEnv", () => {
  it("complete production config passes", () => {
    expect(checkEnv(prod, true)).toEqual({ errors: [], warnings: [] });
  });

  it("production lists every missing required variable by name, never by value", () => {
    const r = checkEnv({ DATABASE_URL: prod.DATABASE_URL }, true);
    expect(r.errors).toContain("Thiếu SITE_URL");
    expect(r.errors).toContain("Thiếu S3_SECRET_ACCESS_KEY");
    expect(r.errors).toHaveLength(7);
    const bad = checkEnv({ ...prod, S3_PUBLIC_BASE_URL: "img.taoxanh.vn" }, true);
    expect(bad.errors).toEqual(["S3_PUBLIC_BASE_URL không phải URL hợp lệ"]);
    expect(JSON.stringify(checkEnv({ ...prod, CRON_SECRET: "short" }, true))).not.toContain("short\"");
  });

  it("warns (not fails) for http SITE_URL and missing CRON_SECRET; rejects a weak secret", () => {
    const r = checkEnv({ ...prod, SITE_URL: "http://localhost:3000", CRON_SECRET: undefined }, true);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toHaveLength(2);
    expect(checkEnv({ ...prod, CRON_SECRET: "short" }, true).errors).toEqual(["CRON_SECRET quá ngắn (tối thiểu 16 ký tự)"]);
  });

  it("development only needs a database", () => {
    expect(checkEnv({ DATABASE_URL: prod.DATABASE_URL }, false)).toEqual({ errors: [], warnings: [] });
    expect(checkEnv({}, false).errors).toEqual(["Thiếu DATABASE_URL"]);
  });
});
