import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { requirePermission } from "@/lib/auth/dal";
import { STATUS_LABEL, shortId } from "@/lib/device-labels";
import { formatVnd } from "@/lib/money";
import { formatDate } from "@/lib/order-labels";
import { prisma } from "@/server/db";
import { monthlySummary, SOLD_ROWS_CAP, soldDevicesInMonth, stockSummary, vnMonth, vnMonthRange } from "@/server/reports/queries";
import { getShopInfo } from "@/server/shop/settings";

export const metadata: Metadata = { title: "Báo cáo" };

const monthLabel = (m: string) => `${m.slice(5)}/${m.slice(0, 4)}`;

function delta(cur: bigint, prev: bigint): string | null {
  if (prev === 0n) return null;
  const pct = Number(((cur - prev) * 1000n) / (prev < 0n ? -prev : prev)) / 10;
  return `${pct >= 0 ? "▲" : "▼"} ${Math.abs(pct).toLocaleString("vi-VN")}% so tháng trước`;
}

function Card({ label, value, sub, tone }: { label: string; value: string; sub?: string | null; tone?: "bad" }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-2xl border bg-card p-3.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={`font-mono text-lg font-extrabold ${tone === "bad" ? "text-destructive" : ""}`}>{value}</span>
      {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
    </div>
  );
}

