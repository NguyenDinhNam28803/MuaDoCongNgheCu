import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { DeviceDetailSkeleton, Reveal } from "@/components/shop/skeletons";
import { AlertTriangle, CalendarCheck, Check, ChevronDown, MessageCircle, Phone, ShieldCheck } from "lucide-react";
import { VerifiedStamp } from "@/components/brand/logo";
import { DeviceGallery } from "@/components/shop/device-gallery";
import { ShareButton } from "@/components/shop/share-button";
import { conditionBadges, DeviceGrid, deviceHref, PhotoPlaceholder } from "@/components/shop/device-card";
import { buttonVariants } from "@/components/ui/button";
import { formatVnd } from "@/lib/money";
import { shareText, shareTitle } from "@/lib/share";
import { siteUrl } from "@/lib/site-url";
import { deviceDetail, shopInfo, similarDevices } from "@/lib/shop-data";
import { GRADE_CRITERIA } from "@/server/inspection/templates";
import { parseDeviceParam, type PublicDeviceDetail } from "@/server/shop/queries";
import { serializeJsonLd } from "@/lib/json-ld";

const dateFmt = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeZone: "Asia/Ho_Chi_Minh" });

export async function generateMetadata({ params }: PageProps<"/may/[slug]">): Promise<Metadata> {
  const d = await deviceDetail(parseDeviceParam((await params).slug));
  if (!d) return { title: "Không tìm thấy máy" };
  const title = `${d.productName} ${d.variantLabel} ${d.condition === "NEW" ? "mới" : `cũ hạng ${d.grade ?? ""}`}`.trim();
  return {
    title,
    description: `${title} — ${formatVnd(d.listPrice)}. ${d.batteryPct !== null ? `Pin ${d.batteryPct}%. ` : ""}Ảnh thật, báo cáo kiểm định chi tiết.`,
    alternates: { canonical: deviceHref(d) },
    // og:image do opengraph-image.tsx cùng thư mục sinh ra (ảnh ghép giá + tình trạng).
    robots: d.status === "sold" ? { index: false } : undefined,
  };
}

function jsonLd(d: PublicDeviceDetail, shopName: string) {
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: `${d.productName} ${d.variantLabel}`,
    brand: { "@type": "Brand", name: d.brand },
    image: d.photos,
    itemCondition:
      d.condition === "NEW"
        ? "https://schema.org/NewCondition"
        : d.isRefurbished
          ? "https://schema.org/RefurbishedCondition"
          : "https://schema.org/UsedCondition",
    offers: {
      "@type": "Offer",
      priceCurrency: "VND",
      price: d.listPrice?.toString(),
      availability: d.status === "available" ? "https://schema.org/InStock" : "https://schema.org/SoldOut",
      url: siteUrl(deviceHref(d)),
      seller: { "@type": "Organization", name: shopName },
    },
  };
}

function Stat({ label, value, mono }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div className="rounded-xl bg-background p-3.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={`mt-0.5 ${mono ? "font-mono text-xl font-semibold" : "text-base font-bold"}`}>{value}</dd>
    </div>
  );
}

