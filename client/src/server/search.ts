// Tìm model/biến thể không dấu, bỏ khoảng trắng ("dien thoai", "iphone13", "đồng hồ" → "dongho"), chạy trong
// PostgreSQL (extension unaccent) thay vì tải mọi biến thể về rồi lọc bằng JavaScript như trước — một chỗ duy
// nhất cho website, kho, catalog và ô tìm model khi nhập máy.
import { Prisma } from "@/generated/prisma/client";
import { slugify } from "@/lib/slug";
import { CATEGORY_LABEL } from "./catalog/schemas";
import type { Db } from "./db";

/** Khóa so khớp phía ứng dụng: không dấu, chữ thường, chỉ a-z0-9 (an toàn để đặt trong LIKE). */
export function searchKey(s: string): string {
  return slugify(s).replace(/-/g, "");
}

/** Chuẩn hóa ô tìm kiếm trước khi dùng làm khóa cache: rỗng → undefined, tối đa 50 ký tự. */
export function normalizeQuery(q: string | undefined): string | undefined {
  const key = q ? searchKey(q).slice(0, 50) : "";
  return key || undefined;
}

/** Cùng phép biến đổi với searchKey, viết bằng SQL. */
const norm = (expr: Prisma.Sql) => Prisma.sql`regexp_replace(lower(unaccent(${expr})), '[^a-z0-9]+', '', 'g')`;

/** Nhãn loại máy tiếng Việt (để tìm "dien thoai", "laptop"), lấy từ CATEGORY_LABEL — không chép tay. */
const categoryLabel = Prisma.sql`CASE p."category"::text ${Prisma.join(
  Object.entries(CATEGORY_LABEL).map(([k, v]) => Prisma.sql`WHEN ${k} THEN ${v}`),
  " ",
)} ELSE '' END`;

/** Giống variantLabel(): "ram storage color", không có gì thì "Mặc định". */
const variantText = Prisma.sql`COALESCE(NULLIF(concat_ws(' ', v."ram", v."storage", v."color"), ''), 'Mặc định')`;

export type VariantSearchOptions = {
  /** Chỉ biến thể quản lý theo serial (máy), bỏ phụ kiện */
  serializedOnly?: boolean;
  /** Chỉ phụ kiện (không quản lý theo máy) đã có giá bán — lọc trong SQL để không bị giới hạn kết quả cắt mất */
  accessoryOnly?: boolean;
  /** Chỉ biến thể và model đang hiển thị (không bị ẩn) */
  visibleOnly?: boolean;
  /** Cho phép tìm theo nhãn loại máy ("điện thoại", "laptop") */
  includeCategory?: boolean;
};

export async function matchingVariantIds(db: Db, q: string, opts: VariantSearchOptions = {}): Promise<string[]> {
  const key = searchKey(q);
  if (!key) return [];
  const haystack = norm(
    Prisma.sql`concat_ws(' ', ${opts.includeCategory ? categoryLabel : Prisma.sql`''`}, p."brand", p."name", ${variantText})`,
  );
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT v."id" FROM "ProductVariant" v JOIN "Product" p ON p."id" = v."productId"
    WHERE ${haystack} LIKE ${`%${key}%`}
      ${opts.serializedOnly ? Prisma.sql`AND v."isSerialized"` : Prisma.empty}
      ${opts.accessoryOnly ? Prisma.sql`AND NOT v."isSerialized" AND v."newPrice" IS NOT NULL` : Prisma.empty}
      ${opts.visibleOnly ? Prisma.sql`AND NOT v."archived" AND NOT p."archived"` : Prisma.empty}`;
  return rows.map((r) => r.id);
}

/** Model khớp theo "hãng + tên" (danh sách catalog). */
export async function matchingProductIds(db: Db, q: string): Promise<string[]> {
  const key = searchKey(q);
  if (!key) return [];
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT p."id" FROM "Product" p
    WHERE ${norm(Prisma.sql`concat_ws(' ', p."brand", p."name")`)} LIKE ${`%${key}%`}`;
  return rows.map((r) => r.id);
}
