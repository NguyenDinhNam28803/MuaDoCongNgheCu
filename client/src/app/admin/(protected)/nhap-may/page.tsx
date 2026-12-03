import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/ui";
import { requirePermission } from "@/lib/auth/dal";
import { IntakeForm } from "./intake-form";

export const metadata: Metadata = { title: "Nhập máy" };

export default async function IntakePage() {
  await requirePermission("device.intake");
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Vận hành / Nhập máy"
        title="Nhập máy"
        description="Ba bước, nhập được nhiều máy cùng nguồn trong một phiếu. Máy nhập xong nằm ở Đang xử lý, chờ kiểm định."
      />
      <IntakeForm />
    </div>
  );
}