async function DeviceView({ params }: { params: PageProps<"/may/[slug]">["params"] }) {
  const { slug } = await params;
  const id = parseDeviceParam(slug);
  const [d, shop] = await Promise.all([deviceDetail(id), shopInfo()]);
  if (!d) notFound();
  if (slug !== `${d.slug}-${d.id}`) permanentRedirect(deviceHref(d));

  // Máy tương tự: gợi ý thay thế khi máy đã bán, và để so sánh khi máy còn bán (cùng cache "devices").
  const similar = await similarDevices(d.category, d.id);
  if (d.status === "sold") {
    return (
      <div className="flex flex-col gap-5">
        <h1 className="text-2xl font-extrabold">Máy đã bán</h1>
        <p className="text-muted-foreground">
          {d.productName} {d.variantLabel} đã có chủ mới. Bạn xem thử các máy tương tự bên dưới.
        </p>
        {similar.length > 0 && <DeviceGrid items={similar} />}
        <Link href="/may" className={buttonVariants({ variant: "outline", className: "self-start rounded-xl border-ink" })}>
          Xem tất cả máy đang bán
        </Link>
      </div>
    );
  }

  const code = d.id.slice(-6).toUpperCase();
  const checklist = d.report?.checklist ?? [];
  const issues = checklist.filter((c) => c.result === "issue");
  const passed = checklist.filter((c) => c.result === "ok").length;
  const applicable = checklist.filter((c) => c.result !== "na").length;

  return (
    <div className="flex flex-col gap-10 pb-24 lg:pb-0">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd(d, shop.name)) }} />

      {/* Điện thoại: ảnh → giá & nút → hộ chiếu. Màn rộng: cột trái ảnh + hộ chiếu, cột phải khối giá dính khi cuộn. */}
      <article className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-start lg:gap-x-10">
        <section aria-label="Ảnh thật của máy" className="flex flex-col gap-2 lg:col-start-1 lg:row-start-1">
          {d.photos.length === 0 ? (
            <PhotoPlaceholder className="aspect-square rounded-3xl border" />
          ) : (
            <DeviceGallery id={d.id} photos={d.photos} thumbs={d.photoThumbs} name={d.productName} />
          )}
          <p className="text-[13px] text-muted-foreground">Ảnh chụp chính chiếc máy này tại cửa hàng, không dùng ảnh mạng.</p>
        </section>

        <div className="flex flex-col gap-5 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <div className="flex flex-col gap-2.5">
            <h1 className="text-3xl font-extrabold leading-tight tracking-tight">
              {d.productName} <span className="font-medium text-muted-foreground">{d.variantLabel}</span>
            </h1>
            <div className="flex flex-wrap gap-2">
              {conditionBadges(d).map((b) => (
                <span key={b.text} className={`rounded-full px-3 py-1 text-[13px] font-semibold ${b.className}`}>
                  {b.text}
                </span>
              ))}
              {d.batteryPct !== null && d.condition === "USED" && (
                <span className="rounded-full bg-muted px-3 py-1 font-mono text-[13px]">Pin {d.batteryPct}%</span>
              )}
              {d.regionCode && <span className="rounded-full bg-muted px-3 py-1 font-mono text-[13px]">{d.regionCode}</span>}
            </div>
            <p className="pt-1 text-3xl font-extrabold text-brand">{formatVnd(d.listPrice)}</p>
            {d.report && (
              <a
                href="#passport"
                className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-brand-soft px-3.5 py-2.5 text-sm text-brand-ink hover:underline"
              >
                <ShieldCheck className="size-4 shrink-0" aria-hidden />
                <span className="font-semibold">Đã kiểm định</span>
                {d.grade && <span>· Hạng {d.grade}</span>}
                {d.batteryPct !== null && d.condition === "USED" && <span>· Pin {d.batteryPct}%</span>}
                {applicable > 0 && (
                  <span>
                    · {passed}/{applicable} mục đạt
                  </span>
                )}
                <span className={issues.length > 0 ? "font-semibold text-warn-ink" : ""}>
                  · {issues.length > 0 ? `${issues.length} lỗi ghi rõ` : "không lỗi"}
                </span>
              </a>
            )}
            {d.status === "available" && (
              <Link href={`/dat-hang/${d.id}`} className={buttonVariants({ className: "mt-1 h-12 gap-2 rounded-xl bg-brand text-base text-white hover:bg-brand/90" })}>
                <CalendarCheck className="size-4" aria-hidden /> Đặt giữ máy — trả tiền khi nhận
              </Link>
            )}
            {d.status === "reserved" && (
              <p className="rounded-xl bg-warn-soft px-3.5 py-2.5 text-sm text-warn-ink">Đang có khách giữ máy — liên hệ để xếp hàng chờ.</p>
            )}
            <p className="font-mono text-[13px] text-muted-foreground">Mã máy: {code}</p>
            <ShareButton url={siteUrl(deviceHref(d))} title={shareTitle(d)} text={shareText(d, shop.name)} />
          </div>

          <div className="fixed inset-x-0 bottom-0 z-20 flex gap-2.5 border-t bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:static lg:border-0 lg:bg-transparent lg:p-0">
            <a
              href={`tel:${shop.phone}`}
              className={buttonVariants({
                // Điện thoại: nút chính của thanh dính đáy. Màn rộng: nút phụ, nhường "Đặt giữ máy" làm nút chính.
                className: "h-13 flex-1 gap-2 rounded-xl text-base lg:h-11 lg:border lg:border-ink lg:bg-transparent lg:text-foreground lg:hover:bg-muted",
              })}
            >
              <Phone className="size-4" aria-hidden />
              {/* Thanh dính đáy trên điện thoại: nhãn ngắn để hai nút không bị cắt chữ */}
              <span className="lg:hidden">Gọi ngay</span>
              <span className="hidden lg:inline">Gọi {shop.phone}</span>
            </a>
            <a
              href={`https://zalo.me/${shop.zalo}`}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "outline", className: "h-13 flex-1 gap-2 rounded-xl border-ink text-base lg:h-11" })}
            >
              <MessageCircle className="size-4" aria-hidden />
              <span className="lg:hidden">Zalo · mã {code}</span>
              <span className="hidden lg:inline">Nhắn Zalo (báo mã {code})</span>
            </a>
          </div>
        </div>

        <div className="flex flex-col gap-5 lg:col-start-1 lg:row-start-2">
          <section aria-labelledby="passport" className="flex flex-col gap-4 rounded-3xl border bg-card p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="passport" className="text-xl font-extrabold">
                  Hộ chiếu thiết bị
                </h2>
                {d.report && (
                  <p className="font-mono text-xs text-muted-foreground">
                    Kiểm định {dateFmt.format(d.report.createdAt)} · mẫu v{d.report.templateVersion}
                  </p>
                )}
              </div>
              <VerifiedStamp />
            </div>

            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {d.grade && <Stat label="Hạng" value={`Hạng ${d.grade}`} />}
              {d.batteryPct !== null && <Stat label="Pin" value={`${d.batteryPct}%`} mono />}
              {applicable > 0 && <Stat label="Mục đạt" value={`${passed}/${applicable}`} mono />}
              <Stat
                label="Tình trạng"
                value={d.condition === "NEW" ? "Mới" : d.isRefurbished ? "Đã qua sử dụng, đã tân trang" : "Đã qua sử dụng, nguyên trạng"}
              />
              <Stat label="Linh kiện đã thay" value={d.report?.replacedParts.length ? d.report.replacedParts.join(", ") : "Không"} />
              {d.regionCode && <Stat label="Mã vùng" value={d.regionCode} mono />}
            </dl>

            <ul className="flex flex-col gap-1.5 text-sm">
              <li className="flex items-center gap-2">
                <Check className="size-4 text-brand" aria-hidden />
                Không khóa iCloud/Google, đã xóa dữ liệu chủ cũ
              </li>
            </ul>

            {issues.length > 0 && (
              <div className="flex gap-2.5 rounded-xl bg-warn-soft p-3.5 text-warn-ink">
                <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warn" aria-hidden />
                <div>
                  <p className="font-bold">{issues.length} lỗi đã ghi nhận</p>
                  <ul className="mt-0.5 text-sm leading-relaxed">
                    {issues.map((c) => (
                      <li key={c.key}>
                        {c.label}
                        {c.note && `: ${c.note}`}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {checklist.length > 0 && (
              <details className="group">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 font-bold [&::-webkit-details-marker]:hidden">
                  <ChevronDown className="size-4 transition group-open:rotate-180" aria-hidden />
                  Xem đủ {checklist.length} mục kiểm tra
                </summary>
                <ul className="grid gap-x-6 sm:grid-cols-2">
                  {checklist.map((c) => (
                    <li key={c.key} className="flex justify-between gap-3 border-b border-muted py-2 text-sm">
                      <span>{c.label}</span>
                      <span className={`shrink-0 font-semibold ${c.result === "issue" ? "text-warn" : c.result === "ok" ? "text-brand" : "text-muted-foreground"}`}>
                        {c.result === "ok" ? "Đạt" : c.result === "issue" ? "Lỗi" : "Không áp dụng"}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {d.grade && (
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                Hạng {d.grade}: {GRADE_CRITERIA[d.grade]}
              </p>
            )}
          </section>

          <section className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border bg-card p-4">
              <p className="font-bold">Bảo hành</p>
              <p className="text-sm leading-relaxed text-muted-foreground">{d.condition === "NEW" ? "Bảo hành chính hãng." : shop.warrantyText}</p>
            </div>
            <div className="rounded-2xl border bg-card p-4">
              <p className="font-bold">Đổi trả</p>
              <p className="text-sm leading-relaxed text-muted-foreground">{shop.returnText}</p>
            </div>
          </section>
          <Link href="/chinh-sach" className="inline-flex min-h-11 items-center self-start text-sm font-semibold underline underline-offset-4">
            Xem chính sách đầy đủ
          </Link>
        </div>
      </article>

      {similar.length > 0 && (
        <section aria-labelledby="similar" className="flex flex-col gap-4">
          <h2 id="similar" className="text-2xl font-extrabold tracking-tight">
            Máy tương tự
          </h2>
          <DeviceGrid items={similar} />
        </section>
      )}
    </div>
  );
}

export default function DevicePage({ params }: PageProps<"/may/[slug]">) {
  return (
    <Reveal fallback={<DeviceDetailSkeleton />}>
      <DeviceView params={params} />
    </Reveal>
  );
}
