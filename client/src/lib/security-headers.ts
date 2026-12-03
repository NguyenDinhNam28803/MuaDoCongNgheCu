// Header bảo mật cho mọi response (dùng trong next.config.ts). Hàm thuần để test được.
//
// CSP — đánh đổi đã chọn: Next.js chèn script inline (RSC payload). Chặn hẳn script inline cần nonce theo
// từng request, buộc mọi trang render động và mất cache tĩnh của Cache Components. Vì vậy script-src giữ
// 'unsafe-inline' (XSS lưu trữ đã chặn ở nguồn: React escape mặc định + serializeJsonLd), còn lại siết chặt:
// trang mình không cho ai nhúng (frame-ancestors), chỉ nhúng đúng bản đồ Google ở trang chủ (frame-src), không plugin, ảnh/kết nối chỉ tới đúng các host kho ảnh S3.
// CSP chỉ bật ở production: dev server cần eval + websocket cho hot reload.

import { VIETQR_ORIGIN } from "../server/orders/vietqr";
import { MAPS_EMBED_ORIGIN } from "./maps-origin";

type Env = Partial<Record<string, string | undefined>>;

function origin(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/** Các origin trình duyệt cần gọi tới kho ảnh: xem ảnh công khai, PUT presigned, xem giấy tờ qua URL ký. */
export function storageOrigins(env: Env): string[] {
  const hosts = new Set<string>();
  const publicBase = origin(env.S3_PUBLIC_BASE_URL);
  if (publicBase) hosts.add(publicBase);

  const endpoint = origin(env.S3_ENDPOINT);
  if (endpoint) {
    hosts.add(endpoint);
    // Virtual-hosted style (R2, S3_FORCE_PATH_STYLE=false): URL ký có dạng https://<bucket>.<endpoint host>.
    if (env.S3_FORCE_PATH_STYLE !== "true") {
      const { protocol, host } = new URL(endpoint);
      for (const bucket of [env.S3_PUBLIC_BUCKET, env.S3_PRIVATE_BUCKET]) {
        if (bucket) hosts.add(`${protocol}//${bucket}.${host}`);
      }
    }
  }
  return [...hosts];
}

/** Site chạy https thật: mới bật HSTS + nâng cấp request http (chạy bản build trên http://localhost thì không). */
function isHttps(env: Env): boolean {
  return env.SITE_URL?.startsWith("https://") ?? false;
}

export function contentSecurityPolicy(env: Env): string {
  const storage = storageOrigins(env).join(" ");
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    // Ảnh mã VietQR trên trang đơn của khách tải thẳng từ img.vietqr.io.
    `img-src 'self' data: blob: ${storage} ${VIETQR_ORIGIN}`.replace(/\s+/g, " "),
    "font-src 'self' data:",
    `connect-src 'self' ${storage}`.trim(),
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    // Bản đồ nhúng ở mục "Ghé cửa hàng" trang chủ.
    `frame-src ${MAPS_EMBED_ORIGIN}`,
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(isHttps(env) ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

export function securityHeaders(env: Env, production: boolean): { key: string; value: string }[] {
  const headers = [
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // Camera chỉ cho chính trang (quét IMEI, chụp ảnh máy); tắt các quyền không dùng.
    { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
  ];
  if (production) headers.push({ key: "Content-Security-Policy", value: contentSecurityPolicy(env) });
  if (production && isHttps(env)) {
    headers.push({ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" });
  }
  return headers;
}
