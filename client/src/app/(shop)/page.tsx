import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { ArrowRight, Check, Clock, Headphones, Laptop, MapPin, Navigation, Search, Smartphone, Tablet, Watch } from "lucide-react";
import { DeviceGrid } from "@/components/shop/device-card";
import { DeviceStory } from "@/components/shop/device-story";
import { Hero3D } from "@/components/shop/hero-3d";
import { TradeInEstimator } from "@/components/shop/trade-in-estimator";
import { mapsEmbedUrl, mapsUrl } from "@/lib/maps";
import { homeData, shopInfo } from "@/lib/shop-data";
import { GRADE_CRITERIA } from "@/server/inspection/templates";

export async function generateMetadata(): Promise<Metadata> {
  const shop = await shopInfo();
  return {
    title: { absolute: `${shop.name} — điện thoại, laptop mới & cũ kiểm định minh bạch` },
    description: "Mỗi máy cũ có hộ chiếu riêng: ảnh thật, % pin, linh kiện đã thay, lỗi nhỏ cũng ghi rõ.",
  };
}

const SUGGESTIONS = [
  { label: "iPhone cũ", href: "/may?q=iphone&condition=USED" },
  { label: "MacBook", href: "/may?q=macbook" },
  { label: "iPad", href: "/may?q=ipad" },
  { label: "Máy hạng A", href: "/may?grade=A" },
  { label: "Dưới 5 triệu", href: "/may?max=5tr" },
];

const CATEGORIES = [
  { href: "/may?category=PHONE", label: "Điện thoại", icon: Smartphone },
  { href: "/may?category=LAPTOP", label: "Laptop", icon: Laptop },
  { href: "/may?category=TABLET", label: "Máy tính bảng", icon: Tablet },
  { href: "/may?category=WATCH", label: "Đồng hồ", icon: Watch },
  { href: "/phu-kien", label: "Phụ kiện", icon: Headphones },
];

/** Thứ tự phần tử trong lưới → so le hiệu ứng xuất hiện (.reveal). */
const stagger = (i: number) => ({ "--i": i }) as CSSProperties;

/** Tiêu đề section dùng chung → các section trang chủ cùng cỡ chữ, cùng khoảng cách. */
function SectionHeading({ id, eyebrow, title, sub }: { id: string; eyebrow?: string; title: string; sub?: string }) {
  return (
    <div className="flex flex-col gap-1">
      {eyebrow && <p className="font-mono text-xs font-semibold tracking-[0.16em] text-brand">{eyebrow}</p>}
      <h2 id={id} className="text-2xl font-extrabold tracking-tight sm:text-3xl">
        {title}
      </h2>
      {sub && <p className="text-sm text-muted-foreground">{sub}</p>}
    </div>
  );
}

