import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ClipboardCheck,
  Clock,
  FileText,
  Lock,
  Package,
  Phone,
  Settings,
  ShoppingCart,
  SquarePlus,
  TrendingUp,
} from "lucide-react";
import { ListHead, Panel, StatTile, StatusBadge } from "@/components/admin/ui";
import { requireUser } from "@/lib/auth/dal";
import { formatVnd } from "@/lib/money";
import { CHANNEL_LABEL, ORDER_STATUS_LABEL, formatDateTime } from "@/lib/order-labels";
import { can } from "@/server/auth/permissions";
import { prisma } from "@/server/db";
import { countPipeline, countStale } from "@/server/inventory/queries";
import { countOrdersByStatus, listOrders } from "@/server/orders/queries";
import { getShopInfo } from "@/server/shop/settings";
import { ORDER_TONE } from "./don-hang/tone";

export const metadata: Metadata = { title: "Tổng quan" };

const WEEKDAY = new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" });

export default async function AdminHomePage() {
  const user = await requireUser();
  const canSell = can(user.role, "order.sell");
  const now = new Date();
  const shop = await getShopInfo(prisma);
  const [p, stale, orders, recent] = await Promise.all([
    countPipeline(prisma, now),
    countStale(prisma, shop.staleDays, now),
    canSell ? countOrdersByStatus(prisma, user, now) : null,
    canSell ? listOrders(prisma, user, { page: 1 }).then((r) => r.items.slice(0, 5)) : Promise.resolve([]),
  ]);
  // Chỉ đơn còn hạn giữ mới cần gọi khách; đơn quá hạn: máy đã mở bán lại, cron sẽ tự hủy.
  const pending = orders?.pendingActive ?? 0;
  const expired = orders?.pendingExpired ?? 0;
  const processing = p.intake + p.inspecting + p.refurbishing;
  const todoCount = (pending > 0 ? 1 : 0) + (stale > 0 ? 1 : 0) + (p.intake > 0 ? 1 : 0);

  const steps = [
    { n: "01", label: "Mới nhập", hint: "chờ kiểm định", value: p.intake, href: "/admin/kho?tab=processing&step=intake" },
    { n: "02", label: "Kiểm định", hint: "đang kiểm tra", value: p.inspecting, href: "/admin/kho?tab=processing&step=inspecting" },
    { n: "03", label: "Tân trang", hint: "vệ sinh, thay pin", value: p.refurbishing, href: "/admin/kho?tab=processing&step=refurbishing" },
    { n: "04", label: "Đang bán", hint: "website + quầy", value: p.listed, href: "/admin/kho?tab=listed", on: true },
    { n: "05", label: "Đang giữ", hint: "khách đã đặt", value: p.reserved, href: "/admin/kho?tab=reserved" },
    { n: "06", label: "Đã bán", hint: "tổng cộng", value: p.sold, href: "/admin/kho?tab=sold" },
  ];

  const todos = [
    pending > 0 && {
      key: "pending",
      tone: "warn" as const,
      icon: Phone,
      title: `${pending} đơn website chờ xác nhận`,
      desc: "Gọi khách xác nhận trước khi hết thời gian giữ máy.",
      action: { label: "Xử lý", href: "/admin/don-hang?status=PENDING", primary: true },
    },
    expired > 0 && {
      key: "expired",
      tone: "info" as const,
      icon: Clock,
      title: `${expired} đơn website đã quá hạn giữ máy`,
      desc: "Máy đã mở bán lại. Đơn sẽ tự hủy ở lần dọn dẹp kế tiếp; khách đã chuyển khoản thì cần hoàn tiền.",
      action: { label: "Xem đơn", href: "/admin/don-hang?status=PENDING" },
    },
    stale > 0 && {
      key: "stale",
      tone: "warn" as const,
      icon: AlertTriangle,
      title: `${stale} máy tồn kho quá ${shop.staleDays} ngày`,
      desc: "Tính từ ngày vào kho, kể cả máy chưa lên kệ. Cân nhắc giảm giá hoặc đưa lên đầu trang chủ.",
      // Chủ: trang Báo cáo có đúng danh sách máy tồn lâu; nhân viên không xem được Báo cáo → mở kho.
      action: { label: "Xem máy", href: can(user.role, "report.viewProfit") ? "/admin/bao-cao" : "/admin/kho?tab=listed" },
    },
    p.intake > 0 && {
      key: "intake",
      tone: "info" as const,
      icon: ClipboardCheck,
      title: `${p.intake} máy chờ kiểm định`,
      desc: "Máy mới nhập hoặc khách trả về, cần kiểm định trước khi lên kệ.",
      action: { label: "Kiểm định", href: "/admin/kho?tab=processing&step=intake" },
    },
  ].filter((t): t is Exclude<typeof t, false> => Boolean(t));

  const actions = [
    { label: "Bán tại quầy", href: "/admin/ban-hang", icon: ShoppingCart, show: canSell },
    { label: "Nhập máy", href: "/admin/nhap-may", icon: SquarePlus, show: can(user.role, "device.intake") },
    { label: "Kiểm định", href: "/admin/kho?tab=processing", icon: ClipboardCheck, show: can(user.role, "device.inspect") },
    { label: "Xem kho", href: "/admin/kho", icon: Package, show: true },
    { label: "Cài đặt cửa hàng", href: "/admin/cai-dat", icon: Settings, show: can(user.role, "user.manage") },
  ]
    .filter((a) => a.show)
    .slice(0, 4);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="mb-1 font-mono text-xs font-semibold tracking-wide text-brand uppercase">{WEEKDAY.format(now)}</p>
        <h1 className="text-2xl font-extrabold tracking-tight md:text-[28px]">Xin chào, {user.name}</h1>
        <p className="text-sm text-muted-foreground md:text-[15px]">
          {todoCount > 0 ? `Có ${todoCount} việc cần xử lý hôm nay.` : "Hôm nay chưa có việc gì gấp."}
        </p>
      </div>

      <section aria-label="Kho hiện tại" className="grid grid-cols-2 gap-2.5 md:gap-3.5 lg:grid-cols-4">
        <StatTile href="/admin/kho?tab=processing" icon={<Clock />} value={processing} label="Chờ xử lý" hint="nhập · kiểm định · tân trang" />
        <StatTile href="/admin/kho?tab=listed" icon={<TrendingUp />} value={p.listed} label="Đang bán" hint="đang hiện trên website" />
        <StatTile href="/admin/kho?tab=reserved" icon={<Lock />} value={p.reserved} label="Đang giữ" hint="khách đã đặt" />
        {canSell && (
          <StatTile
            href="/admin/don-hang?status=PENDING"
            icon={<FileText />}
            value={pending}
            label="Đơn chờ xác nhận"
            hint="cần gọi xác nhận"
            tone={pending > 0 ? "warn" : "default"}
          />
        )}
      </section>

      <Panel
        aria-label="Dòng máy qua cửa hàng"
        title="Dòng máy qua cửa hàng"
        description="Mỗi máy đi qua các bước này. Bấm một bước để mở đúng danh sách."
        action={
          <Link href="/admin/kho" className="text-sm font-semibold text-brand hover:text-brand-ink">
            Mở kho →
          </Link>
        }
        bodyClassName="px-4 pb-4 md:px-5 md:pb-5"
      >
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:flex xl:items-stretch xl:gap-1.5">
          {steps.map((s, i) => (
            <li key={s.n} className="flex gap-1.5 xl:flex-1">
              {i > 0 && (
                <span className="hidden items-center text-[#9aa5b1] xl:flex" aria-hidden>
                  <ArrowRight className="size-5" />
                </span>
              )}
              <Link
                href={s.href}
                className={`flex min-h-28 flex-1 flex-col gap-1 rounded-[14px] border p-4 ${
                  s.on ? "border-ink bg-ink text-white" : "bg-card hover:border-ink"
                }`}
              >
                <span className={`font-mono text-[11px] font-semibold ${s.on ? "text-brand-bright" : "text-muted-foreground"}`}>{s.n}</span>
                <span className="text-sm font-bold">{s.label}</span>
                <span className={`text-xs ${s.on ? "text-[#c9d1d9]" : "text-muted-foreground"}`}>{s.hint}</span>
                <span className="mt-auto font-mono text-[28px] font-bold">{s.value}</span>
              </Link>
            </li>
          ))}
        </ol>
      </Panel>

      <div className="flex flex-wrap items-start gap-5">
        <Panel aria-label="Việc cần làm" title="Việc cần làm" description="Sắp theo mức gấp." className="min-w-0 flex-[3_1_420px]">
          {todos.length === 0 ? (
            <p className="border-t px-5 py-4 text-sm text-muted-foreground">Không có việc tồn đọng.</p>
          ) : (
            <ul>
              {todos.map((t) => (
                <li key={t.key} className="flex items-center gap-3.5 border-t px-4 py-3.5 md:px-5">
                  <span
                    className={`inline-flex size-10 shrink-0 items-center justify-center rounded-xl ${
                      t.tone === "warn" ? "bg-warn-soft text-warn-ink" : "bg-[#e7eefa] text-[#1e4fa8]"
                    }`}
                    aria-hidden
                  >
                    <t.icon className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-bold">{t.title}</span>
                    <span className="block text-[13px] text-muted-foreground">{t.desc}</span>
                  </span>
                  <Link
                    href={t.action.href}
                    className={`inline-flex h-10 shrink-0 items-center rounded-[10px] px-3 text-[13px] font-bold ${
                      t.action.primary ? "bg-brand text-white hover:bg-brand-ink" : "border bg-card hover:border-ink"
                    }`}
                  >
                    {t.action.label}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <section aria-label="Thao tác nhanh" className="grid min-w-0 flex-[2_1_300px] grid-cols-2 gap-2.5 md:gap-3">
          {actions.map(({ label, href, icon: Icon }, i) => (
            <Link
              key={label}
              href={href}
              className={`flex min-h-24 flex-col justify-between gap-3 rounded-2xl p-4 font-semibold md:min-h-26 md:text-[15px] ${
                i === 0 ? "bg-ink text-white hover:bg-[#1f2933]" : "border bg-card hover:border-ink"
              }`}
            >
              <Icon className={`size-6 ${i === 0 ? "text-brand-bright" : "text-brand"}`} aria-hidden />
              {label}
            </Link>
          ))}
        </section>
      </div>

      {canSell && (
        <Panel
          aria-label="Đơn hàng gần đây"
          title="Đơn hàng gần đây"
          description="5 đơn mới nhất từ mọi kênh."
          action={
            <Link href="/admin/don-hang" className="text-sm font-semibold text-brand hover:text-brand-ink">
              Tất cả đơn →
            </Link>
          }
        >
          {recent.length === 0 ? (
            <p className="border-t px-5 py-4 text-sm text-muted-foreground">Chưa có đơn nào.</p>
          ) : (
            <>
              <ListHead grid="grid-cols-[1.1fr_1.6fr_0.8fr_1fr_1fr_1fr]">
                <span>Mã đơn</span>
                <span>Khách hàng</span>
                <span>Kênh</span>
                <span className="text-right">Tổng tiền</span>
                <span>Trạng thái</span>
                <span>Thời gian</span>
              </ListHead>
              <ul>
                {recent.map((o) => (
                  <li key={o.id} className="relative border-t first:border-t-0 hover:bg-[#f8faf9] md:first:border-t-0">
                    <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 px-4 py-3 md:grid-cols-[1.1fr_1.6fr_0.8fr_1fr_1fr_1fr] md:items-center md:px-5">
                      <Link
                        href={`/admin/don-hang/${o.id}`}
                        aria-label={`${o.code} · ${o.customerName}`}
                        className="font-mono font-semibold after:absolute after:inset-0"
                      >
                        {o.code}
                      </Link>
                      <span className="col-start-1 text-sm md:col-start-auto">
                        <span className="font-semibold">{o.customerName}</span>
                        <span className="block font-mono text-xs text-muted-foreground">{o.customerPhone}</span>
                      </span>
                      <span className="hidden text-sm text-muted-foreground md:block">{CHANNEL_LABEL[o.channel]}</span>
                      <span className="col-start-2 row-start-1 text-right font-mono text-sm font-semibold md:col-start-auto md:row-start-auto">
                        {formatVnd(o.totalAmount)}
                      </span>
                      <span className="col-start-2 row-start-2 justify-self-end md:col-start-auto md:row-start-auto md:justify-self-start">
                        <StatusBadge tone={ORDER_TONE[o.status]}>{ORDER_STATUS_LABEL[o.status]}</StatusBadge>
                      </span>
                      <span className="hidden text-[13px] text-muted-foreground md:block">{formatDateTime(o.createdAt)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>
      )}
    </div>
  );
}
