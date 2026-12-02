import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { OrderChannel, OrderStatus } from "@/generated/prisma/enums";
import { requirePermission } from "@/lib/auth/dal";
import { formatVnd } from "@/lib/money";
import { CHANNEL_LABEL, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL, formatDateTime } from "@/lib/order-labels";
import { parsePageParam } from "@/lib/page-param";
import { prisma } from "@/server/db";
import { ORDER_CHANNELS, ORDER_PAGE_SIZE, ORDER_STATUSES, listOrders } from "@/server/orders/queries";

export const metadata: Metadata = { title: "Đơn hàng" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

const STATUS_TONE: Record<OrderStatus, string> = {
  PENDING: "bg-warn-soft text-warn-ink",
  CONFIRMED: "bg-brand-soft text-brand-ink",
  COMPLETED: "bg-muted text-foreground",
  CANCELLED: "bg-muted text-muted-foreground line-through",
};

export default async function OrdersPage({ searchParams }: PageProps<"/admin/don-hang">) {
  const user = await requirePermission("order.sell");
  const sp = await searchParams;
  const statusParam = one(sp.status);
  const status = ORDER_STATUSES.includes(statusParam as OrderStatus) ? (statusParam as OrderStatus) : undefined;
  const channelParam = one(sp.channel);
  const channel = ORDER_CHANNELS.includes(channelParam as OrderChannel) ? (channelParam as OrderChannel) : undefined;
  const q = one(sp.q) ?? "";
  const page = parsePageParam(one(sp.page));

  const { items, total } = await listOrders(prisma, user, { status, channel, q, page });
  const pages = Math.max(1, Math.ceil(total / ORDER_PAGE_SIZE));
  const href = (p: Record<string, string | number | undefined>) => {
    const params = { status, channel, q: q || undefined, ...p };
    const qs = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]])));
    return `/admin/don-hang${qs.size ? `?${qs}` : ""}`;
  };
  const chip = (active: boolean) =>
    `inline-flex min-h-11 shrink-0 items-center rounded-full border px-3.5 text-sm font-semibold ${active ? "border-ink bg-ink text-white" : "bg-card"}`;

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Đơn hàng</h1>
        <Link href="/admin/ban-hang" className={buttonVariants({ className: "h-11" })}>
          Bán tại quầy
        </Link>
      </div>

      <nav aria-label="Trạng thái đơn" className="-mx-4 flex gap-1 overflow-x-auto px-4">
        <Link href={href({ status: undefined, page: undefined })} aria-current={!status ? "page" : undefined} className={chip(!status)}>
          Tất cả
        </Link>
        {ORDER_STATUSES.map((s) => (
          <Link key={s} href={href({ status: s, page: undefined })} aria-current={s === status ? "page" : undefined} className={chip(s === status)}>
            {ORDER_STATUS_LABEL[s]}
          </Link>
        ))}
      </nav>

      <form method="get" className="flex gap-2">
        {status && <input type="hidden" name="status" value={status} />}
        <select
          name="channel"
          defaultValue={channel ?? ""}
          aria-label="Kênh bán"
          className="h-11 rounded-md border bg-card px-2 text-base"
        >
          <option value="">Mọi kênh</option>
          {ORDER_CHANNELS.map((c) => (
            <option key={c} value={c}>
              {CHANNEL_LABEL[c]}
            </option>
          ))}
        </select>
        <Input name="q" defaultValue={q} aria-label="Tìm đơn" placeholder="Mã đơn, SĐT hoặc tên khách" className="h-11 flex-1 text-base" />
        <button type="submit" className={buttonVariants({ variant: "outline", className: "h-11" })}>
          Tìm
        </button>
      </form>

      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Chưa có đơn nào.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((o) => (
            <li key={o.id}>
              <Link href={`/admin/don-hang/${o.id}`} className="flex justify-between gap-3 rounded-2xl border bg-card p-3.5 hover:border-ink">
                <span className="flex flex-col gap-0.5">
                  <span className="font-mono font-semibold">{o.code}</span>
                  <span className="text-sm">
                    {o.customerName} · {o.customerPhone}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {CHANNEL_LABEL[o.channel]} · {o.itemCount} món · {formatDateTime(o.createdAt)}
                  </span>
                </span>
                <span className="flex flex-col items-end gap-1 text-right">
                  <span className="font-mono text-sm font-semibold">{formatVnd(o.totalAmount)}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_TONE[o.status]}`}>{ORDER_STATUS_LABEL[o.status]}</span>
                  {o.status !== "CANCELLED" && <span className="text-xs text-muted-foreground">{PAYMENT_STATUS_LABEL[o.paymentStatus]}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link href={href({ page: page - 1 })} className="inline-flex min-h-11 items-center px-2 font-semibold">
              ← Trước
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground">
            Trang {page}/{pages}
          </span>
          {page < pages ? (
            <Link href={href({ page: page + 1 })} className="inline-flex min-h-11 items-center px-2 font-semibold">
              Sau →
            </Link>
          ) : (
            <span />
          )}
        </div>
      )}
    </div>
  );
}
