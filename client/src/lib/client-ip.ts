import "server-only";
import { headers } from "next/headers";

/**
 * IP người gửi từ proxy phía trước (Vercel/Cloudflare đặt X-Forwarded-For). Khi tự host không có proxy tin cậy,
 * header này giả mạo được — vì vậy mọi giới hạn theo IP chỉ là lớp phụ, luôn đi kèm giới hạn theo SĐT.
 */
export async function clientIp(): Promise<string | null> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim();
  return ip ? ip.slice(0, 64) : null;
}
