// Khối giao diện dùng chung cho các trang quản trị (bố cục TECNOVA Admin mới).
import Link from "next/link";
import type { ReactNode } from "react";

/** Đầu trang: dòng đường dẫn nhỏ (mono, xanh), tiêu đề lớn, mô tả và nút thao tác bên phải. */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <p className="mb-1 font-mono text-xs font-semibold tracking-wide text-brand uppercase">{eyebrow}</p>}
        <h1 className="text-2xl font-extrabold tracking-tight md:text-[28px]">{title}</h1>
        {description && <p className="mt-0.5 text-sm text-muted-foreground md:text-[15px]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Thẻ trắng bo góc chứa một khối nội dung. */
export function Panel({
  title,
  description,
  action,
  children,
  className = "",
  bodyClassName = "",
  ...rest
}: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
} & Omit<React.ComponentProps<"section">, "title">) {
  return (
    <section className={`overflow-hidden rounded-2xl border bg-card ${className}`} {...rest}>
      {(title || action) && (
        <div className="flex flex-wrap items-end justify-between gap-2 px-4 pt-4 pb-3 md:px-5">
          <div>
            {title && <h2 className="text-[17px] font-bold">{title}</h2>}
            {description && <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

/** Thanh lọc dạng viên thuốc (đang chọn: nền đen). */
export function FilterChips({
  label,
  items,
}: {
  label: string;
  items: { href: string; label: string; count?: number; active: boolean }[];
}) {
  return (
    <nav aria-label={label} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 md:mx-0 md:px-0">
      {items.map((it) => (
        <Link
          key={it.href}
          href={it.href}
          aria-current={it.active ? "page" : undefined}
          className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-semibold whitespace-nowrap ${
            it.active ? "border-ink bg-ink text-white" : "bg-card hover:border-ink"
          }`}
        >
          {it.label}
          {it.count !== undefined && (
            <span className={`rounded-full px-1.5 font-mono text-xs ${it.active ? "bg-white/20" : "bg-muted"}`}>{it.count}</span>
          )}
        </Link>
      ))}
    </nav>
  );
}

export type Tone = "warn" | "ok" | "done" | "off" | "ink";

const TONE: Record<Tone, string> = {
  warn: "bg-warn-soft text-warn-ink",
  ok: "bg-brand-soft text-brand-ink",
  done: "bg-muted text-foreground",
  off: "bg-muted text-muted-foreground line-through",
  ink: "bg-ink text-white",
};

/** Nhãn trạng thái có chấm màu; màu luôn đi kèm chữ. */
export function StatusBadge({ tone, children, ...rest }: { tone: Tone; children: ReactNode } & React.ComponentProps<"span">) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap before:size-1.5 before:rounded-full before:bg-current ${TONE[tone]}`}
      {...rest}
    >
      {children}
    </span>
  );
}

/**
 * Tiêu đề cột cho danh sách dạng bảng: chỉ hiện trên màn hình rộng, các <li> bên dưới dùng cùng `grid` để thẳng cột.
 * Danh sách vẫn là <ul>/<li> để điện thoại hiện thành thẻ và trình đọc màn hình đọc từng mục.
 */
export function ListHead({ grid, children }: { grid: string; children: ReactNode }) {
  return (
    <div
      aria-hidden
      className={`hidden gap-4 border-b bg-[#f8f9fb] px-5 py-2.5 text-xs font-bold tracking-wide text-muted-foreground uppercase md:grid ${grid}`}
    >
      {children}
    </div>
  );
}

/** Phân trang Trước / Sau. */
export function Pager({ page, pages, href, summary }: { page: number; pages: number; href: (p: number) => string; summary?: ReactNode }) {
  if (pages <= 1 && !summary) return null;
  const btn = "inline-flex min-h-11 items-center rounded-xl border bg-card px-3 text-sm font-semibold hover:border-ink";
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-sm md:px-5">
      <span className="text-muted-foreground">{summary}</span>
      {pages > 1 && (
        <div className="flex items-center gap-2">
          {page > 1 ? (
            <Link href={href(page - 1)} className={btn}>
              ← Trước
            </Link>
          ) : (
            <span className={`${btn} pointer-events-none text-muted-foreground opacity-60`} aria-hidden>
              ← Trước
            </span>
          )}
          <span className="px-1 font-mono text-[13px]">
            Trang {page}/{pages}
          </span>
          {page < pages ? (
            <Link href={href(page + 1)} className={btn}>
              Sau →
            </Link>
          ) : (
            <span className={`${btn} pointer-events-none text-muted-foreground opacity-60`} aria-hidden>
              Sau →
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/** Ô số liệu: biểu tượng, số lớn (mono), nhãn; cả ô là link. */
export function StatTile({
  href,
  icon,
  value,
  label,
  hint,
  tone = "default",
}: {
  href: string;
  icon: ReactNode;
  value: ReactNode;
  label: string;
  hint?: string;
  tone?: "default" | "warn";
}) {
  const warn = tone === "warn";
  return (
    <Link
      href={href}
      className={`flex flex-col gap-1.5 rounded-2xl border p-4 hover:border-ink md:px-5 ${warn ? "border-[#e9c9a3] bg-[#fffaf3]" : "bg-card"}`}
    >
      <span className="flex items-center justify-between gap-2">
        <span
          className={`inline-flex size-9 items-center justify-center rounded-[10px] [&_svg]:size-5 ${
            warn ? "bg-warn-soft text-warn-ink" : "bg-muted text-foreground"
          }`}
          aria-hidden
        >
          {icon}
        </span>
        {hint && <span className={`hidden text-right text-xs sm:block ${warn ? "font-semibold text-warn-ink" : "text-muted-foreground"}`}>{hint}</span>}
      </span>
      <span className={`font-mono text-3xl font-bold tracking-tight ${warn ? "text-warn-ink" : ""}`}>{value}</span>
      <span className="text-sm font-bold">{label}</span>
    </Link>
  );
}
