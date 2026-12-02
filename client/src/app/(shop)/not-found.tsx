import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

/** 404 của website: nằm trong khung shop (có header/footer), lời lẽ cho khách, dẫn về chỗ còn máy để xem. */
export default function ShopNotFound() {
  return (
    <div className="flex flex-col items-center gap-4 py-16 text-center">
      <h1 className="text-2xl font-extrabold">Không tìm thấy trang</h1>
      <p className="max-w-md text-muted-foreground">
        Máy này có thể đã được bán hoặc đường dẫn không còn đúng. Bạn xem các máy đang bán hoặc gọi cho cửa hàng nhé.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Link href="/may" className={buttonVariants({ className: "h-11 rounded-xl px-5" })}>
          Xem máy đang bán
        </Link>
        <Link href="/" className={buttonVariants({ variant: "outline", className: "h-11 rounded-xl px-5" })}>
          Về trang chủ
        </Link>
      </div>
    </div>
  );
}
