"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  FileText,
  LayoutDashboard,
  LogOut,
  MoreHorizontal,
  Package,
  Search,
  SlidersHorizontal,
  SquarePlus,
  ShoppingCart,
  Tag,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import type { NavGroup } from "@/lib/admin-nav";
import { logoutAction } from "../login/actions";

export type AdminNavItem = {
  href: string;
  label: string;
  longLabel: string;
  group: NavGroup;
  /** Số việc cần xử lý: sidebar màn rộng; trên điện thoại hiện ở thanh đáy / nút "Thêm". */
  badge?: { count: number; tone: "neutral" | "warn"; title: string };
};

const BOTTOM_COUNT = 4;

const ICONS: Record<string, LucideIcon> = {
  "/admin": LayoutDashboard,
  "/admin/kho": Package,
  "/admin/nhap-may": SquarePlus,
  "/admin/ban-hang": ShoppingCart,
  "/admin/don-hang": FileText,
  "/admin/bao-cao": BarChart3,
  "/admin/catalog": Tag,
  "/admin/nhan-vien": Users,
  "/admin/cai-dat": SlidersHorizontal,
};

function isActive(pathname: string, href: string) {
  return href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : name.slice(0, 2)) || "?").toUpperCase();
}

function CountBadge({ badge, className = "" }: { badge: NonNullable<AdminNavItem["badge"]>; className?: string }) {
  return (
    <span
      title={badge.title}
      className={`rounded-full px-1.5 py-px font-mono text-[11px] leading-4 font-semibold ${
        badge.tone === "warn" ? "bg-warn text-white" : "bg-muted text-foreground"
      } ${className}`}
    >
      {badge.count}
      <span className="sr-only"> {badge.title}</span>
    </span>
  );
}

function LogoutButton() {
  return (
    <form action={logoutAction}>
      <Button type="submit" variant="outline" className="h-11 w-full justify-start gap-2">
        <LogOut />
        Đăng xuất
      </Button>
    </form>
  );
}

