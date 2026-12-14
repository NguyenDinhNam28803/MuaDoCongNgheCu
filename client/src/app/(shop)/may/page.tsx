import type { Metadata } from "next";
import Link from "next/link";
import { DeviceListSkeleton, Reveal } from "@/components/shop/skeletons";
import type { ReactNode } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { DeviceGrid } from "@/components/shop/device-card";
import { SortSelect } from "@/components/shop/sort-select";
import { categoryCounts, deviceList } from "@/lib/shop-data";
import {
  CATEGORIES,
  CONDITION_FILTER_LABEL,
  SORTS,
  activeFilters,
  clearFiltersHref,
  filterHref,
  listParams,
  parseFilters,
  type ShopFilters,
} from "@/lib/shop-filters";
import { CATEGORY_LABEL } from "@/server/catalog/schemas";
import { SHOP_PAGE_SIZE } from "@/server/shop/queries";

export const metadata: Metadata = {
  title: "Tất cả máy đang bán",
  description: "Điện thoại, laptop, máy tính bảng mới và đã qua sử dụng, có báo cáo kiểm định từng máy.",
  // Mọi biến thể bộ lọc/trang (?q=, ?min=, ?page=) quy về một trang gốc cho công cụ tìm kiếm, tránh trùng lặp.
  alternates: { canonical: "/may" },
};

const FORM_ID = "bo-loc-form";

/** Khoảng giá chọn nhanh: giống "Mua theo tầm giá" ở trang chủ. */
const PRICE_PRESETS = [
  { label: "Dưới 5 triệu", min: undefined, max: "5tr" },
  { label: "5 – 10 triệu", min: "5tr", max: "10tr" },
  { label: "10 – 20 triệu", min: "10tr", max: "20tr" },
  { label: "Trên 20 triệu", min: "20tr", max: undefined },
] as const;

const legend = "float-left mb-2 w-full text-xs font-bold tracking-wide text-muted-foreground uppercase";
const fieldset = "min-w-0 border-t py-4 first:border-t-0 first:pt-1";

function RadioRow({ name, value, checked, children, count }: { name: string; value: string; checked: boolean; children: ReactNode; count?: number }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 text-[15px] has-checked:bg-brand-soft has-checked:font-bold has-checked:text-brand-ink hover:bg-muted">
      <input type="radio" name={name} value={value} defaultChecked={checked} className="size-[18px] shrink-0 accent-brand" />
      <span>{children}</span>
      {count !== undefined && <span className="ml-auto font-mono text-xs text-muted-foreground">{count}</span>}
    </label>
  );
}

