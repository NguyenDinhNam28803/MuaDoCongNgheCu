import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { deviceHref } from "@/components/shop/device-card";
import { buttonVariants } from "@/components/ui/button";
import { formatVnd } from "@/lib/money";
import { shopInfo } from "@/lib/shop-data";
import { prisma } from "@/server/db";
import { bankConfigured } from "@/server/orders/vietqr";
import { getPublicDevice } from "@/server/shop/queries";
import { OrderForm } from "./order-form";

export const metadata: Metadata = { title: "Đặt giữ máy", robots: { index: false, follow: false } };

export default function PlaceOrderPage({ params }: PageProps<"/dat-hang/[deviceId]">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Đang tải…</p>}>
      <PlaceOrder params={params} />
    </Suspense>
  );
}

async function PlaceOrder({ params }: { params: PageProps<"/dat-hang/[deviceId]">["params"] }) {
  const { deviceId } = await params;
  await connection(); // dữ liệu theo từng request (trạng thái giữ máy tính theo giờ hiện tại)
  // Đọc trực tiếp (không cache): khách phải thấy đúng máy còn hay đã có người giữ.
  const [d, shop] = await Promise.all([getPublicDevice(prisma, deviceId.slice(0, 40)), shopInfo()]);
  if (!d) notFound();

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-5">
      <Link href={deviceHref(d)} className="text-sm font-semibold text-muted-foreground">
        ← Xem lại máy
      </Link>
      <div className="flex gap-3 rounded-2xl border bg-card p-3.5">
        {d.coverPhotoUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- ảnh thật từ kho R2/S3
          <img src={d.coverThumbUrl ?? d.coverPhotoUrl} alt="" className="size-20 shrink-0 rounded-xl border object-cover" />
        )}
        <div className="flex flex-col justify-center">
          <h1 className="text-lg font-extrabold leading-tight">
            {d.productName} <span className="font-medium text-muted-foreground">{d.variantLabel}</span>
          </h1>
          <p className="text-xl font-extrabold text-brand">{formatVnd(d.listPrice)}</p>
        </div>
      </div>

      {d.status === "available" ? (
        <OrderForm deviceId={d.id} holdMinutes={shop.holdMinutes} bankEnabled={bankConfigured(shop)} />
      ) : (
        <div className="flex flex-col gap-3 rounded-2xl bg-warn-soft p-4 text-warn-ink">
          <p className="font-semibold">{d.status === "reserved" ? "Máy đang có khách giữ." : "Máy đã bán."}</p>
          <p className="text-sm">Bạn gọi {shop.phone} để xếp hàng chờ hoặc xem máy tương tự.</p>
          <Link href="/may" className={buttonVariants({ variant: "outline", className: "self-start rounded-xl" })}>
            Xem máy khác
          </Link>
        </div>
      )}
    </div>
  );
}
