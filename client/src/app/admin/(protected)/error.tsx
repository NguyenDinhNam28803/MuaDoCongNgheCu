"use client";

import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";

/**
 * Lỗi bất ngờ trong trang quản trị (mất kết nối DB, lỗi chưa lường trước). Giữ khung admin và menu, cho thử lại;
 * mã lỗi (digest) để đối chiếu với log máy chủ — nội dung lỗi thật không hiện ra trình duyệt.
 */
export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-2xl border bg-card p-5">
      <h1 className="text-lg font-extrabold">Có lỗi khi tải trang này</h1>
      <p className="text-sm text-muted-foreground">
        Thao tác vừa rồi có thể chưa được lưu. Bấm Thử lại; nếu vẫn lỗi, báo cho người quản trị kèm mã lỗi bên dưới.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={reset} className="h-11">
          Thử lại
        </Button>
        <Link href="/admin" className={buttonVariants({ variant: "outline", className: "h-11" })}>
          Về trang tổng quan
        </Link>
      </div>
      {error.digest && <p className="font-mono text-xs text-muted-foreground">Mã lỗi: {error.digest}</p>}
    </div>
  );
}
