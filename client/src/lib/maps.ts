import { DEFAULT_SHOP_INFO } from "@/server/shop/settings";

/** Link chỉ đường Google Maps theo địa chỉ cửa hàng; null khi chủ shop chưa nhập địa chỉ thật. */
export function mapsUrl(address: string): string | null {
  const a = address.trim();
  if (!a || a === DEFAULT_SHOP_INFO.address) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a)}`;
}
