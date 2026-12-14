import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { PageHeader, Panel } from "@/components/admin/ui";
import { buttonVariants } from "@/components/ui/button";
import { requirePermission } from "@/lib/auth/dal";
import { STATUS_LABEL, shortId } from "@/lib/device-labels";
import { formatVnd } from "@/lib/money";
import { formatDate } from "@/lib/order-labels";
import { prisma } from "@/server/db";
import { monthlySummary, returnedDevicesInMonth, SOLD_ROWS_CAP, soldDevicesInMonth, stockSummary, vnMonth, vnMonthRange } from "@/server/reports/queries";
import { getShopInfo } from "@/server/shop/settings";

export const metadata: Metadata = { title: "Báo cáo" };

const monthLabel = (m: string) => `${m.slice(5)}/${m.slice(0, 4)}`;

function delta(cur: bigint, prev: bigint | undefined): { text: string; down: boolean } | null {
  if (prev === undefined || prev === 0n) return null;
  const pct = Number(((cur - prev) * 1000n) / (prev < 0n ? -prev : prev)) / 10;
  return { text: `${pct >= 0 ? "▲" : "▼"} ${Math.abs(pct).toLocaleString("vi-VN")}% so tháng trước`, down: pct < 0 };
}

/** Rút gọn tiền cho nhãn biểu đồ: 262,4 tr. */
function short(v: bigint): string {
  return `${(Number(v / 100_000n) / 10).toLocaleString("vi-VN")} tr`;
}

