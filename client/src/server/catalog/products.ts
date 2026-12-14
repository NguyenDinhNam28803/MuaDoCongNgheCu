// Catalog: model (Product) → biến thể (ProductVariant). Slug/SKU tự sinh; không xóa cứng khi đã có hàng.
import type { z } from "zod";
import type { ProductCategory } from "@/generated/prisma/enums";
import { slugify } from "@/lib/slug";
import type { Db } from "../db";
import { assertCan } from "../auth/permissions";
import type { SessionUser } from "../auth/session";
import { isDbRule, isForeignKeyViolation, isNotFound, retryOnUniqueViolation } from "../db-errors";
import { matchingProductIds, matchingVariantIds } from "../search";
import { CatalogRuleError } from "./errors";
import {
  PRODUCT_CATEGORIES,
  productInputSchema,
  variantInputSchema,
  type ProductInput,
  type VariantInput,
} from "./schemas";

export type { ProductInput, VariantInput };

type VariantAttrs = { storage?: string | null; ram?: string | null; color?: string | null };

/** "8GB/256GB · Titan đen"; chỉ dung lượng → "256GB"; không có gì → "Mặc định". */
export function variantLabel(v: VariantAttrs): string {
  const spec = [v.ram, v.storage].filter(Boolean).join("/");
  const label = [spec, v.color].filter(Boolean).join(" · ");
  return label || "Mặc định";
}

function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const r = schema.safeParse(input);
  if (!r.success) throw new CatalogRuleError(r.error.issues[0]?.message ?? "Dữ liệu không hợp lệ");
  return r.data;
}

const HAS_STOCK = "Không thể đổi loại quản lý khi đã có hàng";

/** Lỗi DB dự đoán được → lỗi nghiệp vụ (hiện trên form) thay vì 500. */
async function mapDbErrors<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (isNotFound(e)) throw new CatalogRuleError("Không tìm thấy sản phẩm, vui lòng tải lại trang");
    if (isDbRule(e, "VARIANT_HAS_DEVICES")) throw new CatalogRuleError(HAS_STOCK);
    // Khóa ngoại là chốt cuối: máy/đơn vừa gắn vào biến thể ngay sau bước kiểm tra.
    if (isForeignKeyViolation(e)) throw new CatalogRuleError("Biến thể đã có máy hoặc đơn hàng, chỉ có thể ẩn");
    throw e;
  }
}

async function uniqueValue(base: string, exists: (candidate: string) => Promise<boolean>): Promise<string> {
  if (!(await exists(base))) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!(await exists(candidate))) return candidate;
  }
}

function skuBase(productName: string, v: VariantAttrs): string {
  return slugify([productName, v.storage, v.ram, v.color].filter(Boolean).join(" ")).toUpperCase() || "SKU";
}

async function uniqueSku(db: Db, productName: string, v: VariantAttrs): Promise<string> {
  return uniqueValue(skuBase(productName, v), async (sku) => !!(await db.productVariant.findUnique({ where: { sku } })));
}

export async function createProduct(
  db: Db,
  actor: SessionUser,
  input: ProductInput & { firstVariant: VariantInput },
): Promise<{ productId: string }> {
  assertCan(actor.role, "catalog.manage");
  const product = parse(productInputSchema, input);
  const variant = parse(variantInputSchema, input.firstVariant);
  // Slug/SKU tự sinh theo kiểu "kiểm tra rồi tạo": hai người tạo cùng tên một lúc có thể chọn trùng giá trị,
  // ràng buộc unique chặn lần sau → sinh lại và thử tiếp.
  const created = await retryOnUniqueViolation(async () => {
    const slug = await uniqueValue(slugify(product.name) || "san-pham", async (s) => !!(await db.product.findUnique({ where: { slug: s } })));
    const sku = await uniqueSku(db, product.name, variant);
    return db.product.create({
      data: { ...product, slug, variants: { create: { ...variant, sku } } },
      select: { id: true },
    });
  });
  return { productId: created.id };
}

