import type { Metadata } from "next";
import Link from "next/link";
import { Phone, Search, ShoppingCart } from "lucide-react";
import { FilterChips, ListHead, Pager, PageHeader, StatusBadge } from "@/components/admin/ui";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { OrderChannel, OrderStatus } from "@/generated/prisma/enums";
import { requirePermission } from "@/lib/auth/dal";
import { formatVnd } from "@/lib/money";
import { CHANNEL_LABEL, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL, formatDateTime } from "@/lib/order-labels";
import { parsePageParam } from "@/lib/page-param";
import { prisma } from "@/server/db";
import { ORDER_CHANNELS, ORDER_PAGE_SIZE, ORDER_STATUSES, countOrdersByStatus, listOrders } from "@/server/orders/queries";
import { ORDER_TONE } from "./tone";

export const metadata: Metadata = { title: "Đơn hàng" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
const GRID = "md:grid-cols-[1.1fr_1.7fr_0.9fr_1.2fr_1.1fr_1.1fr_1.1fr]";

export default async function OrdersPage({ searchParams }: PageProps<"/admin/don-hang">) {
  const user = await requirePermission("order.sell");
  const sp = await searchParams;
  const statusParam = one(sp.status);
  const status = ORDER_STATUSES.includes(statusParam as OrderStatus) ? (statusParam as OrderStatus) : undefined;
  const channelParam = one(sp.channel);
  const channel = ORDER_CHANNELS.includes(channelParam as OrderChannel) ? (channelParam as OrderChannel) : undefined;
  const q = one(sp.q) ?? "";
  const page = parsePageParam(one(sp.page));

  const now = new Date();
  const [{ items, total }, counts] = await Promise.all([
    listOrders(prisma, user, { status, channel, q, page }),
    countOrdersByStatus(prisma, user, now),
  ]);
  const countOf = (s: OrderStatus) => counts.byStatus[s];
  const allCount = counts.all;
  // Banner chỉ nhắc đơn còn hạn giữ; đơn quá hạn: máy đã mở bán lại, cron sẽ tự hủy.
  const pending = counts.pendingActive;
  const isExpired = (o: { status: OrderStatus; holdUntil: Date | null }) =>
    o.status === "PENDING" && o.holdUntil !== null && o.holdUntil <= now;
  const pages = Math.max(1, Math.ceil(total / ORDER_PAGE_SIZE));
  const href = (p: Record<string, string | number | undefined>) => {
    const params = { status, channel, q: q || undefined, ...p };
    const qs = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]])));
    return `/admin/don-hang${qs.size ? `?${qs}` : ""}`;
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Bán hàng / Đơn hàng"
        title="Đơn hàng"
        description="Đơn từ website và tại quầy, mới nhất ở trên."
        actions={
          <Link href="/admin/ban-hang" className={buttonVariants({ className: "h-11 gap-2 rounded-xl px-4 font-bold" })}>
            <ShoppingCart aria-hidden /> Bán tại quầy
          </Link>
        }
      />

      {pending > 0 && status !== "PENDING" && (
        <div role="status" className="flex flex-wrap items-center gap-3.5 rounded-2xl border border-[#e9c9a3] bg-[#fffaf3] px-4 py-3.5 text-warn-ink">
          <Phone className="size-5 shrink-0" aria-hidden />
          <span className="min-w-0 flex-[1_1_260px] text-sm">
            <strong>{pending} đơn chờ xác nhận.</strong> Máy đang được giữ cho khách — gọi xác nhận để không giữ máy quá lâu.
          </span>
          <Link href={href({ status: "PENDING", page: undefined })} className="inline-flex h-10 items-center rounded-[10px] bg-warn-ink px-3 text-[13px] font-bold text-white">
            Xem đơn chờ xác nhận
          </Link>
        </div>
      )}

      <FilterChips
        label="Trạng thái đơn"
        items={[
          { href: href({ status: undefined, page: undefined }), label: "Tất cả", count: allCount, active: !status },
          ...ORDER_STATUSES.map((s) => ({
            href: href({ status: s, page: undefined }),
            label: ORDER_STATUS_LABEL[s],
            count: countOf(s),
            active: s === status,
          })),
        ]}
      />

      <section aria-label="Danh sách đơn" className="overflow-hidden rounded-2xl border bg-card">
        <form method="get" className="flex flex-wrap gap-2 border-b p-3 md:px-4">
          {status && <input type="hidden" name="status" value={status} />}
          <select
            name="channel"
            defaultValue={channel ?? ""}
            aria-label="Kênh bán"
            className="h-11 rounded-xl border bg-card px-3 text-base"
          >
            <option value="">Mọi kênh</option>
            {ORDER_CHANNELS.map((c) => (
              <option key={c} value={c}>
                {CHANNEL_LABEL[c]}
              </option>
            ))}
          </select>
          <label className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input name="q" defaultValue={q} aria-label="Tìm đơn" placeholder="Mã đơn, SĐT hoặc tên khách" className="h-11 rounded-xl pl-10 text-base" />
          </label>
          <button type="submit" className={buttonVariants({ variant: "outline", className: "h-11 rounded-xl px-4" })}>
            Tìm
          </button>
        </form>

        {items.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted-foreground">Chưa có đơn nào.</p>
        ) : (
          <>
            <ListHead grid={GRID}>
              <span>Mã đơn</span>
              <span>Khách hàng</span>
              <span>Kênh</span>
              <span className="text-right">Tổng tiền</span>
              <span>Thanh toán</span>
              <span>Trạng thái</span>
              <span>Thời gian</span>
            </ListHead>
            <ul>
              {items.map((o) => {
                const expired = isExpired(o);
                const hot = o.status === "PENDING" && !expired;
                return (
                  <li
                    key={o.id}
                    className={`relative border-t first:border-t-0 ${hot ? "bg-[#fffaf3] shadow-[inset_3px_0_0_var(--warn)]" : "hover:bg-[#f8faf9]"}`}
                  >
                    <div className={`grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-0.5 px-4 py-3 md:px-5 ${GRID}`}>
                      <Link
                        href={`/admin/don-hang/${o.id}`}
                        aria-label={`${o.code} · ${o.customerName}`}
                        className="font-mono font-bold after:absolute after:inset-0"
                      >
                        {o.code}
                      </Link>
                      <span className="col-start-1 text-sm md:col-start-auto">
                        <span className="font-semibold">{o.customerName}</span>
                        <span className="font-mono text-xs text-muted-foreground max-md:ml-1.5 md:block">{o.customerPhone}</span>
                      </span>
                      <span className="col-start-1 text-xs text-muted-foreground md:col-start-auto">
                        <span className="rounded-lg border px-2 py-0.5 font-semibold whitespace-nowrap">{CHANNEL_LABEL[o.channel]}</span>
                        <span className="ml-1.5 md:hidden">
                          {o.itemCount} món · {formatDateTime(o.createdAt)}
                        </span>
                      </span>
                      <span className="col-start-2 row-start-1 text-right font-mono text-sm font-bold md:col-start-auto md:row-start-auto">
                        {formatVnd(o.totalAmount)}
                      </span>
                      <span className="col-start-2 row-start-3 text-right text-xs text-muted-foreground md:col-start-auto md:row-start-auto md:text-left md:text-[13px]">
                        {o.status !== "CANCELLED" ? PAYMENT_STATUS_LABEL[o.paymentStatus] : "—"}
                      </span>
                      <span className="col-start-2 row-start-2 justify-self-end md:col-start-auto md:row-start-auto md:justify-self-start">
                        {expired ? (
                          <StatusBadge tone="done">Quá hạn giữ</StatusBadge>
                        ) : (
                          <StatusBadge tone={ORDER_TONE[o.status]}>{ORDER_STATUS_LABEL[o.status]}</StatusBadge>
                        )}
                      </span>
                      <span className="hidden text-[13px] whitespace-nowrap text-muted-foreground md:block">
                        {formatDateTime(o.createdAt)}
                        <span className="block text-xs">{o.itemCount} món</span>
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        <Pager
          page={page}
          pages={pages}
          href={(p) => href({ page: p })}
          summary={
            <>
              <span className="font-mono">{total}</span> đơn
            </>
          }
        />
      </section>
    </div>
  );
}
