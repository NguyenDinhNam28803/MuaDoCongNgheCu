import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { formatVnd } from "@/lib/money";
import { PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL, formatDateTime } from "@/lib/order-labels";
import { shopInfo } from "@/lib/shop-data";
import { prisma } from "@/server/db";
import { getPublicOrder, type PublicOrder } from "@/server/orders/queries";
import { bankConfigured, vietQrImageUrl } from "@/server/orders/vietqr";

// Link bí mật: không cho máy tìm kiếm lập chỉ mục, không gửi URL (chứa mã) sang trang khác.
export const metadata: Metadata = { title: "Đơn của bạn", robots: { index: false, follow: false }, referrer: "no-referrer" };

const STATUS_TEXT: Record<PublicOrder["status"], { title: string; tone: string }> = {
  PENDING: { title: "Đã nhận đơn — chờ cửa hàng gọi xác nhận", tone: "bg-warn-soft text-warn-ink" },
  CONFIRMED: { title: "Cửa hàng đã xác nhận, máy đang được giữ cho bạn", tone: "bg-brand-soft text-brand-ink" },
  COMPLETED: { title: "Đã hoàn tất — cảm ơn bạn!", tone: "bg-brand-soft text-brand-ink" },
  CANCELLED: { title: "Đơn đã hủy", tone: "bg-muted text-muted-foreground" },
};

export default function CustomerOrderPage({ params }: PageProps<"/don/[token]">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Đang tải…</p>}>
      <CustomerOrder params={params} />
    </Suspense>
  );
}

async function CustomerOrder({ params }: { params: PageProps<"/don/[token]">["params"] }) {
  const { token } = await params;
  const [o, shop] = await Promise.all([getPublicOrder(prisma, token), shopInfo()]);
  if (!o) notFound();

  const open = o.status === "PENDING" || o.status === "CONFIRMED";
  const showPayment = open && o.paymentMethod === "BANK_TRANSFER" && o.paymentStatus === "UNPAID";
  const qr = showPayment ? vietQrImageUrl(shop, o.totalAmount, o.code) : null;
  const s = STATUS_TEXT[o.status];
  const Icon = o.status === "CANCELLED" ? XCircle : o.status === "COMPLETED" ? CheckCircle2 : Clock;

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-5">
      <div>
        <p className="text-sm text-muted-foreground">Đơn hàng</p>
        <h1 className="font-mono text-2xl font-extrabold" data-testid="order-code">
          {o.code}
        </h1>
      </div>

      <div className={`flex items-start gap-2.5 rounded-2xl p-4 ${s.tone}`} data-testid="order-status">
        <Icon className="mt-0.5 size-5 shrink-0" aria-hidden />
        <div className="flex flex-col gap-1">
          <p className="font-bold">{s.title}</p>
          {open && o.holdUntil && <p className="text-sm">Giữ máy đến {formatDateTime(o.holdUntil)}.</p>}
          {o.status === "CANCELLED" && o.cancelReason && <p className="text-sm">Lý do: {o.cancelReason}</p>}
        </div>
      </div>

      <section aria-labelledby="items-h" className="flex flex-col gap-2 rounded-2xl border bg-card p-4">
        <h2 id="items-h" className="font-extrabold">
          Máy bạn đặt
        </h2>
        {o.lines.map((l, i) => (
          <p key={i} className="flex justify-between gap-3 text-sm">
            <span>
              {l.name} {l.variantLabel}
              {l.grade && ` · Hạng ${l.grade}`}
              {l.quantity > 1 && ` × ${l.quantity}`}
            </span>
            <span className="font-mono">{formatVnd(l.unitPrice * BigInt(l.quantity))}</span>
          </p>
        ))}
        <p className="flex justify-between border-t pt-2 font-bold">
          <span>Tổng</span>
          <span className="font-mono">{formatVnd(o.totalAmount)}</span>
        </p>
        <p className="text-sm text-muted-foreground">
          {o.delivery === "DELIVERY" ? "Giao tận nơi" : "Nhận tại cửa hàng"} · {PAYMENT_METHOD_LABEL[o.paymentMethod]} ·{" "}
          {PAYMENT_STATUS_LABEL[o.paymentStatus]}
        </p>
      </section>

      {showPayment && (
        <section aria-labelledby="pay-h" className="flex flex-col items-center gap-3 rounded-2xl border bg-card p-4 text-center">
          <h2 id="pay-h" className="font-extrabold">
            Chuyển khoản
          </h2>
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element -- ảnh QR từ img.vietqr.io (có trong CSP)
            <img src={qr} alt={`Mã VietQR chuyển ${formatVnd(o.totalAmount)}, nội dung ${o.code}`} width={270} height={320} className="rounded-xl border" />
          ) : null}
          {bankConfigured(shop) ? (
            <dl className="w-full text-sm">
              <div className="flex justify-between py-1">
                <dt className="text-muted-foreground">Số tài khoản</dt>
                <dd className="font-mono font-semibold">{shop.bankAccountNo}</dd>
              </div>
              {shop.bankAccountName && (
                <div className="flex justify-between py-1">
                  <dt className="text-muted-foreground">Chủ tài khoản</dt>
                  <dd className="font-semibold">{shop.bankAccountName}</dd>
                </div>
              )}
              <div className="flex justify-between py-1">
                <dt className="text-muted-foreground">Số tiền</dt>
                <dd className="font-mono font-semibold">{formatVnd(o.totalAmount)}</dd>
              </div>
              <div className="flex justify-between py-1">
                <dt className="text-muted-foreground">Nội dung</dt>
                <dd className="font-mono font-semibold">{o.code}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm">Cửa hàng sẽ gửi thông tin chuyển khoản khi gọi xác nhận.</p>
          )}
          <p className="text-[13px] text-muted-foreground">Ghi đúng nội dung để cửa hàng đối chiếu nhanh. Bạn cũng có thể trả khi nhận máy.</p>
        </section>
      )}

      <p className="text-sm text-muted-foreground">
        Lưu lại trang này để xem tình trạng đơn. Cần đổi lịch hoặc hủy, gọi{" "}
        <a href={`tel:${shop.phone}`} className="font-semibold text-foreground underline">
          {shop.phone}
        </a>{" "}
        hoặc Zalo {shop.zalo}.
      </p>
    </div>
  );
}