export function AdminNav({
  items,
  groups,
  userName,
  roleLabel,
}: {
  items: AdminNavItem[];
  groups: { id: NavGroup; label: string }[];
  userName: string;
  roleLabel: string;
}) {
  const pathname = usePathname();
  const bottom = items.slice(0, BOTTOM_COUNT);
  const rest = items.slice(BOTTOM_COUNT);
  // Gộp số việc của các mục trong "Thêm"; ưu tiên tông cảnh báo nếu có.
  const restItems = rest.flatMap((i) => (i.badge && i.badge.count > 0 ? [i.badge] : []));
  const restBadge: AdminNavItem["badge"] = restItems.length
    ? {
        count: restItems.reduce((n, b) => n + b.count, 0),
        tone: restItems.some((b) => b.tone === "warn") ? "warn" : "neutral",
        title: restItems.map((b) => b.title).join(", "),
      }
    : undefined;

  const linkClass = (href: string) =>
    isActive(pathname, href) ? "text-brand font-semibold" : "text-muted-foreground";

  return (
    <>
      {/* Màn hình rộng: sidebar trái chia nhóm */}
      <aside className="hidden w-64 shrink-0 flex-col gap-5 border-r bg-surface px-3.5 py-5 md:flex">
        <div className="flex items-center gap-2 px-2">
          <Logo size={32} textClassName="text-[19px]" />
          <span className="ml-auto rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-semibold text-muted-foreground">ADMIN</span>
        </div>
        <nav aria-label="Điều hướng quản trị" className="flex flex-col gap-4">
          {groups.map((g) => {
            const groupItems = items.filter((i) => i.group === g.id);
            if (groupItems.length === 0) return null;
            return (
              <div key={g.id}>
                <p className="mb-1.5 px-3 text-[11px] font-bold tracking-[0.07em] text-muted-foreground uppercase">{g.label}</p>
                <div className="flex flex-col gap-0.5">
                  {groupItems.map((item) => {
                    const active = isActive(pathname, item.href);
                    const Icon = ICONS[item.href] ?? LayoutDashboard;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={`flex min-h-11 items-center gap-3 rounded-[10px] px-3 text-sm ${
                          active ? "bg-brand-soft font-bold text-brand-ink" : "font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                        }`}
                      >
                        <Icon className="size-5 shrink-0" aria-hidden />
                        {item.longLabel}
                        {item.badge && item.badge.count > 0 && (
                          <span
                            title={item.badge.title}
                            className={`ml-auto rounded-full px-2 py-px font-mono text-xs font-semibold ${
                              item.badge.tone === "warn" ? "bg-warn-soft text-warn-ink" : "bg-muted text-foreground"
                            }`}
                          >
                            {item.badge.count}
                            <span className="sr-only"> {item.badge.title}</span>
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>
        <div className="mt-auto flex items-center gap-2.5 rounded-2xl border p-3">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-brand text-[13px] font-bold text-white" aria-hidden>
            {initials(userName)}
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-semibold">{userName}</span>
            <span className="text-xs text-muted-foreground">{roleLabel}</span>
          </span>
          <form action={logoutAction}>
            <Button type="submit" variant="outline" size="icon" aria-label="Đăng xuất" className="size-10 rounded-xl">
              <LogOut aria-hidden />
            </Button>
          </form>
        </div>
      </aside>

      {/* Điện thoại: header gọn + thanh điều hướng đáy */}
      <header className="flex items-center gap-3 border-b bg-surface px-4 py-2 md:hidden">
        <Logo size={28} textClassName="text-lg" />
        <div className="ml-auto min-w-0 text-right">
          <p className="truncate text-sm leading-tight">{userName}</p>
          <p className="text-xs text-muted-foreground">{roleLabel}</p>
        </div>
        {/* Tìm nhanh IMEI / mã đơn / SĐT — trên điện thoại thanh tìm của màn rộng bị ẩn. */}
        <Link
          href="/admin/tim"
          aria-label="Tìm nhanh"
          aria-current={isActive(pathname, "/admin/tim") ? "page" : undefined}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl border bg-background text-foreground"
        >
          <Search className="size-5" aria-hidden />
        </Link>
      </header>
      <nav
        aria-label="Điều hướng chính"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {bottom.map((item) => {
          const Icon = ICONS[item.href] ?? LayoutDashboard;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(pathname, item.href) ? "page" : undefined}
              className={`relative flex h-14 flex-col items-center justify-center gap-0.5 px-1 text-center text-xs ${linkClass(item.href)}`}
            >
              <Icon className="size-4" aria-hidden />
              {item.label}
              {item.badge && item.badge.count > 0 && <CountBadge badge={item.badge} className="absolute top-1 left-1/2 ml-1.5" />}
            </Link>
          );
        })}
        <Sheet>
          <SheetTrigger
            render={
              <button
                type="button"
                className={`relative flex h-14 flex-col items-center justify-center gap-0.5 text-xs ${
                  rest.some((i) => isActive(pathname, i.href)) ? "font-semibold text-brand" : "text-muted-foreground"
                }`}
              />
            }
          >
            <MoreHorizontal className="size-4" aria-hidden />
            Thêm
            {/* Việc cần xử lý nằm trong "Thêm" (vd. Đơn hàng) vẫn phải thấy được từ thanh đáy. */}
            {restBadge && <CountBadge badge={restBadge} className="absolute top-1 left-1/2 ml-1.5" />}
          </SheetTrigger>
          <SheetContent side="bottom" className="p-4">
            <SheetHeader className="p-0">
              <SheetTitle>Thêm</SheetTitle>
            </SheetHeader>
            <div className="flex flex-col gap-1">
              {rest.map((item) => {
                const Icon = ICONS[item.href] ?? LayoutDashboard;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={isActive(pathname, item.href) ? "page" : undefined}
                    className={`flex min-h-11 items-center gap-3 rounded-md px-3 py-3 hover:bg-muted ${linkClass(item.href)}`}
                  >
                    <Icon className="size-5" aria-hidden />
                    {item.longLabel}
                    {item.badge && item.badge.count > 0 && <CountBadge badge={item.badge} className="ml-auto" />}
                  </Link>
                );
              })}
            </div>
            <LogoutButton />
          </SheetContent>
        </Sheet>
      </nav>
    </>
  );
}