/** Slug giữ nguyên khi đổi tên để link cũ không gãy. */
export async function updateProduct(
  db: Db,
  actor: SessionUser, productId: string, input: ProductInput): Promise<void> {
  assertCan(actor.role, "catalog.manage");
  const data = parse(productInputSchema, input);
  await mapDbErrors(() => db.product.update({ where: { id: productId }, data }));
}

export async function addVariant(
  db: Db,
  actor: SessionUser, productId: string, input: VariantInput): Promise<{ variantId: string }> {
  assertCan(actor.role, "catalog.manage");
  const variant = parse(variantInputSchema, input);
  return mapDbErrors(async () => {
    const product = await db.product.findUniqueOrThrow({ where: { id: productId }, select: { name: true } });
    const created = await retryOnUniqueViolation(async () => {
      const sku = await uniqueSku(db, product.name, variant);
      return db.productVariant.create({ data: { ...variant, sku, productId }, select: { id: true } });
    });
    return { variantId: created.id };
  });
}

/** SKU giữ nguyên khi sửa. */
export async function updateVariant(
  db: Db,
  actor: SessionUser, variantId: string, input: VariantInput): Promise<void> {
  assertCan(actor.role, "catalog.manage");
  const data = parse(variantInputSchema, input);
  await mapDbErrors(async () => {
    // Một câu UPDATE có điều kiện thay cho "đọc rồi ghi": giữ nguyên loại quản lý thì luôn được; đổi loại chỉ khi
    // biến thể chưa có máy và chưa có tồn. Trigger DB chặn nốt trường hợp máy được nhập đúng lúc đổi loại.
    const { count } = await db.productVariant.updateMany({
      where: {
        id: variantId,
        OR: [{ isSerialized: data.isSerialized }, { stockQty: 0, devices: { none: {} } }],
      },
      data,
    });
    if (count === 0) {
      const exists = await db.productVariant.findUnique({ where: { id: variantId }, select: { id: true } });
      if (!exists) throw new CatalogRuleError("Không tìm thấy sản phẩm, vui lòng tải lại trang");
      throw new CatalogRuleError(HAS_STOCK);
    }
  });
}

export async function deleteVariant(
  db: Db,
  actor: SessionUser, variantId: string): Promise<void> {
  assertCan(actor.role, "catalog.manage");
  await mapDbErrors(async () => {
    const v = await db.productVariant.findUniqueOrThrow({
      where: { id: variantId },
      select: { stockQty: true, _count: { select: { devices: true, orderItems: true, lots: true } } },
    });
    if (v._count.devices > 0 || v._count.orderItems > 0 || v._count.lots > 0 || v.stockQty > 0) {
      throw new CatalogRuleError("Biến thể đã có máy, đơn hàng hoặc lô nhập, chỉ có thể ẩn");
    }
    await db.productVariant.delete({ where: { id: variantId } });
  });
}

export async function setArchived(
  db: Db,
  actor: SessionUser,
  target: { productId: string } | { variantId: string },
  archived: boolean,
): Promise<void> {
  assertCan(actor.role, "catalog.manage");
  await mapDbErrors(async () => {
    if ("productId" in target) {
      await db.product.update({ where: { id: target.productId }, data: { archived } });
    } else {
      await db.productVariant.update({ where: { id: target.variantId }, data: { archived } });
    }
  });
}

export type ProductListItem = {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: ProductCategory;
  archived: boolean;
  variantCount: number;
  listedDeviceCount: number;
};

/** Số model theo loại (chip lọc ở trang Catalog); mặc định không tính model đã ẩn. */
export async function countProductsByCategory(
  db: Db,
  opts: { includeArchived?: boolean } = {},
): Promise<{ byCategory: Record<ProductCategory, number>; all: number }> {
  const groups = await db.product.groupBy({
    by: ["category"],
    where: opts.includeArchived ? {} : { archived: false },
    _count: { _all: true },
  });
  const byCategory = Object.fromEntries(PRODUCT_CATEGORIES.map((c) => [c, 0])) as Record<ProductCategory, number>;
  for (const g of groups) byCategory[g.category] = g._count._all;
  return { byCategory, all: groups.reduce((n, g) => n + g._count._all, 0) };
}

