import { DEFAULT_SHOP_INFO } from "@/server/shop/settings";
import { MAPS_EMBED_ORIGIN } from "./maps-origin";

function realAddress(address: string): string | null {
  const a = address.trim();
  return !a || a === DEFAULT_SHOP_INFO.address ? null : a;
}

/** Link chỉ đường Google Maps theo địa chỉ cửa hàng; null khi chủ shop chưa nhập địa chỉ thật. */
export function mapsUrl(address: string): string | null {
  const a = realAddress(address);
  if (!a) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a)}`;
}

/**
 * Bản đồ nhúng (iframe) theo địa chỉ — dạng `maps?q=…&output=embed`, không cần API key.
 * Đánh đổi: iframe Google nặng và đặt cookie của Google → chỉ dùng ở trang chủ, tải lười (loading="lazy").
 */
export function mapsEmbedUrl(address: string): string | null {
  const a = realAddress(address);
  return a ? `${MAPS_EMBED_ORIGIN}/maps?q=${encodeURIComponent(a)}&output=embed` : null;
}
