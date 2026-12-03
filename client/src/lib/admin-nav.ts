import type { Role } from "@/generated/prisma/enums";
import { can, type Permission } from "@/server/auth/permissions";

export type NavGroup = "ops" | "sales" | "manage";

export type NavItem = {
  href: string;
  /** Nhãn ngắn: thanh đáy điện thoại và menu "Thêm". */
  label: string;
  /** Nhãn đầy đủ ở sidebar màn hình rộng (mặc định = label). */
  longLabel?: string;
  group: NavGroup;
  permission?: Permission;
};

export const NAV_GROUP_LABEL: Record<NavGroup, string> = {
  ops: "Vận hành",
  sales: "Bán hàng",
  manage: "Quản lý",
};

export const ADMIN_NAV: NavItem[] = [
  { href: "/admin", label: "Tổng quan", group: "ops" },
  { href: "/admin/kho", label: "Kho", group: "ops" },
  { href: "/admin/nhap-may", label: "Nhập máy", group: "ops", permission: "device.intake" },
  { href: "/admin/ban-hang", label: "Bán hàng", longLabel: "Bán tại quầy", group: "sales", permission: "order.sell" },
  { href: "/admin/don-hang", label: "Đơn hàng", group: "sales", permission: "order.sell" },
  { href: "/admin/bao-cao", label: "Báo cáo", group: "manage", permission: "report.viewProfit" },
  { href: "/admin/catalog", label: "Catalog", group: "manage", permission: "catalog.manage" },
  { href: "/admin/nhan-vien", label: "Nhân viên", group: "manage", permission: "user.manage" },
  { href: "/admin/cai-dat", label: "Cài đặt", group: "manage", permission: "user.manage" },
];

export function navItemsFor(role: Role): NavItem[] {
  return ADMIN_NAV.filter((item) => !item.permission || can(role, item.permission));
}
