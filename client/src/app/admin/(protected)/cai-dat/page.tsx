import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/ui";
import { requirePermission } from "@/lib/auth/dal";
import { prisma } from "@/server/db";
import { getShopInfo } from "@/server/shop/settings";
import { SETTINGS_SECTIONS } from "./sections";
import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Cài đặt cửa hàng" };

export default async function SettingsPage() {
  await requirePermission("user.manage");
  const info = await getShopInfo(prisma);
  return (
    <div className="flex flex-col gap-5">
      <PageHeader eyebrow="Quản lý / Cài đặt" title="Cài đặt cửa hàng" description="Thông tin hiển thị trên website cho khách và các quy tắc bán hàng." />
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <nav aria-label="Mục cài đặt" className="hidden flex-col gap-0.5 rounded-2xl border bg-card p-2 lg:sticky lg:top-6 lg:flex lg:w-56 lg:shrink-0">
          {SETTINGS_SECTIONS.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              className="flex min-h-11 items-center rounded-[10px] px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {s.label}
            </a>
          ))}
        </nav>
        <div className="min-w-0 flex-1">
          <SettingsForm info={info} />
        </div>
      </div>
    </div>
  );
}
