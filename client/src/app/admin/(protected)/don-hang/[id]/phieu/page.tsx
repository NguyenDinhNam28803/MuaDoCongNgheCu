import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/dal";
import { CONDITION_LABEL } from "@/lib/device-labels";
import { formatVnd } from "@/lib/money";
import { PAYMENT_METHOD_LABEL, formatDate, formatDateTime } from "@/lib/order-labels";
import { prisma } from "@/server/db";
import { getOrder } from "@/server/orders/queries";
import { getShopInfo } from "@/server/shop/settings";
import { PrintButton } from "./print-button";

export const metadata: Metadata = { title: "Phiếu bảo hành" };

/**
 * Phiếu bảo hành in được: khổ A5 mặc định, chọn "Khổ 80mm" cho máy in nhiệt.
 * Khung quản trị (menu) ẩn khi in nhờ `print:hidden` ở layout.
 */
export default async function WarrantySlipPage({ params, searchParams }: PageProps<"/admin/don-hang/[id]/phieu">) {
  const user = await requirePermission("order.sell");
  const { id } = await params;
  const narrow = (await searchParams).kho === "80";
  const [o, shop] = await Promise.all([getOrder(prisma, user, id), getShopInfo(prisma)]);
  if (!o || o.status !== "COMPLETED") notFound();
  const warrantyOf = new Map(o.warranties.map((w) => [w.deviceId, w]));
  const lines = o.lines.filter((l) => !l.returnedAt);

  return (
    <div className="flex flex-col gap-4">
      <style>{`@page { size: ${narrow ? "80mm auto" : "A5"}; margin: ${narrow ? "3mm" : "10mm"}; }`}</style>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link href={`/admin/don-hang/${o.id}`} className="text-sm font-semibold text-muted-foreground">
          ← Đơn {o.code}
        </Link>
        <span className="flex-1" />
        <Link href={narrow ? "?" : "?kho=80"} className="inline-flex min-h-11 items-center px-2 text-sm font-semibold underline">
          {narrow ? "Khổ A5" : "Khổ 80mm"}
        </Link>
        <PrintButton />
      </div>

      <article
        className={`mx-auto flex w-full flex-col gap-3 bg-white text-black ${narrow ? "max-w-[76mm] text-[11px]" : "max-w-[148mm] text-[13px]"} rounded-lg border p-4 print:max-w-none print:rounded-none print:border-0 print:p-0`}
      >
        <header className="text-center">
          <p className="text-base font-extrabold tracking-wide uppercase">{shop.name}</p>
          <p>{shop.address}</p>
          <p>ĐT/Zalo: {shop.phone}</p>
          <p className="mt-2 text-sm font-extrabold uppercase">Phiếu bán hàng & bảo hành</p>
          <p className="font-mono">
            {o.code} · {formatDateTime(o.completedAt ?? o.createdAt)}
          </p>
        </header>

        <section>
          <p>
            Khách hàng: <b>{o.customerName}</b> · {o.customerPhone}
          </p>
        </section>

        <table className="w-full border-collapse">
          <thead>
            <tr className="border-y border-black text-left">
              <th className="py-1">Hàng</th>
              <th className="py-1 text-right">Thành tiền</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const w = l.deviceId ? warrantyOf.get(l.deviceId) : undefined;
              return (
                <tr key={l.id} className="border-b border-dashed border-black/40 align-top">
                  <td className="py-1">
                    <b>
                      {l.name} {l.variantLabel}
                    </b>
                    {l.kind === "device" ? (
                      <>
                        <br />
                        <span className="font-mono">{l.imei ? `IMEI ${l.imei}` : `S/N ${l.serial}`}</span>
                        <br />
                        {l.condition && CONDITION_LABEL[l.condition]}
                        {l.grade && ` · Hạng ${l.grade}`}
                        <br />
                        {w ? `Bảo hành: ${formatDate(w.startsAt)} → ${formatDate(w.endsAt)}` : "Không bảo hành"}
                      </>
                    ) : (
                      <> × {l.quantity}</>
                    )}
                  </td>
                  <td className="py-1 text-right font-mono whitespace-nowrap">{formatVnd(l.unitPrice * BigInt(l.quantity))}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td className="pt-1 font-bold">Tổng cộng ({PAYMENT_METHOD_LABEL[o.paymentMethod]})</td>
              <td className="pt-1 text-right font-mono font-bold whitespace-nowrap">{formatVnd(o.totalAmount)}</td>
            </tr>
          </tfoot>
        </table>

        <section className="flex flex-col gap-1">
          <p className="font-bold">Chính sách bảo hành</p>
          <p className="whitespace-pre-line">{shop.warrantyText}</p>
          <p className="font-bold">Đổi trả</p>
          <p className="whitespace-pre-line">{shop.returnText}</p>
          <p>Bảo hành không áp dụng cho máy rơi vỡ, vào nước, can thiệp phần mềm/phần cứng ngoài cửa hàng. Vui lòng giữ phiếu này.</p>
        </section>

        <footer className={`grid grid-cols-2 gap-4 pt-2 text-center ${narrow ? "hidden" : ""}`}>
          <p>
            Khách hàng
            <br />
            <span className="mt-10 block" />
          </p>
          <p>
            Người bán
            <br />
            <span className="mt-10 block">{o.createdByName ?? ""}</span>
          </p>
        </footer>
      </article>
    </div>
  );
}
