// Kiểm tra biến môi trường lúc khởi động (instrumentation.ts). Hàm thuần nhận `env` để test được.
// Production thiếu cấu hình bắt buộc → dừng ngay khi khởi động, thay vì chạy rồi lỗi 500 ở request đầu tiên
// (hoặc âm thầm sai: SITE_URL về localhost làm sitemap/canonical hỏng).
// Chỉ báo TÊN biến, không bao giờ in giá trị (có khóa bí mật).
import { z } from "zod";

type Env = Partial<Record<string, string | undefined>>;

const url = z.url();

/** Bắt buộc ở production: thiếu là không chạy được đúng. */
const REQUIRED = [
  "DATABASE_URL",
  "SITE_URL",
  "S3_ENDPOINT",
  "S3_ACCESS_KEY_ID",
  "S3_SECRET_ACCESS_KEY",
  "S3_PUBLIC_BUCKET",
  "S3_PRIVATE_BUCKET",
  "S3_PUBLIC_BASE_URL",
] as const;

const URL_KEYS = ["DATABASE_URL", "SITE_URL", "S3_ENDPOINT", "S3_PUBLIC_BASE_URL"] as const;

export type EnvReport = { errors: string[]; warnings: string[] };

export function checkEnv(env: Env, production: boolean): EnvReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!env.DATABASE_URL) errors.push("Thiếu DATABASE_URL");
  if (production) {
    for (const key of REQUIRED) if (!env[key] && key !== "DATABASE_URL") errors.push(`Thiếu ${key}`);
  }
  for (const key of URL_KEYS) {
    const v = env[key];
    if (v && !url.safeParse(v).success) errors.push(`${key} không phải URL hợp lệ`);
  }

  if (production) {
    if (env.SITE_URL && !env.SITE_URL.startsWith("https://")) {
      warnings.push("SITE_URL không dùng https — chỉ chấp nhận khi chạy thử bản build trên máy");
    }
    if (!env.CRON_SECRET) warnings.push("Chưa đặt CRON_SECRET — cron dọn dẹp bị tắt (máy hết hạn giữ chỉ được thả khi có người mua)");
    else if (env.CRON_SECRET.length < 16) errors.push("CRON_SECRET quá ngắn (tối thiểu 16 ký tự)");
    if (env.S3_FORCE_PATH_STYLE && !["true", "false"].includes(env.S3_FORCE_PATH_STYLE)) {
      errors.push("S3_FORCE_PATH_STYLE chỉ nhận true hoặc false");
    }
  }
  return { errors, warnings };
}
