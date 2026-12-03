import Link from "next/link";
import { Wordmark } from "@/components/brand/logo";
import { ShopHeader } from "@/components/shop/shop-header";
import { MapPin, MessageCircle, Phone } from "lucide-react";
import { mapsUrl } from "@/lib/maps";
import { shopInfo } from "@/lib/shop-data";
import { CATEGORY_LABEL } from "@/server/catalog/schemas";

const footHead = "mb-2 text-xs font-bold tracking-wide text-muted-foreground uppercase";
const footLink = "inline-flex min-h-11 items-center hover:text-brand"; // vùng chạm ≥ 44px

export default async function ShopLayout({ children }: LayoutProps<"/">) {
  const shop = await shopInfo();
  const map = mapsUrl(shop.address);
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <ShopHeader shop={{ name: shop.name, phone: shop.phone, zalo: shop.zalo, hours: shop.hours }} />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>

      <footer className="border-t bg-surface">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-8 px-4 py-10 text-sm leading-relaxed lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div className="col-span-2 flex flex-col gap-1.5 lg:col-span-1">
            <Wordmark name={shop.name} className="text-xl" />
            <p className="text-muted-foreground">{shop.address}</p>
            <p className="text-muted-foreground">{shop.hours}</p>
            {map && (
              <a
                href={map}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1.5 inline-flex min-h-11 items-center gap-2 self-start rounded-xl border-[1.5px] bg-card px-4 font-bold hover:border-ink"
              >
                <MapPin className="size-[18px]" aria-hidden />
                Chỉ đường
              </a>
            )}
          </div>
          <nav aria-label="Danh mục">
            <h2 className={footHead}>Danh mục</h2>
            <ul className="flex flex-col">
              {(["PHONE", "LAPTOP", "TABLET", "WATCH"] as const).map((c) => (
                <li key={c}>
                  <Link href={`/may?category=${c}`} className={footLink}>
                    {CATEGORY_LABEL[c]}
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/phu-kien" className={footLink}>
                  Phụ kiện
                </Link>
              </li>
            </ul>
          </nav>
          <nav aria-label="Hỗ trợ">
            <h2 className={footHead}>Hỗ trợ</h2>
            <ul className="flex flex-col">
              <li>
                <Link href="/chinh-sach" className={footLink}>
                  Chính sách bảo hành, đổi trả
                </Link>
              </li>
              <li>
                <Link href="/chinh-sach#hang-may" className={footLink}>
                  Tiêu chí phân hạng máy
                </Link>
              </li>
              <li>
                <Link href="/#thu-cu" className={footLink}>
                  Bán máy cũ
                </Link>
              </li>
              <li>
                <Link href="/chinh-sach#quyen-rieng-tu" className={footLink}>
                  Quyền riêng tư
                </Link>
              </li>
            </ul>
          </nav>
          <div className="col-span-2 lg:col-span-1">
            <h2 className={footHead}>Liên hệ</h2>
            <div className="flex flex-col gap-2">
              <a href={`tel:${shop.phone}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-ink px-4 font-bold text-white hover:bg-ink/90">
                <Phone className="size-[18px]" aria-hidden />
                Gọi <span className="font-mono">{shop.phone}</span>
              </a>
              <a
                href={`https://zalo.me/${shop.zalo}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border-[1.5px] bg-card px-4 font-bold hover:border-ink"
              >
                <MessageCircle className="size-[18px]" aria-hidden />
                Nhắn Zalo <span className="font-mono font-medium text-muted-foreground">{shop.zalo}</span>
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
