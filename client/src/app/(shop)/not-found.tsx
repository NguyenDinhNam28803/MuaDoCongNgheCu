import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, Phone, Search, SearchX } from "lucide-react";
import { DeviceGrid } from "@/components/shop/device-card";
import { buttonVariants } from "@/components/ui/button";
import { homeData, shopInfo } from "@/lib/shop-data";

/**
 * 404 của website: nằm trong khung shop (header/footer), lời lẽ cho khách, và không để khách "cụt đường":
 * ô tìm (form GET, chạy cả khi không có JS) + vài máy đang bán (dùng lại dữ liệu trang chủ đã cache, không thêm truy vấn).
 */
export default function ShopNotFound() {
  return (
    <div className="flex flex-col gap-10 py-6 sm:py-10">
      <div className="mx-auto flex max-w-lg flex-col items-center gap-4 text-center">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-soft text-brand" aria-hidden>
          <SearchX className="size-7" />
        </span>
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Không tìm thấy trang</h1>
        <p className="text-muted-foreground">
          Máy này có thể đã được bán hoặc đường dẫn không còn đúng. Bạn thử tìm máy khác, hoặc xem các máy đang bán bên dưới.
        </p>
        <form action="/may" method="get" role="search" className="flex h-14 w-full items-center gap-2 rounded-full border bg-card py-1.5 pr-1.5 pl-4">
          <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          <input
            name="q"
            type="search"
            aria-label="Tìm máy"
            placeholder="Tìm iPhone 13, MacBook…"
            className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
          />
          <button type="submit" className="h-11 shrink-0 rounded-full bg-brand px-5 font-bold text-white hover:bg-brand-ink">
            Tìm
          </button>
        </form>
        <div className="flex flex-wrap justify-center gap-2">
          <Link href="/may" className={buttonVariants({ className: "h-11 rounded-xl px-5" })}>
            Xem máy đang bán
          </Link>
          <Link href="/" className={buttonVariants({ variant: "outline", className: "h-11 rounded-xl px-5" })}>
            Về trang chủ
          </Link>
        </div>
      </div>

      <Suspense fallback={null}>
        <Suggestions />
      </Suspense>
    </div>
  );
}

async function Suggestions() {
  const [{ latest }, shop] = await Promise.all([homeData(), shopInfo()]);
  return (
    <>
      {latest.length > 0 && (
        <section aria-labelledby="on-sale" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="on-sale" className="text-xl font-extrabold tracking-tight sm:text-2xl">
              Máy đang bán
            </h2>
            <Link href="/may" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold hover:text-brand">
              Xem tất cả
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
          <DeviceGrid items={latest.slice(0, 4)} reveal />
        </section>
      )}
      <p className="text-center text-sm text-muted-foreground">
        Cần tìm máy cụ thể? Gọi{" "}
        <a href={`tel:${shop.phone}`} className="inline-flex min-h-11 items-center gap-1 font-semibold text-foreground underline">
          <Phone className="size-3.5" aria-hidden />
          {shop.phone}
        </a>{" "}
        — cửa hàng tìm giúp bạn.
      </p>
    </>
  );
}
