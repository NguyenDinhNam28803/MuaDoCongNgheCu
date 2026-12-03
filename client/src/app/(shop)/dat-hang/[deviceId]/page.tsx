import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { deviceHref } from "@/components/shop/device-card";
import { buttonVariants } from "@/components/ui/button";
import { BadgeCheck, CalendarClock, PhoneCall, Store } from "lucide-react";
import { conditionBadges } from "@/components/shop/device-card";
import { holdText } from "@/lib/hold-text";
import { formatVnd } from "@/lib/money";
import { daysIn } from "@/lib/policy";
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

  const returnDays = daysIn(shop.returnText);
  const steps = [
    { icon: PhoneCall, title: "Cửa hàng gọi xác nhận", text: `Trong giờ mở cửa (${shop.hours}), thường trong vài phút.` },
    { icon: CalendarClock, title: `Giữ máy ${holdText(shop.holdMinutes)}`, text: "Máy được gỡ khỏi website, không bán cho người khác." },
    { icon: Store, title: "Xem máy rồi mới trả tiền", text: "Kiểm tra máy tận tay; không ưng thì không mua, không mất phí." },
  ];

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <Link href={deviceHref(d)} className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-muted-foreground hover:text-foreground">
        ← Xem lại máy
      </Link>
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-10">
        {/* Thẻ tóm tắt: trên điện thoại nằm trên form, màn rộng nằm cột phải và dính khi cuộn. */}
        <aside aria-label="Máy bạn đặt" className="flex flex-col gap-3 rounded-3xl border bg-card p-4 lg:sticky lg:top-24 lg:col-start-2 lg:row-start-1">
          <div className="flex gap-3 lg:flex-col">
            {d.coverPhotoUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- ảnh thật từ kho R2/S3
              <img
                src={d.coverThumbUrl ?? d.coverPhotoUrl}
                alt=""
                className="size-20 shrink-0 rounded-xl border object-cover lg:aspect-square lg:size-auto lg:w-full lg:rounded-2xl"
              />
            )}
            <div className="flex flex-col justify-center gap-1">
              <h1 className="text-lg font-extrabold leading-tight">
                {d.productName} <span className="font-medium text-muted-foreground">{d.variantLabel}</span>
              </h1>
              <p className="text-xl font-extrabold text-brand">{formatVnd(d.listPrice)}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {conditionBadges(d).map((b) => (
              <span key={b.text} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${b.className}`}>
                {b.text}
              </span>
            ))}
            {d.batteryPct !== null && d.condition === "USED" && (
              <span className="rounded-full bg-muted px-2.5 py-0.5 font-mono text-xs">Pin {d.batteryPct}%</span>
            )}
          </div>
          <p className="flex gap-2 rounded-xl bg-brand-soft px-3 py-2.5 text-[13px] leading-relaxed text-brand-ink">
            <BadgeCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              {returnDays && <strong className="block">Đổi trả trong {returnDays} ngày</strong>}
              {shop.returnText}
            </span>
          </p>
        </aside>

        <div className="flex flex-col gap-6 lg:col-start-1 lg:row-start-1">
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

          <section aria-labelledby="after-order" className="flex flex-col gap-3">
            <h2 id="after-order" className="text-lg font-extrabold">
              Sau khi đặt
            </h2>
            <ol className="grid gap-2.5 sm:grid-cols-3">
              {steps.map((st, i) => (
                <li key={st.title} className="flex gap-3 rounded-2xl border bg-card p-3.5 sm:flex-col sm:gap-2">
                  <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-ink" aria-hidden>
                    <st.icon className="size-4.5" />
                  </span>
                  <span>
                    <span className="block font-bold">
                      <span className="font-mono text-brand">{i + 1}.</span> {st.title}
                    </span>
                    <span className="text-[13px] leading-relaxed text-muted-foreground">{st.text}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
