import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/ui";
import { requirePermission } from "@/lib/auth/dal";
import { MAX_DEVICES_PER_ORDER } from "@/server/orders/service";
import { SaleForm } from "./sale-form";

export const metadata: Metadata = { title: "Bán hàng" };

export default async function CounterSalePage() {
  await requirePermission("order.sell");
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Bán hàng / Tại quầy"
        title="Bán tại quầy"
        description="Giá lấy từ giá đang bán; bảo hành tạo tự động theo Cài đặt."
      />
      <SaleForm maxDevices={MAX_DEVICES_PER_ORDER} />
    </div>
  );
}
