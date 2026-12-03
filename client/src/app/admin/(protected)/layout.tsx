import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Search, ShoppingCart, SquarePlus } from "lucide-react";
import { NAV_GROUP_LABEL, navItemsFor, type NavGroup } from "@/lib/admin-nav";
import { requireUser } from "@/lib/auth/dal";
import { can } from "@/server/auth/permissions";
import { prisma } from "@/server/db";
import { tabWhere } from "@/server/inventory/queries";
import { AdminNav, type AdminNavItem } from "./admin-nav";

export const metadata: Metadata = { robots: { index: false, follow: false } };

const ROLE_LABEL = { OWNER: "Chủ cửa hàng", STAFF: "Nhân viên" } as const;
const GROUPS: NavGroup[] = ["ops", "sales", "manage"];

// Đọc phiên là dữ liệu theo request → để trong Suspense, không await ở cấp layout (Cache Components).
export default function ProtectedLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<div className="p-4 text-sm text-muted-foreground">Đang tải…</div>}>
      <AdminChrome>{children}</AdminChrome>
    </Suspense>
  );
}

async function AdminChrome({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const canSell = can(user.role, "order.sell");
  const canIntake = can(user.role, "device.intake");

  // Số việc cần xử lý cho sidebar: máy chờ xử lý và đơn online chờ xác nhận.
  const [processing, pendingOrders] = await Promise.all([
    prisma.device.count({ where: tabWhere("processing", new Date()) }),
    canSell ? prisma.order.count({ where: { status: "PENDING" } }) : Promise.resolve(0),
  ]);

  const items: AdminNavItem[] = navItemsFor(user.role).map(({ href, label, longLabel, group }) => ({
    href,
    label,
    longLabel: longLabel ?? label,
    group,
    ...(href === "/admin/kho" && { badge: { count: processing, tone: "neutral" as const, title: "máy chờ xử lý" } }),
    ...(href === "/admin/don-hang" && { badge: { count: pendingOrders, tone: "warn" as const, title: "đơn chờ xác nhận" } }),
  }));
  const groups = GROUPS.map((id) => ({ id, label: NAV_GROUP_LABEL[id] }));

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      {/* Khi in (phiếu bảo hành) chỉ in nội dung trang. */}
      <div className="contents print:hidden">
        <AdminNav items={items} groups={groups} userName={user.name} roleLabel={ROLE_LABEL[user.role]} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="hidden flex-wrap items-center gap-3 border-b bg-surface px-8 py-3.5 md:flex print:hidden">
          <form action="/admin/tim" method="get" role="search" className="flex-1 basis-72">
            <label className="flex h-11 max-w-xl items-center gap-2.5 rounded-xl border bg-background px-3 text-muted-foreground focus-within:border-brand focus-within:bg-card focus-within:ring-3 focus-within:ring-brand-soft">
              <Search className="size-[18px] shrink-0" aria-hidden />
              <span className="sr-only">Tìm nhanh</span>
              <input
                type="search"
                name="q"
                placeholder="Tìm IMEI, mã đơn, SĐT khách, tên máy…"
                autoComplete="off"
                className="min-w-0 flex-1 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground"
              />
            </label>
          </form>
          <div className="ml-auto flex items-center gap-2.5">
            {canIntake && (
              <Link
                href="/admin/nhap-may"
                className="inline-flex h-11 items-center gap-2 rounded-xl border bg-card px-4 text-sm font-bold hover:border-ink"
              >
                <SquarePlus className="size-[18px]" aria-hidden />
                Nhập máy
              </Link>
            )}
            {canSell && (
              <Link
                href="/admin/ban-hang"
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-bold text-white hover:bg-brand-ink"
              >
                <ShoppingCart className="size-[18px]" aria-hidden />
                Bán tại quầy
              </Link>
            )}
          </div>
        </div>
        <main className="w-full max-w-[1240px] flex-1 px-4 pt-4 pb-24 md:px-8 md:pt-7 md:pb-12 print:p-0">{children}</main>
      </div>
    </div>
  );
}
