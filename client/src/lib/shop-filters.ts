// Bộ lọc trang /may: đọc từ URL, dựng lại URL, liệt kê bộ lọc đang bật (chip có nút bỏ).
import type { Condition, Grade, ProductCategory } from "@/generated/prisma/enums";
import { parseVndInput } from "@/lib/money";
import { parsePageParam } from "@/lib/page-param";
import type { DeviceListParams } from "@/lib/shop-data";
import { CATEGORY_LABEL } from "@/server/catalog/schemas";

export const CATEGORIES = ["PHONE", "LAPTOP", "TABLET", "WATCH", "OTHER"] as const;
export const SORTS = { newest: "Mới lên kệ", "price-asc": "Giá thấp → cao", "price-desc": "Giá cao → thấp" } as const;
export const CONDITION_FILTER_LABEL: Record<Condition, string> = { USED: "Đã dùng", NEW: "Mới" };

type SP = Record<string, string | string[] | undefined>;
export type ShopFilters = DeviceListParams & { minRaw: string; maxRaw: string };
type Patch = Record<string, string | number | undefined>;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : undefined);
const pick = <T extends string>(v: string | undefined, allowed: readonly T[]): T | undefined =>
  allowed.includes(v as T) ? (v as T) : undefined;

/** Đọc bộ lọc từ URL; giá trị sai bị bỏ qua (không lỗi). */
export function parseFilters(sp: SP): ShopFilters {
  const minRaw = one(sp.min) ?? "";
  const maxRaw = one(sp.max) ?? "";
  const min = minRaw ? parseVndInput(minRaw) : null;
  const max = maxRaw ? parseVndInput(maxRaw) : null;
  return {
    q: one(sp.q) || undefined,
    category: pick<ProductCategory>(one(sp.category), CATEGORIES),
    condition: pick<Condition>(one(sp.condition), ["NEW", "USED"]),
    grade: pick<Grade>(one(sp.grade), ["A", "B", "C"]),
    minPrice: min !== null ? min.toString() : undefined,
    maxPrice: max !== null ? max.toString() : undefined,
    sort: pick(one(sp.sort), ["newest", "price-asc", "price-desc"] as const),
    page: parsePageParam(one(sp.page)),
    minRaw,
    maxRaw,
  };
}

/** Tham số truy vấn danh sách (bỏ chuỗi giá người dùng gõ). */
export function listParams(f: ShopFilters): DeviceListParams {
  const { q, category, condition, grade, minPrice, maxPrice, sort, page } = f;
  return { q, category, condition, grade, minPrice, maxPrice, sort, page };
}

/** URL /may giữ bộ lọc hiện tại, đè bằng `patch`; mặc định về trang 1. */
export function filterHref(f: ShopFilters, patch: Patch): string {
  const base: Patch = {
    q: f.q,
    category: f.category,
    condition: f.condition,
    grade: f.grade,
    min: f.minPrice ? f.minRaw : undefined,
    max: f.maxPrice ? f.maxRaw : undefined,
    sort: f.sort,
    page: undefined,
    ...patch,
  };
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(base)) if (v !== undefined && v !== "") qs.set(k, String(v));
  const s = qs.toString();
  return s ? `/may?${s}` : "/may";
}

export type ActiveFilter = { key: string; label: string; href: string };

/** Các bộ lọc đang bật, mỗi mục kèm URL bỏ riêng mục đó. */
export function activeFilters(f: ShopFilters): ActiveFilter[] {
  const out: ActiveFilter[] = [];
  if (f.q) out.push({ key: "q", label: `“${f.q}”`, href: filterHref(f, { q: undefined }) });
  if (f.category) out.push({ key: "category", label: CATEGORY_LABEL[f.category], href: filterHref(f, { category: undefined }) });
  if (f.condition) out.push({ key: "condition", label: CONDITION_FILTER_LABEL[f.condition], href: filterHref(f, { condition: undefined }) });
  if (f.grade) out.push({ key: "grade", label: `Hạng ${f.grade}`, href: filterHref(f, { grade: undefined }) });
  const min = f.minPrice ? f.minRaw : "";
  const max = f.maxPrice ? f.maxRaw : "";
  if (min || max) {
    const label = min && max ? `${min} – ${max}` : min ? `Từ ${min}` : `Đến ${max}`;
    out.push({ key: "price", label, href: filterHref(f, { min: undefined, max: undefined }) });
  }
  return out;
}

/** Bỏ mọi bộ lọc, giữ từ khóa tìm kiếm và cách sắp xếp. */
export function clearFiltersHref(f: ShopFilters): string {
  return filterHref(f, { category: undefined, condition: undefined, grade: undefined, min: undefined, max: undefined });
}
