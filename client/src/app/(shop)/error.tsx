"use client";

import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";

/**
 * Lỗi bất ngờ trên website: giữ header/footer của shop, cùng bố cục với trang 404, cho thử lại.
 * Cố ý không gợi ý máy ở đây: dữ liệu máy có thể chính là thứ đang lỗi.
 */
export default function ShopError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="mx-auto flex max-w-lg flex-col items-center gap-4 py-10 text-center sm:py-16">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-warn-soft text-warn-ink" aria-hidden>
        <TriangleAlert className="size-7" />
      </span>
      <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Trang đang gặp sự cố</h1>
      <p className="text-muted-foreground">Xin lỗi, có lỗi khi tải trang. Bạn thử lại sau ít phút hoặc gọi trực tiếp cho cửa hàng.</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button type="button" onClick={reset} className="h-11 rounded-xl px-5">
          Thử lại
        </Button>
        <Link href="/may" className={buttonVariants({ variant: "outline", className: "h-11 rounded-xl px-5" })}>
          Xem máy đang bán
        </Link>
        <Link href="/" className={buttonVariants({ variant: "ghost", className: "h-11 rounded-xl px-5" })}>
          Về trang chủ
        </Link>
      </div>
      {error.digest && <p className="text-xs text-muted-foreground">Mã lỗi: {error.digest}</p>}
    </div>
  );
}
