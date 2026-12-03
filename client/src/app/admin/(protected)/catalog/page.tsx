import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Plus, Search } from "lucide-react";
import { FilterChips, ListHead, PageHeader, StatusBadge } from "@/components/admin/ui";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ProductCategory } from "@/generated/prisma/enums";
import { requirePermission } from "@/lib/auth/dal";
import { prisma } from "@/server/db";
import { listProducts } from "@/server/catalog/products";
import { CATEGORY_LABEL, PRODUCT_CATEGORIES } from "@/server/catalog/schemas";

export const metadata: Metadata = { title: "Catalog" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
const GRID = "md:grid-cols-[2.4fr_1fr_1.1fr_0.8fr_1fr_1fr_24px]";

export default async function CatalogPage({ searchParams }: PageProps<"/admin/catalog">) {
  await requirePermission("catalog.manage");
  const sp = await searchParams;
  const q = one(sp.q) ?? "";
  const categoryParam = one(sp.category);
  const category = PRODUCT_CATEGORIES.includes(categoryParam as ProductCategory)
    ? (categoryParam as ProductCategory)
    : undefined;
  const includeArchived = one(sp.archived) === "1";

  const [products, byCategory] = await Promise.all([
    listProducts(prisma, { q, category, includeArchived }),
    prisma.product.groupBy({
      by: ["category"],
      where: includeArchived ? {} : { archived: false },
      _count: { _all: true },
    }),
  ]);
  const countOf = (c: ProductCategory) => byCategory.find((r) => r.category === c)?._count._all ?? 0;
  const allCount = byCategory.reduce((n, r) => n + r._count._all, 0);
  const href = (c: ProductCategory | undefined) => {
    const qs = new URLSearchParams({ ...(q && { q }), ...(c && { category: c }), ...(includeArchived && { archived: "1" }) });
    return `/admin/catalog${qs.size ? `?${qs}` : ""}`;
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Quản lý / Catalog"
        title="Catalog"
        description="Mỗi model có nhiều biến thể (dung lượng, màu). Máy trong kho gắn vào một biến thể."
        actions={
          <Link href="/admin/catalog/moi" className={buttonVariants({ className: "h-11 gap-2 rounded-xl px-4 font-bold" })}>
            <Plus aria-hidden /> Thêm model
          </Link>
        }
      />

      <FilterChips
        label="Loại sản phẩm"
        items={[
          { href: href(undefined), label: "Tất cả", count: allCount, active: !category },
          ...PRODUCT_CATEGORIES.filter((c) => countOf(c) > 0 || c === category).map((c) => ({
            href: href(c),
            label: CATEGORY_LABEL[c],
            count: countOf(c),
            active: c === category,
          })),
        ]}
      />

      <section aria-label="Danh sách model" className="overflow-hidden rounded-2xl border bg-card">
        <form method="get" className="flex flex-wrap items-center gap-2 border-b p-3 md:gap-3 md:px-4">
          {category && <input type="hidden" name="category" value={category} />}
          <label className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              name="q"
              defaultValue={q}
              placeholder="Tìm tên model hoặc hãng"
              aria-label="Tìm model"
              className="h-11 rounded-xl pl-10 text-base"
            />
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" name="archived" value="1" defaultChecked={includeArchived} className="size-5 accent-brand" />
            Hiện mục đã ẩn
          </label>
          <button type="submit" className={buttonVariants({ variant: "outline", className: "h-11 rounded-xl px-4" })}>
            Lọc
          </button>
        </form>

        {products.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted-foreground">Chưa có model nào phù hợp.</p>
        ) : (
          <>
            <ListHead grid={GRID}>
              <span>Model</span>
              <span>Hãng</span>
              <span>Loại</span>
              <span className="text-right">Biến thể</span>
              <span className="text-right">Máy đang bán</span>
              <span>Trên website</span>
              <span />
            </ListHead>
            <ul>
              {products.map((p) => (
                <li key={p.id} className={`relative border-t first:border-t-0 hover:bg-[#f8faf9] ${p.archived ? "text-muted-foreground" : ""}`}>
                  <div className={`grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 md:px-5 ${GRID}`}>
                    <span className="flex min-w-0 items-center gap-3">
                      <span
                        aria-hidden
                        className="inline-flex size-10 shrink-0 items-center justify-center rounded-[10px] border bg-muted font-extrabold text-muted-foreground"
                      >
                        {p.brand.charAt(0).toUpperCase()}
                      </span>
                      <span className="min-w-0">
                        <Link href={`/admin/catalog/${p.id}`} className="font-bold after:absolute after:inset-0">
                          {p.name}
                        </Link>
                        <span className="block text-[13px] text-muted-foreground md:hidden">
                          {p.brand} · {CATEGORY_LABEL[p.category]} · {p.variantCount} biến thể
                        </span>
                      </span>
                    </span>
                    <span className="hidden text-sm md:block">{p.brand}</span>
                    <span className="hidden text-sm text-muted-foreground md:block">{CATEGORY_LABEL[p.category]}</span>
                    <span className="hidden text-right font-mono text-sm md:block">{p.variantCount}</span>
                    <span className="col-start-2 row-start-1 text-right font-mono text-sm md:col-start-auto md:row-start-auto">
                      <span className={p.listedDeviceCount === 0 ? "text-muted-foreground" : "font-semibold"}>{p.listedDeviceCount}</span>
                      <span className="text-xs text-muted-foreground md:hidden"> đang bán</span>
                    </span>
                    <span className="col-start-2 justify-self-end md:col-start-auto md:justify-self-start">
                      <StatusBadge tone={p.archived ? "off" : "ok"}>{p.archived ? "Đã ẩn" : "Hiển thị"}</StatusBadge>
                    </span>
                    <ChevronRight className="hidden size-5 text-muted-foreground md:block" aria-hidden />
                  </div>
                </li>
              ))}
            </ul>
            <p className="border-t px-4 py-3 text-[13px] text-muted-foreground md:px-5">
              <span className="font-mono">{products.length}</span> model · sắp theo tên
            </p>
          </>
        )}
      </section>
    </div>
  );
}
