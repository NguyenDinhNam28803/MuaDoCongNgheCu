import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MessageSquare, Printer } from "lucide-react";
import { CopyLinkButton } from "@/components/shop/copy-link-button";
import { buttonVariants } from "@/components/ui/button";
import { requirePermission } from "@/lib/auth/dal";
import { CONDITION_LABEL } from "@/lib/device-labels";
import { formatVnd } from "@/lib/money";
import { siteUrl } from "@/lib/site-url";
import {
  CHANNEL_LABEL,
  ORDER_STATUS_LABEL,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_LABEL,
  formatDate,
  formatDateTime,
} from "@/lib/order-labels";
import { prisma } from "@/server/db";
import { getOrder } from "@/server/orders/queries";
import { vnMonth } from "@/server/reports/queries";
import { OrderActions, ReturnDeviceButton } from "./order-actions";

export const metadata: Metadata = { title: "Chi tiết đơn" };

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  );
}

/**
 * Khách mất link đơn (đóng tab, đổi máy) thường gọi hỏi lại: chép link để dán vào Zalo, hoặc mở tin nhắn SMS soạn sẵn.
 * Link là bí mật của đơn — chỉ gửi đúng SĐT trong đơn.
 */
function ResendLink({ code, phone, url }: { code: string; phone: string; url: string }) {
  const sms = `sms:${phone}?body=${encodeURIComponent(`Đơn ${code}: xem tình trạng đơn tại ${url}`)}`;
  return (
    <div className="flex flex-wrap gap-2">
      <CopyLinkButton label="Chép link đơn để gửi khách" doneLabel="Đã chép link đơn" url={url} />
      <a href={sms} className={buttonVariants({ variant: "outline", className: "h-11 gap-2 rounded-xl" })}>
        <MessageSquare className="size-4" aria-hidden /> Nhắn SMS link đơn
      </a>
    </div>
  );
}