export async function listProducts(
  db: Db,
  filter: { q?: string; category?: ProductCategory; includeArchived?: boolean },
): Promise<ProductListItem[]> {
  const ids = filter.q?.trim() ? await matchingProductIds(db, filter.q) : null;
  const rows = await db.product.findMany({
    where: {
      ...(filter.category && { category: filter.category }),
      ...(!filter.includeArchived && { archived: false }),
      ...(ids && { id: { in: ids } }),
    },
    orderBy: { name: "asc" },
    include: {
      variants: { select: { archived: true, _count: { select: { devices: { where: { status: "LISTED" } } } } } },
    },
  });
  return rows.map((p) => ({
      id: p.id,
      slug: p.slug,
      name: p.name,
      brand: p.brand,
      category: p.category,
      archived: p.archived,
      variantCount: p.variants.filter((v) => filter.includeArchived || !v.archived).length,
      listedDeviceCount: p.variants.reduce((n, v) => n + v._count.devices, 0),
    }));
}

export type VariantDetail = {
  id: string;
  sku: string;
  storage: string | null;
  ram: string | null;
  color: string | null;
  label: string;
  isSerialized: boolean;
  referencePrice: bigint | null;
  newPrice: bigint | null;
  stockQty: number;
  archived: boolean;
  deviceCount: number;
  listedDeviceCount: number;
  canDelete: boolean;
};

export type ProductDetail = {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: ProductCategory;
  archived: boolean;
  variants: VariantDetail[];
};

export async function getProduct(db: Db, productId: string): Promise<ProductDetail | null> {
  const p = await db.product.findUnique({
    where: { id: productId },
    include: {
      variants: {
        orderBy: { createdAt: "asc" },
        include: { _count: { select: { devices: true, orderItems: true, lots: true } } },
      },
    },
  });
  if (!p) return null;

  const listed = await db.device.groupBy({
    by: ["variantId"],
    where: { variantId: { in: p.variants.map((v) => v.id) }, status: "LISTED" },
    _count: { _all: true },
  });
  const listedBy = new Map(listed.map((r) => [r.variantId, r._count._all]));

  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    brand: p.brand,
    category: p.category,
    archived: p.archived,
    variants: p.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      storage: v.storage,
      ram: v.ram,
      color: v.color,
      label: variantLabel(v),
      isSerialized: v.isSerialized,
      referencePrice: v.referencePrice,
      newPrice: v.newPrice,
      stockQty: v.stockQty,
      archived: v.archived,
      deviceCount: v._count.devices,
      listedDeviceCount: listedBy.get(v.id) ?? 0,
      canDelete: v._count.devices === 0 && v._count.orderItems === 0 && v._count.lots === 0 && v.stockQty === 0,
    })),
  };
}

export type VariantSearchResult = {
  variantId: string;
  productName: string;
  label: string;
  category: ProductCategory;
  isSerialized: boolean;
  referencePrice: bigint | null;
  newPrice: bigint | null;
};

/** Tìm biến thể để chọn khi nhập máy/bán hàng. Không dấu, bỏ khoảng trắng; tối đa 20 kết quả. */
export async function searchVariants(
  db: Db,
  q: string,
  opts: { serializedOnly?: boolean; accessoryOnly?: boolean } = {},
): Promise<VariantSearchResult[]> {
  const ids = await matchingVariantIds(db, q, { ...opts, visibleOnly: true });
  if (ids.length === 0) return [];
  const rows = await db.productVariant.findMany({
    where: { id: { in: ids } },
    include: { product: { select: { name: true, brand: true, category: true } } },
    orderBy: [{ product: { name: "asc" } }, { createdAt: "asc" }, { id: "asc" }],
    take: 20,
  });
  return rows.map((v) => ({
    variantId: v.id,
    productName: v.product.name,
    label: variantLabel(v),
    category: v.product.category,
    isSerialized: v.isSerialized,
    referencePrice: v.referencePrice,
    newPrice: v.newPrice,
  }));
}