export default async function ReportsPage({ searchParams }: PageProps<"/admin/bao-cao">) {
  const user = await requirePermission("report.viewProfit");
  const now = new Date();
  const current = vnMonth(now);
  const raw = (await searchParams).thang;
  const month = typeof raw === "string" && vnMonthRange(raw) ? raw : current;

  const shop = await getShopInfo(prisma);
  const [months, { rows: sold, truncated }, stock] = await Promise.all([
    monthlySummary(prisma, user, { months: 12, now }),
    soldDevicesInMonth(prisma, user, month),
    stockSummary(prisma, user, shop.staleDays, now),
  ]);
  const [cur, prev] = months;
  const csvFrom = months[months.length - 1].month;

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Báo cáo</h1>
        <a
          href={`/admin/bao-cao/so-doanh-thu?tu=${month}&den=${month}`}
          className={buttonVariants({ variant: "outline", className: "h-11 gap-2" })}
          download
        >
          <Download className="size-4" aria-hidden /> Sổ doanh thu {monthLabel(month)} (CSV)
        </a>
      </div>

      <section aria-labelledby="month-h" className="flex flex-col gap-2">
        <h2 id="month-h" className="text-base font-extrabold">
          Tháng {monthLabel(cur.month)}
        </h2>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Card label="Doanh thu máy" value={formatVnd(cur.deviceRevenue)} sub={delta(cur.deviceRevenue, prev.deviceRevenue)} />
          <Card label="Lãi gộp máy" value={formatVnd(cur.grossProfit)} sub={delta(cur.grossProfit, prev.grossProfit)} tone={cur.grossProfit < 0n ? "bad" : undefined} />
          <Card label="Máy đã bán" value={String(cur.devicesSold)} sub={`Tháng trước: ${prev.devicesSold}`} />
          <Card label="Doanh thu phụ kiện" value={formatVnd(cur.accessoryRevenue)} />
        </div>
      </section>

      <section aria-labelledby="stock-h" className="flex flex-col gap-2">
        <h2 id="stock-h" className="text-base font-extrabold">
          Kho hiện tại
        </h2>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Card label="Máy trong kho" value={String(stock.devices)} />
          <Card label="Tiền vốn nằm trong kho" value={formatVnd(stock.capital)} />
          <Card label="Giá trị niêm yết" value={formatVnd(stock.listedValue)} />
          <Card label={`Tồn quá ${shop.staleDays} ngày`} value={String(stock.stale.length)} tone={stock.stale.length ? "bad" : undefined} />
        </div>
        {stock.stale.length > 0 && (
          <ul className="flex flex-col divide-y rounded-2xl border bg-card" aria-label="Máy tồn lâu">
            {stock.stale.slice(0, 30).map((d) => (
              <li key={d.id}>
                <Link href={`/admin/kho/${d.id}`} className="flex justify-between gap-3 px-3.5 py-2.5 text-sm hover:bg-muted">
                  <span className="flex flex-col">
                    <span className="font-medium">{d.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {shortId(d.imei, d.serial)} · {STATUS_LABEL[d.status]} · vốn {formatVnd(d.cost)}
                    </span>
                  </span>
                  <span className="flex flex-col items-end">
                    <span className="font-mono">{formatVnd(d.listPrice)}</span>
                    <span className="text-xs font-semibold text-warn">{d.ageDays} ngày</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="table-h" className="flex flex-col gap-2">
        <h2 id="table-h" className="text-base font-extrabold">
          12 tháng gần nhất
        </h2>
        <div className="-mx-4 overflow-x-auto px-4">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2 font-medium">Tháng</th>
                <th className="py-2 text-right font-medium">Máy bán</th>
                <th className="py-2 text-right font-medium">Doanh thu máy</th>
                <th className="py-2 text-right font-medium">Giá vốn</th>
                <th className="py-2 text-right font-medium">Lãi gộp</th>
                <th className="py-2 text-right font-medium">Phụ kiện</th>
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.month} className={`border-b last:border-0 ${m.month === month ? "bg-brand-soft" : ""}`}>
                  <td className="py-2">
                    <Link href={`/admin/bao-cao?thang=${m.month}`} className="font-semibold underline-offset-2 hover:underline">
                      {monthLabel(m.month)}
                    </Link>
                  </td>
                  <td className="py-2 text-right font-mono">{m.devicesSold}</td>
                  <td className="py-2 text-right font-mono">{formatVnd(m.deviceRevenue)}</td>
                  <td className="py-2 text-right font-mono">{formatVnd(m.deviceCost)}</td>
                  <td className={`py-2 text-right font-mono font-semibold ${m.grossProfit < 0n ? "text-destructive" : ""}`}>{formatVnd(m.grossProfit)}</td>
                  <td className="py-2 text-right font-mono">{formatVnd(m.accessoryRevenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">
          Doanh thu tính theo ngày hoàn tất đơn (giờ Việt Nam); máy khách trả không tính. Giá vốn = giá nhập + chi phí của đúng lần
          nhập đã bán. Phụ kiện chưa có giá vốn nên không tính vào lãi.{" "}
          <a href={`/admin/bao-cao/so-doanh-thu?tu=${csvFrom}&den=${cur.month}`} className="font-semibold underline" download>
            Tải sổ doanh thu 12 tháng (CSV)
          </a>
        </p>
      </section>

      <section aria-labelledby="sold-h" className="flex flex-col gap-2">
        <h2 id="sold-h" className="text-base font-extrabold">
          Lãi từng máy — tháng {monthLabel(month)}
        </h2>
        {truncated && (
          <p role="status" className="text-sm font-semibold text-warn">
            Tháng này bán quá {SOLD_ROWS_CAP.toLocaleString("vi-VN")} máy — danh sách chỉ gồm {SOLD_ROWS_CAP.toLocaleString("vi-VN")} máy đầu
            tháng. Tải sổ doanh thu CSV để xem đủ.
          </p>
        )}
        {sold.length === 0 ? (
          <p className="text-sm text-muted-foreground">Chưa bán máy nào trong tháng.</p>
        ) : (
          <ul className="flex flex-col divide-y rounded-2xl border bg-card" aria-label="Máy đã bán trong tháng">
            {sold.map((r) => (
              <li key={`${r.orderId}-${r.deviceId}`}>
                <Link href={`/admin/don-hang/${r.orderId}`} className="flex justify-between gap-3 px-3.5 py-2.5 text-sm hover:bg-muted">
                  <span className="flex flex-col">
                    <span className="font-medium">{r.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {r.orderCode} · {formatDate(r.soldAt)} · {r.daysInStock} ngày trong kho
                    </span>
                  </span>
                  <span className="flex flex-col items-end">
                    <span className="font-mono">{formatVnd(r.salePrice)}</span>
                    <span className={`font-mono text-xs font-semibold ${r.profit < 0n ? "text-destructive" : "text-brand-ink"}`}>
                      Lãi {formatVnd(r.profit)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
