import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/dal";
import { MAX_DEVICES_PER_ORDER } from "@/server/orders/service";
import { SaleForm } from "./sale-form";

export const metadata: Metadata = { title: "Bán hàng" };

export default async function CounterSalePage() {
  await requirePermission("order.sell");
  return (
    <div className="flex max-w-xl flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold">Bán tại quầy</h1>
        <p className="text-sm text-muted-foreground">Giá lấy từ giá đang bán; bảo hành tạo tự động theo Cài đặt.</p>
      </div>
      <SaleForm maxDevices={MAX_DEVICES_PER_ORDER} />
    </div>
  );
}
