// Khung chờ tải của website: giữ đúng bố cục trang thật để nội dung thay vào không xô lệch (CLS ≈ 0);
// vệt sáng trượt (.skeleton trong globals.css) tắt khi người dùng chọn giảm chuyển động.
//
// <Reveal>: Suspense có chuyển cảnh — khung chờ rút xuống nhanh, nội dung thật trồi lên nhẹ (View Transitions;
// `default="none"` để không chạy ở các lần điều hướng không liên quan). Trình duyệt không hỗ trợ → thay ngay như cũ.
import { Suspense, ViewTransition, type ReactNode } from "react";

export function Reveal({ fallback, children }: { fallback: ReactNode; children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <ViewTransition exit="skeleton-out" default="none">
          {fallback}
        </ViewTransition>
      }
    >
      <ViewTransition enter="content-in" default="none">
        {children}
      </ViewTransition>
    </Suspense>
  );
}

function Box({ className = "" }: { className?: string }) {
  return <div className={`skeleton ${className}`} />;
}

function Loading({ label }: { label: string }) {
  return (
    <p role="status" className="sr-only">
      {label}
    </p>
  );
}

export function DeviceListSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <Loading label="Đang tải danh sách máy…" />
      <div className="flex gap-2" aria-hidden>
        <Box className="h-11 w-28 rounded-xl" />
        <Box className="h-11 flex-1 rounded-xl lg:w-48 lg:flex-none" />
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4" aria-hidden>
        {Array.from({ length: 8 }, (_, i) => (
          <li key={i} className="flex flex-col overflow-hidden rounded-2xl border bg-card">
            <Box className="aspect-square rounded-none" />
            <div className="flex flex-col gap-2 p-3.5">
              <Box className="h-4 w-3/4 rounded-md" />
              <Box className="h-3 w-1/2 rounded-md" />
              <Box className="mt-2 h-5 w-2/3 rounded-md" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DeviceDetailSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]" aria-busy="true">
      <Loading label="Đang tải thông tin máy…" />
      <Box className="aspect-square w-full rounded-3xl" />
      <div className="flex flex-col gap-3" aria-hidden>
        <Box className="h-8 w-3/4 rounded-lg" />
        <Box className="h-4 w-1/3 rounded-md" />
        <Box className="h-9 w-1/2 rounded-lg" />
        <Box className="h-12 w-full rounded-xl" />
        <Box className="h-24 w-full rounded-2xl" />
      </div>
    </div>
  );
}
