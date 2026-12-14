import { notFound } from "next/navigation";

// Mọi URL công khai không khớp trang nào (vd /abc) → 404 của shop, có header/footer và gợi ý máy,
// thay vì 404 gốc kiểu trang quản trị. /admin/* không bị ảnh hưởng: đoạn tĩnh "admin" được ưu tiên hơn catch-all.
// Trang này luôn ném notFound() nên không có "khung tĩnh" để Next kiểm tra điều hướng tức thì (dev overlay báo
// "Could not validate instant"). Tắt kiểm tra cho riêng segment này; 404 vẫn render bằng not-found.tsx của nhóm shop.
export const instant = false;

export default function MissingPage(): never {
  notFound();
}
