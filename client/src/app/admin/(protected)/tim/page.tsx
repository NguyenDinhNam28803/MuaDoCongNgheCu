import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { PageHeader, Panel, StatusBadge } from "@/components/admin/ui";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireUser } from "@/lib/auth/dal";
import { CONDITION_LABEL, STATUS_LABEL, shortId } from "@/lib/device-labels";
import { formatVnd } from "@/lib/money";
import { ORDER_STATUS_LABEL, formatDate, formatDateTime } from "@/lib/order-labels";
import { can } from "@/server/auth/permissions";
import { prisma } from "@/server/db";
import { listDevices } from "@/server/inventory/queries";
import { listOrders, listWarrantiesByPhone } from "@/server/orders/queries";
import { ORDER_TONE } from "../don-hang/tone";

export const metadata: Metadata = { title: "Tìm nhanh" };

const SHOWN = 10;

/** Tìm một lần trên cả kho (mọi trạng thái) và đơn hàng: IMEI, serial, tên máy, mã đơn, SĐT, tên khách. */
export default async function QuickSearchPage({ searchParams }: PageProps<"/admin/tim">) {
  const user = await requireUser();
  const raw = (await searchParams).q;
  const q = (typeof raw === "string" ? raw : "").trim().slice(0, 100);
  const canSell = can(user.role, "order.sell");

  const [devices, orders, warranties] = q
    ? await Promise.all([
        listDevices(prisma, user, { q }),
        canSell ? listOrders(prisma, user, { q }) : Promise.resolve({ items: [], total: 0 }),
        // Chỉ khi từ khóa là SĐT (null = không phải SĐT → không hiện khối bảo hành).
        canSell ? listWarrantiesByPhone(prisma, user, q, new Date()) : Promise.resolve(null),
      ])
    : [{ items: [], total: 0 }, { items: [], total: 0 }, null];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader eyebrow="Tìm nhanh" title={q ? `Kết quả cho “${q}”` : "Tìm nhanh"} description="Tìm theo IMEI, serial, tên máy, mã đơn, SĐT hoặc tên khách. Gõ SĐT để tra luôn bảo hành." />

      <form method="get" className="flex gap-2">
        <label className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input name="q" type="search" defaultValue={q} aria-label="Từ khóa" className="h-11 rounded-xl pl-10 text-base" />
        </label>
        <button type="submit" className={buttonVariants({ className: "h-11 rounded-xl px-4" })}>
          Tìm
        </button>
      </form>

      {warranties && (
        <Panel
          title={`Bảo hành theo SĐT (${warranties.filter((w) => w.active).length} máy còn hạn)`}
          description="Máy khách đã trả không còn bảo hành."
        >
          {warranties.length === 0 ? (
            <p className="border-t px-5 py-4 text-sm text-muted-foreground">Số này chưa mua máy nào có bảo hành.</p>
          ) : (
            <ul aria-label="Bảo hành tìm thấy">
              {warranties.map((w) => (
                <li key={w.id} className="border-t">
                  <Link href={`/admin/don-hang/${w.orderId}`} className="flex justify-between gap-3 px-4 py-3 hover:bg-subtle md:px-5">
                    <span className="min-w-0">
                      <span className="block font-bold">
                        {w.productName} · {w.variantLabel}
                      </span>
                      <span className="text-[13px] text-muted-foreground">
                        <span className="font-mono">{shortId(w.imei, w.serial)}</span> · {w.customerName} · đơn <span className="font-mono">{w.orderCode}</span>
                      </span>
                    </span>
                    <span className="flex flex-col items-end gap-1 text-right">
                      <StatusBadge tone={w.active ? "ok" : w.returned ? "warn" : "done"}>
                        {w.active ? "Còn bảo hành" : w.returned ? "Đã trả máy" : "Hết bảo hành"}
                      </StatusBadge>
                      <span className="text-xs text-muted-foreground">
                        {w.returned ? "Kết thúc" : "Đến"} {formatDate(w.endsAt)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      {q && (
        <div className="flex flex-wrap items-start gap-5">
          <Panel
            title={`Máy (${devices.total})`}
            description={devices.total > SHOWN ? `Hiện ${SHOWN} máy mới nhất.` : undefined}
            className="min-w-0 flex-[1_1_420px]"
          >
            {devices.items.length === 0 ? (
              <p className="border-t px-5 py-4 text-sm text-muted-foreground">Không thấy máy nào.</p>
            ) : (
              <ul aria-label="Máy tìm thấy">
                {devices.items.slice(0, SHOWN).map((d) => (
                  <li key={d.id} className="border-t">
                    <Link href={`/admin/kho/${d.id}`} className="flex justify-between gap-3 px-4 py-3 hover:bg-subtle md:px-5">
                      <span className="min-w-0">
                        <span className="block font-bold">{d.productName}</span>
                        <span className="text-[13px] text-muted-foreground">
                          {d.variantLabel} · {CONDITION_LABEL[d.condition]} · <span className="font-mono">{shortId(d.imei, d.serial)}</span>
                        </span>
                      </span>
                      <span className="flex flex-col items-end gap-1 text-right">
                        <span className="font-mono text-sm font-semibold">{formatVnd(d.listPrice)}</span>
                        <span className="text-xs text-muted-foreground">{STATUS_LABEL[d.status]}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {canSell && (
            <Panel
              title={`Đơn hàng (${orders.total})`}
              description={orders.total > SHOWN ? `Hiện ${SHOWN} đơn mới nhất.` : undefined}
              className="min-w-0 flex-[1_1_420px]"
            >
              {orders.items.length === 0 ? (
                <p className="border-t px-5 py-4 text-sm text-muted-foreground">Không thấy đơn nào.</p>
              ) : (
                <ul aria-label="Đơn tìm thấy">
                  {orders.items.slice(0, SHOWN).map((o) => (
                    <li key={o.id} className="border-t">
                      <Link href={`/admin/don-hang/${o.id}`} className="flex justify-between gap-3 px-4 py-3 hover:bg-subtle md:px-5">
                        <span className="min-w-0">
                          <span className="block font-mono font-bold">{o.code}</span>
                          <span className="text-[13px] text-muted-foreground">
                            {o.customerName} · {o.customerPhone} · {formatDateTime(o.createdAt)}
                          </span>
                        </span>
                        <span className="flex flex-col items-end gap-1 text-right">
                          <span className="font-mono text-sm font-semibold">{formatVnd(o.totalAmount)}</span>
                          <StatusBadge tone={ORDER_TONE[o.status]}>{ORDER_STATUS_LABEL[o.status]}</StatusBadge>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}