function FilterPanel({ f, counts }: { f: ShopFilters; counts: Awaited<ReturnType<typeof categoryCounts>> }) {
  return (
    // Điện thoại: ẩn, chỉ hiện khi URL có #bo-loc (nút "Lọc") → chạy cả khi không có JavaScript.
    <aside
      id="bo-loc"
      aria-label="Lọc máy"
      className="max-lg:hidden max-lg:target:fixed max-lg:target:inset-0 max-lg:target:z-50 max-lg:target:block lg:sticky lg:top-4 lg:self-start"
    >
      <a href="#" tabIndex={-1} aria-hidden className="absolute inset-0 bg-ink/55 lg:hidden" />
      <form
        id={FORM_ID}
        method="get"
        action="/may"
        className="flex flex-col bg-card max-lg:absolute max-lg:inset-x-0 max-lg:bottom-0 max-lg:max-h-[90dvh] max-lg:rounded-t-3xl max-lg:shadow-2xl lg:rounded-2xl lg:border"
      >
        <div className="flex items-center justify-between gap-2 px-5 pt-4 pb-2 lg:px-4">
          <h2 className="flex items-center gap-2 text-lg font-extrabold">
            <SlidersHorizontal className="size-[18px]" aria-hidden />
            Lọc máy
          </h2>
          <a href="#" aria-label="Đóng bộ lọc" className="inline-flex size-11 items-center justify-center rounded-xl hover:bg-muted lg:hidden">
            <X className="size-5" aria-hidden />
          </a>
        </div>

        <div className="overflow-y-auto px-5 lg:px-4">
          {f.q && <input type="hidden" name="q" value={f.q} />}
          <fieldset className={fieldset}>
            <legend className={legend}>Loại máy</legend>
            <div className="clear-both flex flex-col gap-0.5">
              <RadioRow name="category" value="" checked={!f.category} count={counts.ALL}>
                Tất cả
              </RadioRow>
              {CATEGORIES.map((c) => (
                <RadioRow key={c} name="category" value={c} checked={f.category === c} count={counts[c]}>
                  {CATEGORY_LABEL[c]}
                </RadioRow>
              ))}
            </div>
          </fieldset>

          <fieldset className={fieldset}>
            <legend className={legend}>Tình trạng</legend>
            <div className="clear-both flex flex-col gap-0.5">
              <RadioRow name="condition" value="" checked={!f.condition}>
                Mới &amp; đã dùng
              </RadioRow>
              {(["USED", "NEW"] as const).map((c) => (
                <RadioRow key={c} name="condition" value={c} checked={f.condition === c}>
                  {CONDITION_FILTER_LABEL[c]}
                </RadioRow>
              ))}
            </div>
          </fieldset>

          <fieldset className={fieldset}>
            <legend className={legend}>Hạng máy cũ</legend>
            <div className="clear-both grid grid-cols-4 gap-1.5">
              {(["", "A", "B", "C"] as const).map((g) => (
                <label
                  key={g || "all"}
                  className="flex min-h-11 cursor-pointer items-center justify-center rounded-full border-[1.5px] bg-card text-sm font-semibold has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-ring hover:border-ink"
                >
                  <input type="radio" name="grade" value={g} defaultChecked={(f.grade ?? "") === g} className="sr-only" />
                  {g ? (<><span className="lg:sr-only">Hạng&nbsp;</span>{g}</>) : "Mọi"}
                </label>
              ))}
            </div>
            <Link href="/chinh-sach#hang-may" className="mt-1 inline-flex min-h-11 items-center text-[13px] font-semibold text-brand hover:underline">
              Hạng A, B, C khác nhau thế nào?
            </Link>
          </fieldset>

          <fieldset className={fieldset}>
            <legend className={legend}>Khoảng giá</legend>
            <div className="clear-both grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
                Giá từ
                <input name="min" defaultValue={f.minRaw} placeholder="vd 5tr" className="h-11 w-full rounded-xl border-[1.5px] border-input bg-card px-3 font-mono text-sm text-foreground" />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
                Giá đến
                <input name="max" defaultValue={f.maxRaw} placeholder="vd 15tr" className="h-11 w-full rounded-xl border-[1.5px] border-input bg-card px-3 font-mono text-sm text-foreground" />
              </label>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {PRICE_PRESETS.map((p) => {
                const active = (f.minPrice ? f.minRaw : "") === (p.min ?? "") && (f.maxPrice ? f.maxRaw : "") === (p.max ?? "");
                return (
                  <Link
                    key={p.label}
                    href={filterHref(f, { min: p.min, max: p.max })}
                    aria-current={active ? "true" : undefined}
                    className={`inline-flex min-h-11 items-center rounded-full border-[1.5px] px-3.5 text-[13px] font-semibold ${
                      active ? "border-ink bg-ink text-white" : "bg-card hover:border-ink"
                    }`}
                  >
                    {p.label}
                  </Link>
                );
              })}
            </div>
          </fieldset>
        </div>

        <div className="flex gap-2 border-t px-5 py-3 max-lg:pb-5 lg:border-t-0 lg:px-4 lg:pt-1 lg:pb-4">
          <Link href={clearFiltersHref(f)} className="inline-flex h-11 flex-1 items-center justify-center rounded-xl border-[1.5px] bg-card text-sm font-bold hover:border-ink lg:hidden">
            Xóa lọc
          </Link>
          <button type="submit" className="h-11 flex-[2] rounded-xl bg-brand text-sm font-bold text-white hover:bg-brand-ink lg:flex-1">
            Áp dụng
          </button>
        </div>
      </form>
    </aside>
  );
}