function Card({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: { text: string; down?: boolean } | string | null;
  tone?: "bad" | "hero";
}) {
  const hero = tone === "hero";
  const subText = typeof sub === "string" ? sub : sub?.text;
  const subDown = typeof sub === "object" && sub?.down;
  return (
    <div className={`flex flex-col gap-1.5 rounded-2xl border p-4 md:px-5 ${hero ? "border-ink bg-ink text-white" : "bg-card"}`}>
      <span className={`text-[13px] ${hero ? "text-on-ink-muted" : "text-muted-foreground"}`}>{label}</span>
      <span className={`font-mono text-xl font-bold md:text-2xl ${tone === "bad" ? "text-destructive" : hero ? "text-brand-bright" : ""}`}>{value}</span>
      {subText && (
        <span className={`text-xs ${hero ? "text-on-ink-muted" : subDown ? "font-semibold text-warn-ink" : "text-muted-foreground"}`}>{subText}</span>
      )}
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
  const [months, { rows: sold, truncated }, { rows: returned }, stock] = await Promise.all([
    monthlySummary(prisma, user, { months: 12, now }),
    soldDevicesInMonth(prisma, user, month),
    returnedDevicesInMonth(prisma, user, month),
    stockSummary(prisma, user, shop.staleDays, now),
  ]);
  // months[0] là tháng hiện tại, càng về sau càng cũ.
  const idx = Math.max(0, months.findIndex((m) => m.month === month));
  const sel = months[idx];
  const prev = months[idx + 1];
  const csvFrom = months[months.length - 1].month;
  const chart = [...months].reverse();
  const max = chart.reduce((m, x) => (x.deviceRevenue > m ? x.deviceRevenue : m), 1n);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Quản lý / Báo cáo"
        title="Báo cáo"
        description="Chỉ chủ cửa hàng xem được. Doanh thu tính theo ngày hoàn tất đơn (giờ Việt Nam)."
        actions={
          <>
            <form method="get" className="flex items-center gap-2">
              <label htmlFor="thang" className="text-[13px] text-muted-foreground">
                Tháng
              </label>
              <select id="thang" name="thang" defaultValue={sel.month} className="h-11 rounded-xl border bg-card px-3 font-mono text-sm">
                {months.map((m) => (
                  <option key={m.month} value={m.month}>
                    {monthLabel(m.month)}
                  </option>
                ))}
              </select>
              <button type="submit" className={buttonVariants({ variant: "outline", className: "h-11 rounded-xl px-3" })}>
                Xem
              </button>
            </form>
            <a
              href={`/admin/bao-cao/so-doanh-thu?tu=${month}&den=${month}`}
              className={buttonVariants({ variant: "outline", className: "h-11 gap-2 rounded-xl px-4" })}
              download
            >
              <Download className="size-4" aria-hidden /> Sổ doanh thu {monthLabel(month)} (CSV)
            </a>
          </>
        }
      />

      <section aria-labelledby="month-h" className="flex flex-col gap-2.5">
        <h2 id="month-h" className="text-base font-extrabold">
          Tháng {monthLabel(sel.month)}
          {sel.month === current && <span className="ml-2 text-sm font-medium text-muted-foreground">(đang diễn ra)</span>}
        </h2>
        <div className="grid grid-cols-2 gap-2.5 md:gap-3.5 lg:grid-cols-4">
          <Card
            label="Doanh thu máy"
            value={formatVnd(sel.deviceRevenue)}
            sub={
              sel.devicesReturned > 0
                ? `Đã trừ ${sel.devicesReturned} máy khách trả (−${formatVnd(sel.returnRevenue)})`
                : delta(sel.deviceRevenue, prev?.deviceRevenue)
            }
          />
          <Card
            label="Lãi gộp"
            value={formatVnd(sel.grossProfit)}
            sub={delta(sel.grossProfit, prev?.grossProfit)}
            tone={sel.grossProfit < 0n ? "bad" : "hero"}
          />
          <Card label="Máy đã bán" value={String(sel.devicesSold)} sub={prev ? `Tháng trước: ${prev.devicesSold}` : null} />
          <Card
            label="Phụ kiện"
            value={formatVnd(sel.accessoryRevenue)}
            sub={
              sel.accessoryUncostedRevenue > 0n
                ? `Lãi ${formatVnd(sel.accessoryProfit)} · ${formatVnd(sel.accessoryUncostedRevenue)} chưa có giá vốn`
                : `Lãi ${formatVnd(sel.accessoryProfit)}`
            }
          />
        </div>
        <p className="text-xs text-muted-foreground">
          Lãi gộp = lãi máy + lãi phụ kiện đã có giá vốn (giá nhập của đúng lô đã bán, lô cũ bán trước). Máy khách trả được trừ ở tháng
          trả, tháng đã bán giữ nguyên.
        </p>
        {stock.unpricedLots > 0 && (
          <p role="status" className="rounded-xl border border-warn-soft bg-warn-wash px-4 py-3 text-sm text-warn-ink">
            <span className="font-semibold">{stock.unpricedLots} lô phụ kiện tồn đầu kỳ chưa nhập giá vốn</span> — phụ kiện bán từ các lô này
            chưa tính vào lãi.{" "}
            <Link href="/admin/catalog" className="font-semibold underline underline-offset-2">
              Nhập giá ở Catalog
            </Link>
          </p>
        )}
      </section>

      <Panel
        aria-labelledby="chart-h"
        title={<span id="chart-h">Doanh thu máy · 12 tháng</span>}
        description="Rê chuột lên cột để xem số, bấm để xem tháng đó. Bảng số đầy đủ ở cuối trang."
        bodyClassName="px-4 pb-4 md:px-5 md:pb-5"
      >
        <div className="flex gap-3">
          <div aria-hidden className="flex h-52 flex-col justify-between text-right font-mono text-[11px] text-muted-foreground">
            <span>{short(max)}</span>
            <span>{short(max / 2n)}</span>
            <span>0</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="relative h-52">
              <div aria-hidden className="absolute inset-0 flex flex-col justify-between">
                <span className="border-t border-muted" />
                <span className="border-t border-muted" />
                <span className="border-t border-faint" />
              </div>
              <ul aria-label="Doanh thu máy theo tháng" className="relative flex h-full items-end gap-1">
                {chart.map((m) => {
                  // Tháng có nhiều máy trả hơn bán có thể âm: cột để trống, số âm vẫn có trong nhãn + bảng.
                  const pct = Math.max(0, Number((m.deviceRevenue * 1000n) / max) / 10);
                  const isSel = m.month === sel.month;
                  const tip = `${monthLabel(m.month)} · ${formatVnd(m.deviceRevenue)}${m.month === current ? " (đang diễn ra)" : ""}`;
                  return (
                    <li key={m.month} className="flex h-full min-w-0 flex-1">
                      <Link
                        href={`/admin/bao-cao?thang=${m.month}`}
                        aria-label={tip}
                        aria-current={isSel ? "true" : undefined}
                        className="group relative flex h-full w-full flex-col items-center justify-end"
                      >
                        <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1.5 hidden -translate-x-1/2 rounded-lg bg-ink px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-white group-hover:block group-focus-visible:block">
                          {tip}
                        </span>
                        {isSel && <span className="mb-1 font-mono text-[11px] font-bold whitespace-nowrap">{short(m.deviceRevenue)}</span>}
                        <span
                          className={`block w-[70%] max-w-11 rounded-t-[4px] group-hover:brightness-90 ${
                            isSel ? "bg-brand-ink" : m.month === current ? "bg-brand-muted" : "bg-brand"
                          }`}
                          style={{ height: `${Math.max(pct, m.deviceRevenue > 0n ? 1 : 0)}%` }}
                        />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div aria-hidden className="mt-2 flex gap-1">
              {chart.map((m) => (
                <span
                  key={m.month}
                  className={`min-w-0 flex-1 text-center font-mono text-[11px] ${m.month === sel.month ? "font-bold" : "text-muted-foreground"}`}
                >
                  T{Number(m.month.slice(5))}
                </span>
              ))}
            </div>
          </div>
        </div>
      </Panel>

      <div className="flex flex-wrap items-start gap-5">
        <Panel
          aria-labelledby="sold-h"
          title={<span id="sold-h">Lãi từng máy — tháng {monthLabel(month)}</span>}
          description={sold.length ? `${sold.length} máy · bấm để mở đơn.` : undefined}
          className="min-w-0 flex-[1_1_420px]"
        >
          {truncated && (
            <p role="status" className="border-t px-5 py-3 text-sm font-semibold text-warn">
              Tháng này bán quá {SOLD_ROWS_CAP.toLocaleString("vi-VN")} máy — danh sách chỉ gồm {SOLD_ROWS_CAP.toLocaleString("vi-VN")} máy đầu
              tháng. Tải sổ doanh thu CSV để xem đủ.
            </p>
          )}
          {sold.length === 0 ? (
            <p className="border-t px-5 py-4 text-sm text-muted-foreground">Chưa bán máy nào trong tháng.</p>
          ) : (
            <ul className="flex flex-col divide-y border-t" aria-label="Máy đã bán trong tháng">
              {sold.map((r) => (
                <li key={`${r.orderId}-${r.deviceId}`}>
                  <Link href={`/admin/don-hang/${r.orderId}`} className="flex justify-between gap-3 px-4 py-3 text-sm hover:bg-subtle md:px-5">
                    <span className="flex min-w-0 flex-col">
                      <span className="font-semibold">{r.name}</span>
                      <span className="text-xs text-muted-foreground">
                        <span className="font-mono">{r.orderCode}</span> · {formatDate(r.soldAt)} · {r.daysInStock} ngày trong kho
                      </span>
                      {r.returnedAt && (
                        <span className="mt-0.5 w-fit rounded-lg bg-warn-soft px-2 py-0.5 text-xs font-semibold text-warn-ink">
                          Khách trả {formatDate(r.returnedAt)} — trừ ở tháng {monthLabel(vnMonth(r.returnedAt))}
                        </span>
                      )}
                    </span>
                    <span className="flex flex-col items-end">
                      <span className="font-mono">{formatVnd(r.salePrice)}</span>
                      <span className={`font-mono text-xs font-bold ${r.profit < 0n ? "text-destructive" : "text-brand-ink"}`}>
                        Lãi {formatVnd(r.profit)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {returned.length > 0 && (
          <Panel
            aria-labelledby="returned-h"
            title={<span id="returned-h">Khách trả trong tháng {monthLabel(month)}</span>}
            description="Bút toán âm: trừ đúng giá bán và giá vốn của lần bán gốc (kể cả đơn bán tháng trước)."
            className="min-w-0 flex-[1_1_420px]"
          >
            <ul className="flex flex-col divide-y border-t" aria-label="Máy khách trả trong tháng">
              {returned.map((r) => (
                <li key={`${r.orderId}-${r.deviceId}`}>
                  <Link href={`/admin/don-hang/${r.orderId}`} className="flex justify-between gap-3 px-4 py-3 text-sm hover:bg-subtle md:px-5">
                    <span className="flex min-w-0 flex-col">
                      <span className="font-semibold">{r.name}</span>
                      <span className="text-xs text-muted-foreground">
                        <span className="font-mono">{r.orderCode}</span> · bán {formatDate(r.soldAt)} · trả {formatDate(r.returnedAt!)}
                      </span>
                    </span>
                    <span className="flex flex-col items-end">
                      <span className="font-mono text-destructive">−{formatVnd(r.salePrice)}</span>
                      <span className="font-mono text-xs text-muted-foreground">Lãi bị trừ {formatVnd(r.profit)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        )}

        <Panel
          aria-labelledby="stock-h"
          title={<span id="stock-h">Kho hiện tại</span>}
          description="Tiền đang nằm trong kho và máy cần đẩy."
          className="min-w-0 flex-[1_1_380px]"
        >
          <div className="grid grid-cols-2 gap-px border-y bg-muted">
            <div className="bg-card px-4 py-3.5 md:px-5">
              <span className="text-xs text-muted-foreground">Máy trong kho</span>
              <span className="block font-mono text-lg font-bold">{stock.devices}</span>
            </div>
            <div className="bg-card px-4 py-3.5 md:px-5">
              <span className="text-xs text-muted-foreground">Tiền vốn nằm trong kho</span>
              <span className="block font-mono text-lg font-bold">{formatVnd(stock.capital)}</span>
            </div>
            <div className="bg-card px-4 py-3.5 md:px-5">
              <span className="text-xs text-muted-foreground">Vốn phụ kiện trong kho</span>
              <span className="block font-mono text-lg font-bold">{formatVnd(stock.accessoryCapital)}</span>
            </div>
            <div className="bg-card px-4 py-3.5 md:px-5">
              <span className="text-xs text-muted-foreground">Giá trị niêm yết</span>
              <span className="block font-mono text-lg font-bold">{formatVnd(stock.listedValue)}</span>
            </div>
            <div className={`col-span-2 px-4 py-3.5 md:px-5 ${stock.stale.length ? "bg-warn-wash text-warn-ink" : "bg-card"}`}>
              <span className="text-xs font-semibold">Tồn quá {shop.staleDays} ngày</span>
              <span className={`block font-mono text-lg font-bold ${stock.stale.length ? "" : "text-foreground"}`}>{stock.stale.length}</span>
            </div>
          </div>
          {stock.stale.length > 0 && (
            <ul className="flex flex-col divide-y" aria-label="Máy tồn lâu">
              {stock.stale.slice(0, 30).map((d) => (
                <li key={d.id}>
                  <Link href={`/admin/kho/${d.id}`} className="flex justify-between gap-3 px-4 py-3 text-sm hover:bg-subtle md:px-5">
                    <span className="flex min-w-0 flex-col">
                      <span className="font-semibold">{d.name}</span>
                      <span className="text-xs text-muted-foreground">
                        <span className="font-mono">{shortId(d.imei, d.serial)}</span> · {STATUS_LABEL[d.status]} · vốn {formatVnd(d.cost)}
                      </span>
                    </span>
                    <span className="flex flex-col items-end gap-0.5">
                      <span className="font-mono">{formatVnd(d.listPrice)}</span>
                      <span className="rounded-lg bg-warn-soft px-2 py-0.5 font-mono text-xs font-semibold text-warn-ink">{d.ageDays} ngày</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel
        aria-labelledby="table-h"
        title={<span id="table-h">12 tháng gần nhất</span>}
        description="Bảng số của biểu đồ phía trên."
        action={
          <a href={`/admin/bao-cao/so-doanh-thu?tu=${csvFrom}&den=${current}`} className="text-sm font-semibold text-brand hover:text-brand-ink" download>
            Tải sổ doanh thu 12 tháng (CSV)
          </a>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-y bg-subtle text-left text-xs font-bold tracking-wide text-muted-foreground uppercase">
                <th className="px-5 py-2.5">Tháng</th>
                <th className="px-5 py-2.5 text-right">Máy bán</th>
                <th className="px-5 py-2.5 text-right">Máy trả</th>
                <th className="px-5 py-2.5 text-right">Doanh thu máy</th>
                <th className="px-5 py-2.5 text-right">Giá vốn máy</th>
                <th className="px-5 py-2.5 text-right">Phụ kiện</th>
                <th className="px-5 py-2.5 text-right">Lãi phụ kiện</th>
                <th className="px-5 py-2.5 text-right">Lãi gộp</th>
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.month} className={`border-b last:border-0 ${m.month === month ? "bg-brand-soft" : "hover:bg-subtle"}`}>
                  <td className="px-5 py-2.5">
                    <Link href={`/admin/bao-cao?thang=${m.month}`} className="font-mono font-bold underline-offset-2 hover:underline">
                      {monthLabel(m.month)}
                    </Link>
                  </td>
                  <td className="px-5 py-2.5 text-right font-mono">{m.devicesSold}</td>
                  <td className="px-5 py-2.5 text-right font-mono">
                    {m.devicesReturned > 0 ? (
                      <>
                        {m.devicesReturned}
                        <span className="block text-[11px] text-destructive">−{formatVnd(m.returnRevenue)}</span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">0</span>
                    )}
                  </td>
                  <td className={`px-5 py-2.5 text-right font-mono ${m.deviceRevenue < 0n ? "text-destructive" : ""}`}>{formatVnd(m.deviceRevenue)}</td>
                  <td className="px-5 py-2.5 text-right font-mono text-muted-foreground">{formatVnd(m.deviceCost)}</td>
                  <td className="px-5 py-2.5 text-right font-mono">{formatVnd(m.accessoryRevenue)}</td>
                  <td className="px-5 py-2.5 text-right font-mono">
                    {formatVnd(m.accessoryProfit)}
                    {m.accessoryUncostedRevenue > 0n && (
                      <span className="block text-[11px] text-warn-ink">{formatVnd(m.accessoryUncostedRevenue)} chưa có giá vốn</span>
                    )}
                  </td>
                  <td className={`px-5 py-2.5 text-right font-mono font-bold ${m.grossProfit < 0n ? "text-destructive" : ""}`}>{formatVnd(m.grossProfit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="border-t px-5 py-3.5 text-xs text-muted-foreground">
          Máy khách trả: lần bán giữ ở tháng bán, lần trả trừ ở tháng trả (doanh thu và giá vốn máy là số thuần) — sổ tháng đã qua không
          đổi. Giá vốn máy = giá nhập + chi phí của đúng lần nhập đã bán. Giá vốn phụ kiện = giá của lô đã lấy hàng (lô nhập trước bán trước); phụ kiện bán từ lô chưa có giá không tính vào lãi cho tới khi nhập giá.
        </p>
      </Panel>
    </div>
  );
}