export default async function HomePage() {
  const [{ latest, totalAvailable, budgets }, shop] = await Promise.all([homeData(), shopInfo()]);

  const faqs = [
    { q: "Hạng A, B, C khác nhau thế nào?", a: (["A", "B", "C"] as const).map((g) => `Hạng ${g}: ${GRADE_CRITERIA[g]}`).join(" ") },
    { q: "Máy cũ được bảo hành ra sao?", a: shop.warrantyText },
    { q: "Nếu máy không đúng như mô tả?", a: shop.returnText },
    {
      q: "Ảnh trên web có phải ảnh thật không?",
      a: "Có. Mỗi máy cũ được chụp 4–6 ảnh tại cửa hàng sau khi kiểm định — bạn thấy đúng chiếc máy sẽ nhận, kể cả vết trầy.",
    },
    {
      q: "Cửa hàng có thu mua / đổi máy cũ không?",
      a: `Có. Mang máy và giấy tờ tùy thân đến ${shop.address}, hoặc nhắn Zalo ${shop.zalo} để hỏi giá trước. Máy còn khóa iCloud/Google không được thu mua.`,
    },
  ];

  return (
    <div className="flex flex-col gap-12 sm:gap-16">
      <section className="hero3d-grid -mx-4 -mt-6 overflow-hidden bg-ink text-white sm:mx-0 sm:mt-0 sm:rounded-[2rem]">
        <div className="flex flex-col gap-2 px-5 pt-10 sm:px-10 lg:flex-row lg:items-center lg:gap-4 lg:py-4">
          <div className="flex flex-1 flex-col gap-5 lg:py-10">
            <p className="font-mono text-xs font-semibold tracking-[0.16em] text-brand-bright sm:text-sm">MỖI MÁY CŨ ĐỀU CÓ HỘ CHIẾU</p>
            <h1 className="text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl lg:text-[3.5rem]">
              Máy cũ minh bạch như máy mới
            </h1>
            <form action="/may" method="get" role="search" className="flex h-15 items-center gap-2 rounded-full bg-white py-2 pr-2 pl-5 text-ink shadow-lg">
              <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              <input
                name="q"
                type="search"
                aria-label="Bạn đang tìm máy gì"
                placeholder="Tìm iPhone 13, MacBook…"
                className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
              />
              <button type="submit" className="h-11 shrink-0 rounded-full bg-brand px-5 font-bold text-white hover:bg-brand-ink">
                Tìm
              </button>
            </form>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <Link key={s.href} href={s.href} className="inline-flex min-h-11 items-center rounded-full border border-white/25 px-4 text-sm font-semibold hover:border-white">
                  {s.label}
                </Link>
              ))}
            </div>
            <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-white/75">
              {["Ảnh thật từng máy", "Kiểm định 10–14 mục", "Đổi trả 7 ngày"].map((t) => (
                <li key={t} className="flex items-center gap-1.5">
                  <Check className="size-4 text-brand-bright" aria-hidden />
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="lg:flex-1">
            <Hero3D />
          </div>
        </div>
      </section>

      <section aria-label="Danh mục" className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 sm:gap-3">
        {CATEGORIES.map(({ href, label, icon: Icon }, i) => (
          <Link
            key={href}
            href={href}
            style={stagger(i)}
            className="reveal group flex flex-col items-center gap-2 rounded-2xl border bg-card px-2 py-4 text-center text-sm font-semibold transition hover:-translate-y-0.5 hover:border-ink"
          >
            <span className="flex size-11 items-center justify-center rounded-xl bg-brand-soft text-brand transition group-hover:bg-brand group-hover:text-white">
              <Icon className="size-5" aria-hidden />
            </span>
            {label}
          </Link>
        ))}
      </section>

      <section aria-labelledby="latest" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <SectionHeading id="latest" title="Mới lên kệ" sub="Vừa kiểm định xong, kèm hộ chiếu từng máy" />
          <Link href="/may" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold hover:text-brand">
            Xem tất cả ({totalAvailable})
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
        {latest.length === 0 ? (
          <p className="rounded-2xl border bg-card p-8 text-center text-sm text-muted-foreground">Đang cập nhật máy mới — quay lại sau ít phút nhé.</p>
        ) : (
          <DeviceGrid items={latest} reveal />
        )}
      </section>

      <section aria-labelledby="budget" className="flex flex-col gap-4">
        <SectionHeading id="budget" title="Mua theo tầm giá" />
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {budgets.map((b, i) => (
            <li key={b.href} className="reveal" style={stagger(i)}>
              {b.count > 0 ? (
                <Link
                  href={b.href}
                  className="group flex h-full min-h-28 flex-col justify-between gap-3 rounded-2xl border bg-card p-4 transition duration-(--dur-base) ease-(--ease-out) hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-3 focus-visible:ring-brand/40 focus-visible:outline-none active:scale-[.98] sm:p-5"
                >
                  <span className="text-lg font-extrabold sm:text-xl">{b.label}</span>
                  <span className="flex items-center justify-between text-sm">
                    <span className="rounded-full bg-brand-soft px-2.5 py-0.5 font-mono font-semibold text-brand-ink">{b.count} máy</span>
                    <ArrowRight className="size-4 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-brand" aria-hidden />
                  </span>
                </Link>
              ) : (
                // Không có máy ở tầm giá này: không dẫn khách tới trang trống.
                <div className="flex h-full min-h-28 flex-col justify-between gap-3 rounded-2xl border border-dashed p-4 text-muted-foreground sm:p-5">
                  <span className="text-lg font-extrabold sm:text-xl">{b.label}</span>
                  <span className="text-sm">Đang hết máy</span>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="story" className="reveal flex flex-col gap-5">
        <SectionHeading id="story" eyebrow="VÌ SAO MÁY CŨ Ở TECNOVA ĐÁNG TIN" title="Từ tay người bán đến tay bạn" />
        <DeviceStory />
      </section>

      <section id="thu-cu" aria-labelledby="estimate" className="reveal grid scroll-mt-32 gap-8 rounded-[2rem] bg-ink p-6 text-white sm:p-10 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <p className="font-mono text-xs font-semibold tracking-[0.16em] text-brand-bright">THU CŨ · ĐỔI MỚI</p>
          <h2 id="estimate" className="text-3xl font-extrabold tracking-tight">
            Máy cũ của bạn đáng giá bao nhiêu?
          </h2>
          <p className="leading-relaxed text-white/75">
            Cửa hàng định giá bằng công thức công khai — không ép giá. Chọn tình trạng máy để xem cách tính; giá chốt sau khi xem
            máy thật.
          </p>
        </div>
        <TradeInEstimator zalo={shop.zalo} />
      </section>

      <section aria-labelledby="faq" className="reveal flex flex-col gap-4">
        <SectionHeading id="faq" title="Câu hỏi thường gặp" />
        <div className="flex flex-col divide-y rounded-2xl border bg-card">
          {faqs.map((f) => (
            <details key={f.q} className="group px-5">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 font-semibold">
                {f.q}
                <span className="text-xl text-muted-foreground transition group-open:rotate-45" aria-hidden>
                  +
                </span>
              </summary>
              <p className="pb-4 text-[15px] leading-relaxed text-muted-foreground">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <VisitShop address={shop.address} hours={shop.hours} />
    </div>
  );
}

/** "Ghé cửa hàng": địa chỉ, giờ mở cửa, nút chỉ đường + bản đồ nhúng (chỉ khi chủ shop đã nhập địa chỉ thật). */
function VisitShop({ address, hours }: { address: string; hours: string }) {
  const directions = mapsUrl(address);
  const embed = mapsEmbedUrl(address);
  if (!directions || !embed) return null;
  return (
    <section aria-labelledby="visit" className="reveal grid gap-5 rounded-[2rem] border bg-card p-5 sm:p-8 lg:grid-cols-[minmax(0,22rem)_1fr] lg:items-center">
      <div className="flex flex-col gap-4">
        <h2 id="visit" className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          Ghé cửa hàng
        </h2>
        <p className="flex items-start gap-2.5">
          <MapPin className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden />
          <span className="font-semibold">{address}</span>
        </p>
        <p className="flex items-start gap-2.5 text-muted-foreground">
          <Clock className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden />
          {hours}
        </p>
        <p className="text-sm text-muted-foreground">Đến xem máy tận tay, kiểm tra kỹ rồi mới trả tiền.</p>
        <a
          href={directions}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-12 items-center justify-center gap-2 self-start rounded-xl bg-brand px-5 font-bold text-white hover:bg-brand-ink"
        >
          <Navigation className="size-4" aria-hidden /> Chỉ đường
        </a>
      </div>
      <iframe
        src={embed}
        title="Bản đồ đường tới cửa hàng"
        loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
        className="aspect-[4/3] w-full rounded-2xl border bg-muted sm:aspect-[16/9]"
      />
    </section>
  );
}