export default async function OrderPage({ params }: PageProps<"/admin/don-hang/[id]">) {
  const user = await requirePermission("order.sell");
  const { id } = await params;
  const o = await getOrder(prisma, user, id);
  if (!o) notFound();
  const warrantyOf = new Map(o.warranties.map((w) => [w.deviceId, w]));
  const hasWarranty = o.status === "COMPLETED" && o.warranties.length > 0;

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <Link href="/admin/don-hang" className="text-sm font-semibold text-muted-foreground">
        ← Đơn hàng
      </Link>

      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-mono text-xl font-semibold">{o.code}</h1>
          <p className="text-sm text-muted-foreground">
            {CHANNEL_LABEL[o.channel]} · {formatDateTime(o.createdAt)}
          </p>
        </div>
        <span className="rounded-full bg-ink px-3 py-1 text-sm font-semibold text-white" data-testid="order-status">
          {ORDER_STATUS_LABEL[o.status]}
        </span>
      </div>

      {hasWarranty && (
        <Link href={`/admin/don-hang/${o.id}/phieu`} className={buttonVariants({ variant: "outline", className: "h-11 gap-2" })}>
          <Printer className="size-4" aria-hidden /> In phiếu bảo hành
        </Link>
      )}

      <OrderActions orderId={o.id} status={o.status} paymentStatus={o.paymentStatus} />

      <section aria-labelledby="items-h" className="flex flex-col gap-2">
        <h2 id="items-h" className="text-base font-extrabold">
          Hàng trong đơn
        </h2>
        <ul className="flex flex-col gap-2">
          {o.lines.map((l) => {
            const w = l.deviceId ? warrantyOf.get(l.deviceId) : undefined;
            return (
              <li key={l.id} className={`flex flex-col gap-2 rounded-2xl border bg-card p-3.5 ${l.released && !l.returnedAt && o.status !== "CANCELLED" ? "opacity-70" : ""}`}>
                <div className="flex justify-between gap-3">
                  <span className="flex flex-col">
                    <span className="font-medium">
                      {l.name} · {l.variantLabel}
                    </span>
                    {l.kind === "device" ? (
                      <span className="font-mono text-xs text-muted-foreground">
                        {l.imei ?? l.serial}
                        {l.condition && ` · ${CONDITION_LABEL[l.condition]}`}
                        {l.grade && ` · Hạng ${l.grade}`}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">Phụ kiện × {l.quantity}</span>
                    )}
                    {w && <span className="text-xs text-muted-foreground">Bảo hành đến {formatDate(w.endsAt)}</span>}
                    {l.returnedAt && (
                      <span className="text-xs font-semibold text-warn">
                        Khách đã trả máy {formatDateTime(l.returnedAt)} — ghi giảm doanh thu tháng {vnMonth(l.returnedAt).split("-").reverse().join("/")}
                      </span>
                    )}
                  </span>
                  <span className="flex flex-col items-end text-right text-sm">
                    <span className="font-mono">{formatVnd(l.unitPrice * BigInt(l.quantity))}</span>
                    {l.cost !== undefined && <span className="text-xs text-muted-foreground">Vốn {formatVnd(l.cost)}</span>}
                    {l.costPending && <span className="text-xs text-muted-foreground">Chưa có giá vốn</span>}
                    {l.profit !== undefined && (
                      <span className={`text-xs font-semibold ${l.profit < 0n ? "text-destructive" : "text-brand-ink"}`}>Lãi {formatVnd(l.profit)}</span>
                    )}
                  </span>
                </div>
                {l.kind === "device" && l.deviceId && o.status === "COMPLETED" && !l.released && (
                  <ReturnDeviceButton orderId={o.id} deviceId={l.deviceId} />
                )}
              </li>
            );
          })}
        </ul>
        <dl className="rounded-2xl border bg-card px-3.5 py-2">
          <Row label="Tổng tiền" value={<span className="font-mono text-base font-extrabold">{formatVnd(o.totalAmount)}</span>} />
          {o.profit !== undefined && <Row label="Lãi gộp" value={<span className="font-mono">{formatVnd(o.profit)}</span>} />}
          <Row label="Thanh toán" value={`${PAYMENT_METHOD_LABEL[o.paymentMethod]} · ${PAYMENT_STATUS_LABEL[o.paymentStatus]}`} />
          {o.paidAt && <Row label="Nhận tiền lúc" value={formatDateTime(o.paidAt)} />}
          {o.holdUntil && (o.status === "PENDING" || o.status === "CONFIRMED") && <Row label="Giữ máy đến" value={formatDateTime(o.holdUntil)} />}
        </dl>
      </section>

      <section aria-labelledby="cust-h" className="flex flex-col gap-2">
        <h2 id="cust-h" className="text-base font-extrabold">
          Khách hàng
        </h2>
        <dl className="rounded-2xl border bg-card px-3.5 py-2">
          <Row label="Tên" value={o.customerName} />
          <Row label="SĐT" value={<a href={`tel:${o.customerPhone}`} className="font-semibold underline">{o.customerPhone}</a>} />
          {o.address && <Row label="Địa chỉ" value={o.address} />}
          {o.note && <Row label="Ghi chú" value={o.note} />}
          {o.cancelReason && <Row label="Lý do hủy" value={o.cancelReason} />}
          {o.createdByName && <Row label="Người bán" value={o.createdByName} />}
          {o.channel === "ONLINE" && (
            <Row label="Link khách xem đơn" value={<Link href={`/don/${o.accessToken}`} className="font-semibold underline">Mở</Link>} />
          )}
        </dl>
        {o.channel === "ONLINE" && <ResendLink code={o.code} phone={o.customerPhone} url={siteUrl(`/don/${o.accessToken}`)} />}
      </section>

      <section aria-labelledby="log-h" className="flex flex-col gap-2">
        <h2 id="log-h" className="text-base font-extrabold">
          Nhật ký
        </h2>
        <ol className="flex flex-col gap-1.5 text-sm">
          {o.events.map((e, i) => (
            <li key={i} className="flex justify-between gap-3 border-b pb-1.5 last:border-0">
              <span>
                {e.reason ?? ORDER_STATUS_LABEL[e.toStatus]}
                {e.actorName && <span className="text-muted-foreground"> · {e.actorName}</span>}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">{formatDateTime(e.createdAt)}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
