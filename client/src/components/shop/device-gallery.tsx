"use client";

// Ảnh thật của máy: dải ảnh vuốt ngang (scroll-snap, không thư viện) + hàng ảnh nhỏ để chọn; bấm ảnh để phóng to toàn
// màn hình (vuốt / phím ← → / Esc). Không có JavaScript: vẫn vuốt được, bấm ảnh mở ảnh gốc ở tab mới.
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { DevicePhotoTransition } from "@/components/shop/device-card";
import { FULL_WIDTH, THUMB_WIDTH } from "@/lib/photo-sizes";

type Props = { id: string; photos: string[]; thumbs: (string | null)[]; name: string };

function srcProps(full: string, thumb: string | null, sizes: string) {
  return thumb ? { src: thumb, srcSet: `${thumb} ${THUMB_WIDTH}w, ${full} ${FULL_WIDTH}w`, sizes } : { src: full };
}

/** Chỉ số ảnh đang nằm giữa dải cuộn ngang. */
function indexOf(strip: HTMLElement | null): number {
  if (!strip || strip.clientWidth === 0) return 0;
  return Math.round(strip.scrollLeft / strip.clientWidth);
}

function scrollToIndex(strip: HTMLElement | null, i: number, smooth = true) {
  strip?.scrollTo({ left: i * strip.clientWidth, behavior: smooth ? "smooth" : "instant" });
}

export function DeviceGallery({ id, photos, thumbs, name }: Props) {
  const strip = useRef<HTMLDivElement>(null);
  const zoomStrip = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const [zoomIndex, setZoomIndex] = useState(0);
  const total = photos.length;

  const openAt = (i: number) => {
    setZoomIndex(i);
    setOpen(true);
  };

  // Mở hộp thoại: nhảy thẳng tới ảnh đã bấm (không cuộn mượt từ ảnh 1).
  const zoomRef = useCallback(
    (el: HTMLDivElement | null) => {
      zoomStrip.current = el;
      if (el) requestAnimationFrame(() => scrollToIndex(el, zoomIndex, false));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ cần chỉ số lúc mở
    [open],
  );

  // Đóng hộp thoại: dải ảnh ngoài trang theo ảnh đang xem.
  useEffect(() => {
    if (!open) scrollToIndex(strip.current, zoomIndex, false);
  }, [open, zoomIndex]);

  const photoImg = (src: string, i: number) => (
    // eslint-disable-next-line @next/next/no-img-element -- ảnh thật từ kho R2/S3
    <img
      {...srcProps(src, thumbs[i], "(min-width: 1024px) 50vw, 100vw")}
      alt={`Ảnh thật ${i + 1} của ${name}`}
      loading={i === 0 ? "eager" : "lazy"}
      fetchPriority={i === 0 ? "high" : undefined}
      className="aspect-square w-full cursor-zoom-in rounded-3xl border object-cover"
    />
  );

  const go = (delta: number) => {
    const next = Math.min(total - 1, Math.max(0, zoomIndex + delta));
    scrollToIndex(zoomStrip.current, next);
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div
        ref={strip}
        onScroll={() => setActive(indexOf(strip.current))}
        className="-mx-4 flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] lg:mx-0 lg:rounded-3xl"
      >
        {photos.map((src, i) => (
          <a
            key={src}
            href={src}
            target="_blank"
            rel="noopener"
            onClick={(e) => {
              e.preventDefault();
              openAt(i);
            }}
            aria-label={`Phóng to ảnh ${i + 1}`}
            className="w-full shrink-0 snap-center px-4 lg:px-0"
          >
            {i === 0 ? (
              // Ảnh đầu cùng tên chuyển cảnh với ảnh bìa ở thẻ máy → bấm thẻ, ảnh "bay" sang đây.
              <DevicePhotoTransition id={id}>{photoImg(src, i)}</DevicePhotoTransition>
            ) : (
              photoImg(src, i)
            )}
          </a>
        ))}
      </div>

      {total > 1 && (
        <div className="flex items-center gap-2">
          <ul className="flex flex-1 gap-2 overflow-x-auto py-1 [scrollbar-width:none]" aria-label="Chọn ảnh">
            {photos.map((src, i) => (
              <li key={src} className="shrink-0">
                <button
                  type="button"
                  onClick={() => scrollToIndex(strip.current, i)}
                  aria-label={`Xem ảnh ${i + 1}`}
                  aria-current={i === active ? "true" : undefined}
                  className={`block size-14 overflow-hidden rounded-xl border-2 transition sm:size-16 ${i === active ? "border-brand" : "border-transparent opacity-70 hover:opacity-100"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- ảnh nhỏ để chọn, nhãn nằm ở nút */}
                  <img src={thumbs[i] ?? src} alt="" loading="lazy" className="size-full object-cover" />
                </button>
              </li>
            ))}
          </ul>
          <span className="shrink-0 font-mono text-[13px] text-muted-foreground" aria-hidden>
            {active + 1}/{total}
          </span>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") go(1);
            if (e.key === "ArrowLeft") go(-1);
          }}
        >
          <div className="flex items-center justify-between gap-3 p-3 text-white">
            <DialogTitle className="truncate">
              {name} <span className="ml-2 font-mono text-sm font-normal text-white/70">{zoomIndex + 1} / {total}</span>
            </DialogTitle>
            <DialogClose
              aria-label="Đóng ảnh phóng to"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
            >
              <X className="size-5" aria-hidden />
            </DialogClose>
          </div>
          <div
            ref={zoomRef}
            onScroll={() => setZoomIndex(indexOf(zoomStrip.current))}
            className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-contain [scrollbar-width:none]"
          >
            {photos.map((src, i) => (
              <div key={src} className="flex w-full shrink-0 snap-center items-center justify-center p-2 sm:p-6">
                {/* eslint-disable-next-line @next/next/no-img-element -- ảnh gốc để xem chi tiết vết xước */}
                <img src={src} alt={`Ảnh ${i + 1} trên ${total}, phóng to`} loading="lazy" className="max-h-full max-w-full rounded-2xl object-contain" />
              </div>
            ))}
          </div>
          {total > 1 && (
            <div className="flex justify-center gap-3 p-4">
              <button
                type="button"
                onClick={() => go(-1)}
                disabled={zoomIndex === 0}
                aria-label="Ảnh trước"
                className="inline-flex size-12 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-30"
              >
                <ChevronLeft className="size-6" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                disabled={zoomIndex === total - 1}
                aria-label="Ảnh sau"
                className="inline-flex size-12 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-30"
              >
                <ChevronRight className="size-6" aria-hidden />
              </button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
