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
  /** Số việc cần xử lý, chỉ hiện ở sidebar màn hình rộng. */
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
      <header className="flex items-center justify-between border-b bg-surface px-4 py-3 md:hidden">
        <Logo size={28} textClassName="text-lg" />
        <div className="text-right">
          <p className="text-sm leading-tight">{userName}</p>
          <p className="text-xs text-muted-foreground">{roleLabel}</p>
        </div>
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
              className={`flex h-14 flex-col items-center justify-center gap-0.5 px-1 text-center text-xs ${linkClass(item.href)}`}
            >
              <Icon className="size-4" aria-hidden />
              {item.label}
            </Link>
          );
        })}
        <Sheet>
          <SheetTrigger
            render={
              <button
                type="button"
                className="flex h-14 flex-col items-center justify-center gap-0.5 text-xs text-muted-foreground"
              />
            }
          >
            <MoreHorizontal className="size-4" aria-hidden />
            Thêm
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
                    className={`flex items-center gap-3 rounded-md px-3 py-3 hover:bg-muted ${linkClass(item.href)}`}
                  >
                    <Icon className="size-5" aria-hidden />
                    {item.label}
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
