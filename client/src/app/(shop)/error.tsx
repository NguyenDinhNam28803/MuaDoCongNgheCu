"use client";

import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";

/** Lỗi bất ngờ trên website: giữ header/footer của shop, cho thử lại thay vì màn hình lỗi trắng. */
export default function ShopError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-4 py-16 text-center">
      <h1 className="text-2xl font-extrabold">Trang đang gặp sự cố</h1>
      <p className="max-w-md text-muted-foreground">
        Xin lỗi, có lỗi khi tải trang. Bạn thử lại sau ít phút hoặc gọi trực tiếp cho cửa hàng.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button type="button" onClick={reset} className="h-11 rounded-xl px-5">
          Thử lại
        </Button>
        <Link href="/" className={buttonVariants({ variant: "outline", className: "h-11 rounded-xl px-5" })}>
          Về trang chủ
        </Link>
      </div>
      {error.digest && <p className="text-xs text-muted-foreground">Mã lỗi: {error.digest}</p>}
    </div>
  );
}