async function Results({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const f = parseFilters(await searchParams);
  const [{ items, total }, counts] = await Promise.all([deviceList(listParams(f)), categoryCounts()]);
  const pages = Math.max(1, Math.ceil(total / SHOP_PAGE_SIZE));
  const chips = activeFilters(f);
  const filterCount = chips.filter((c) => c.key !== "q").length;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <p className="font-mono text-xs font-semibold tracking-widest text-brand uppercase">Máy đang bán</p>
        <h1 className="text-3xl font-extrabold tracking-tight">
          {f.q ? `Kết quả cho “${f.q}”` : f.category ? CATEGORY_LABEL[f.category] : "Tất cả máy đang bán"}
        </h1>
        <p className="text-muted-foreground">
          <span>{total} máy</span> · mỗi máy có hộ chiếu kiểm định
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start">
        <FilterPanel f={f} counts={counts} />

        <section aria-label="Kết quả" className="flex min-w-0 flex-col gap-4">
          <div className="sticky top-0 z-10 -mx-4 flex gap-2 bg-background px-4 py-2 lg:static lg:mx-0 lg:justify-end lg:p-0">
            <a
              href="#bo-loc"
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-ink px-4 text-sm font-bold text-white lg:hidden"
            >
              <SlidersHorizontal className="size-[18px]" aria-hidden />
              Lọc
              {filterCount > 0 && <span className="rounded-full bg-brand px-1.5 font-mono text-xs">{filterCount}</span>}
            </a>
            <div className="flex-1 lg:flex-none">
              <SortSelect form={FORM_ID} value={f.sort ?? "newest"} options={SORTS} />
            </div>
          </div>

          {chips.length > 0 && (
            <div aria-label="Bộ lọc đang bật" role="group" className="-mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:px-0">
              {chips.map((c) => (
                <Link
                  key={c.key}
                  href={c.href}
                  aria-label={`Bỏ lọc ${c.label}`}
                  className="chip-in group inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-brand-soft py-0.5 pr-1 pl-3 text-[13px] font-bold whitespace-nowrap text-brand-ink"
                >
                  {c.label}
                  <span className="inline-flex size-7 items-center justify-center rounded-full group-hover:bg-brand group-hover:text-white">
                    <X className="size-3.5" aria-hidden />
                  </span>
                </Link>
              ))}
              {filterCount > 0 && (
                <Link href={clearFiltersHref(f)} className="inline-flex min-h-11 shrink-0 items-center px-1.5 text-[13px] font-bold text-brand hover:underline">
                  Xóa tất cả
                </Link>
              )}
            </div>
          )}

          {items.length === 0 ? (
            <div className="rounded-2xl border bg-card p-6 text-center">
              <p className="font-semibold">Chưa có máy phù hợp.</p>
              <p className="text-sm text-muted-foreground">Thử bỏ bớt bộ lọc, hoặc gọi cho cửa hàng để được tìm giúp.</p>
            </div>
          ) : (
            <DeviceGrid items={items} className="lg:grid-cols-3" />
          )}

          {pages > 1 && (
            <nav aria-label="Phân trang" className="flex flex-wrap items-center justify-center gap-2">
              {f.page! > 1 && (
                <Link href={filterHref(f, { page: f.page! - 1 })} className="flex h-11 items-center rounded-xl border-[1.5px] bg-card px-4 text-sm font-semibold">
                  ← Trước
                </Link>
              )}
              {Array.from({ length: pages }, (_, i) => i + 1)
                .filter((p) => Math.abs(p - f.page!) <= 2 || p === 1 || p === pages)
                .map((p) => (
                  <Link
                    key={p}
                    href={filterHref(f, { page: p })}
                    aria-current={p === f.page ? "page" : undefined}
                    className={`flex size-11 items-center justify-center rounded-xl font-mono text-sm font-bold ${p === f.page ? "bg-ink text-white" : "border-[1.5px] bg-card"}`}
                  >
                    {p}
                  </Link>
                ))}
              {f.page! < pages && (
                <Link href={filterHref(f, { page: f.page! + 1 })} className="flex h-11 items-center rounded-xl border-[1.5px] bg-card px-4 text-sm font-semibold">
                  Sau →
                </Link>
              )}
            </nav>
          )}
        </section>
      </div>
    </div>
  );
}

export default function DeviceListPage({ searchParams }: PageProps<"/may">) {
  return (
    <Reveal fallback={<DeviceListSkeleton />}>
      <Results searchParams={searchParams} />
    </Reveal>
  );
}
