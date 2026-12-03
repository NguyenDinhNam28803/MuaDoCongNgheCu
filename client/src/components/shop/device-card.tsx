import Link from "next/link";
import { ViewTransition, type CSSProperties, type ReactNode } from "react";
import { FULL_WIDTH, THUMB_WIDTH } from "@/lib/photo-sizes";
import { formatVnd } from "@/lib/money";
import type { PublicDeviceCard } from "@/server/shop/queries";

type Badge = { text: string; className: string };

/** Nhãn tình trạng theo bộ nhận diện TECNOVA. */
export function conditionBadges(d: Pick<PublicDeviceCard, "condition" | "grade" | "isRefurbished">): Badge[] {
  if (d.condition === "NEW") return [{ text: "Mới", className: "bg-ink text-white" }];
  return [
    { text: d.grade ? `Đã dùng · Hạng ${d.grade}` : "Đã dùng", className: "bg-brand-soft text-brand-ink" },
    { text: d.isRefurbished ? "Đã tân trang" : "Nguyên trạng", className: "bg-muted text-foreground" },
  ];
}

export function deviceHref(d: Pick<PublicDeviceCard, "slug" | "id">): string {
  return `/may/${d.slug}-${d.id}`;
}

/**
 * Ảnh máy dùng chung tên chuyển cảnh giữa thẻ trong lưới và ảnh đầu trang chi tiết → khi bấm thẻ, ảnh "bay" sang
 * trang máy (View Transitions, Next 16 bật sẵn). `default="none"`: không tự crossfade ở các lần điều hướng khác;
 * phải kèm `share="morph"` ở cả hai đầu, thiếu thì cặp ảnh không chạy hiệu ứng.
 */
export function DevicePhotoTransition({ id, children }: { id: string; children: ReactNode }) {
  return (
    <ViewTransition name={`device-photo-${id}`} share="morph" default="none">
      {children}
    </ViewTransition>
  );
}

export function PhotoPlaceholder({ className = "" }: { className?: string }) {
  return <div className={`bg-[repeating-linear-gradient(135deg,#eef1f4_0_12px,#e6ebef_12px_24px)] ${className}`} aria-hidden="true" />;
}

/**
 * Ảnh bìa có srcset: trình duyệt tự chọn bản 480px (điện thoại, lưới 2 cột) hoặc ảnh gốc (màn lớn / mật độ điểm
 * ảnh cao). `sizes` mô tả ô ảnh rộng bao nhiêu so với màn hình. Báo cáo cũ không có bản thu nhỏ → chỉ ảnh gốc.
 */
export function coverImgProps(d: Pick<PublicDeviceCard, "coverPhotoUrl" | "coverThumbUrl">, sizes: string) {
  if (!d.coverPhotoUrl) return null;
  if (!d.coverThumbUrl) return { src: d.coverPhotoUrl };
  return { src: d.coverThumbUrl, srcSet: `${d.coverThumbUrl} ${THUMB_WIDTH}w, ${d.coverPhotoUrl} ${FULL_WIDTH}w`, sizes };
}

export function DeviceCard({ d, i }: { d: PublicDeviceCard; i?: number }) {
  return (
    <li className={i === undefined ? undefined : "reveal"} style={i === undefined ? undefined : ({ "--i": i } as CSSProperties)}>
      <Link
        href={deviceHref(d)}
        className="group flex h-full flex-col overflow-hidden rounded-2xl border bg-card transition duration-(--dur-base) ease-(--ease-out) hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-3 focus-visible:ring-brand/40 focus-visible:outline-none active:scale-[.98]"
      >
        <div className="aspect-square overflow-hidden bg-muted">
          {d.coverPhotoUrl ? (
            <DevicePhotoTransition id={d.id}>
              {/* eslint-disable-next-line @next/next/no-img-element -- ảnh thật từ kho R2/S3 */}
              <img
                {...coverImgProps(d, "(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw")}
                alt={`${d.productName} ${d.variantLabel}`}
                loading="lazy"
                className="size-full object-cover transition-transform duration-(--dur-slow) ease-(--ease-out) group-hover:scale-[1.03]"
              />
            </DevicePhotoTransition>
          ) : (
            <PhotoPlaceholder className="size-full" />
          )}
        </div>
        <div className="flex flex-1 flex-col gap-1.5 p-3.5">
          <p className="font-bold leading-snug">{d.productName}</p>
          <p className="text-[13px] text-muted-foreground">{d.variantLabel}</p>
          <div className="flex flex-wrap gap-1.5">
            {conditionBadges(d).slice(0, 1).map((b) => (
              <span key={b.text} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${b.className}`}>
                {b.text}
              </span>
            ))}
            {d.batteryPct !== null && d.condition === "USED" && (
              <span className="rounded-full bg-muted px-2.5 py-0.5 font-mono text-xs">Pin {d.batteryPct}%</span>
            )}
          </div>
          <p className="mt-auto pt-1.5 text-lg font-extrabold">{formatVnd(d.listPrice)}</p>
        </div>
      </Link>
    </li>
  );
}

/** Lưới thẻ máy dùng chung toàn website. `reveal`: thẻ hiện dần khi cuộn tới (trang chủ, 404) — /may không bật. */
export function DeviceGrid({
  items,
  className = "lg:grid-cols-4",
  reveal = false,
}: {
  items: PublicDeviceCard[];
  className?: string;
  reveal?: boolean;
}) {
  return (
    <ul className={`grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 ${className}`}>
      {items.map((d, i) => (
        <DeviceCard key={d.id} d={d} i={reveal ? i : undefined} />
      ))}
    </ul>
  );
}
