import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Search, SquarePlus } from "lucide-react";
import { FilterChips, ListHead, Pager, PageHeader, StatusBadge } from "@/components/admin/ui";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireUser } from "@/lib/auth/dal";
import { CONDITION_LABEL, STATUS_LABEL, shortId } from "@/lib/device-labels";
import { formatVnd } from "@/lib/money";
import { can } from "@/server/auth/permissions";
import { prisma } from "@/server/db";
import {
  INVENTORY_TABS,
  PAGE_SIZE,
  PROCESSING_STEPS,
  countDevicesByTab,
  countPipeline,
  isProcessingStep,
  listDevices,
  type InventoryTab,
  type ProcessingStep,
} from "@/server/inventory/queries";
import { stockSummary } from "@/server/reports/queries";
import { getShopInfo } from "@/server/shop/settings";
import { parsePageParam } from "@/lib/page-param";

export const metadata: Metadata = { title: "Kho" };

const TAB_LABEL: Record<InventoryTab, string> = {
  processing: "Đang xử lý",
  listed: "Đang bán",
  reserved: "Đang giữ",
  sold: "Đã bán",
  rejected: "Loại bỏ",
};

const STEP_LABEL: Record<ProcessingStep, string> = {
  intake: "Mới nhập / khách trả",
  inspecting: "Đang kiểm định",
  refurbishing: "Tân trang",
};

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export default async function InventoryPage({ searchParams }: PageProps<"/admin/kho">) {
  const user = await requireUser();
  const sp = await searchParams;
  const tabParam = one(sp.tab);
  const tab: InventoryTab = INVENTORY_TABS.includes(tabParam as InventoryTab) ? (tabParam as InventoryTab) : "listed";
  const stepParam = one(sp.step);
  const step = tab === "processing" && isProcessingStep(stepParam) ? stepParam : undefined;
  const q = one(sp.q) ?? "";
  const page = parsePageParam(one(sp.page));
  const showSummary = can(user.role, "report.viewProfit");

  const shop = await getShopInfo(prisma);
  const [{ items, total }, counts, stock, pipeline] = await Promise.all([
    listDevices(prisma, user, { tab, step, q, page }),
    countDevicesByTab(prisma),
    showSummary ? stockSummary(prisma, user, shop.staleDays) : Promise.resolve(null),
    tab === "processing" ? countPipeline(prisma) : Promise.resolve(null),
  ]);
  const showCost = items.some((d) => d.costPrice !== undefined);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (p: number) =>
    `/admin/kho?${new URLSearchParams({ tab, ...(step && { step }), ...(q && { q }), page: String(p) })}`;
  const unsold = counts.processing + counts.listed + counts.reserved;
  const grid = showCost
    ? "md:grid-cols-[2.2fr_1.3fr_1.2fr_1fr_1fr_0.9fr_0.8fr_24px]"
    : "md:grid-cols-[2.4fr_1.4fr_1.3fr_1.1fr_0.8fr_24px]";

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Vận hành / Kho"
        title="Kho"
        description={`${unsold} máy chưa bán · mỗi máy có IMEI / serial riêng.`}
        actions={
          can(user.role, "device.intake") && (
            <Link href="/admin/nhap-may" className={buttonVariants({ className: "h-11 gap-2 rounded-xl px-4 font-bold md:hidden" })}>
              <SquarePlus aria-hidden /> Nhập máy
            </Link>
          )
        }
      />

      <FilterChips
        label="Trạng thái kho"
        items={INVENTORY_TABS.map((t) => ({ href: `/admin/kho?tab=${t}`, label: TAB_LABEL[t], count: counts[t], active: t === tab }))}
      />

      {pipeline && (
        <FilterChips
          label="Bước xử lý"
          items={[
            { href: "/admin/kho?tab=processing", label: "Tất cả", count: counts.processing, active: !step },
            ...PROCESSING_STEPS.map((s) => ({
              href: `/admin/kho?tab=processing&step=${s}`,
              label: STEP_LABEL[s],
              count: pipeline[s],
              active: s === step,
            })),
          ]}
        />
      )}

      {stock && (
        <section aria-label="Tóm tắt toàn kho" className="grid grid-cols-2 gap-2.5 md:gap-3.5 lg:grid-cols-4">
          <div className="rounded-2xl border bg-card px-4 py-3.5">
            <span className="text-[13px] text-muted-foreground">Máy trong kho</span>
            <span className="block font-mono text-xl font-bold">{stock.devices}</span>
          </div>
          <div className="rounded-2xl border bg-card px-4 py-3.5">
            <span className="text-[13px] text-muted-foreground">Vốn nằm trong kho</span>
            <span className="block font-mono text-xl font-bold">{formatVnd(stock.capital)}</span>
          </div>
          <div className="rounded-2xl border bg-card px-4 py-3.5">
            <span className="text-[13px] text-muted-foreground">Giá trị niêm yết</span>
            <span className="block font-mono text-xl font-bold">{formatVnd(stock.listedValue)}</span>
          </div>
          <Link
            href="/admin/bao-cao"
            className={`rounded-2xl border px-4 py-3.5 ${stock.stale.length ? "border-[#e9c9a3] bg-[#fffaf3] text-warn-ink" : "bg-card"}`}
          >
            <span className="text-[13px] font-semibold">Tồn quá {shop.staleDays} ngày</span>
            <span className="block font-mono text-xl font-bold">{stock.stale.length} máy →</span>
          </Link>
        </section>
      )}

      <section aria-label="Danh sách máy" className="overflow-hidden rounded-2xl border bg-card">
        <form method="get" className="flex gap-2 border-b p-3 md:px-4">
          <input type="hidden" name="tab" value={tab} />
          {step && <input type="hidden" name="step" value={step} />}
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              name="q"
              defaultValue={q}
              aria-label="Tìm máy"
              placeholder="4 số cuối IMEI hoặc tên máy"
              className="h-11 rounded-xl pl-10 text-base"
            />
          </label>
          <button type="submit" className={buttonVariants({ variant: "outline", className: "h-11 rounded-xl px-4" })}>
            Tìm
          </button>
        </form>

        {items.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted-foreground">Không có máy nào.</p>
        ) : (
          <>
            <ListHead grid={grid}>
              <span>Máy</span>
              <span>Tình trạng</span>
              <span>IMEI / Serial</span>
              <span className="text-right">Giá bán</span>
              {showCost && <span className="text-right">Giá vốn</span>}
              {showCost && <span className="text-right">Lãi dự kiến</span>}
              <span className="text-right">Tuổi kho</span>
              <span />
            </ListHead>
            <ul>
              {items.map((d) => {
                const stale = d.ageDays > shop.staleDays;
                const margin = d.costPrice !== undefined && d.listPrice ? d.listPrice - d.costPrice : null;
                return (
                  <li key={d.id} className="relative border-t first:border-t-0 hover:bg-[#f8faf9]">
                    <div className={`grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 md:px-5 ${grid}`}>
                      <span className="min-w-0">
                        <Link href={`/admin/kho/${d.id}`} className="font-bold after:absolute after:inset-0">
                          {d.productName}
                        </Link>
                        <span className="block text-[13px] text-muted-foreground">{d.variantLabel}</span>
                      </span>
                      <span className="col-start-1 md:col-start-auto">
                        <StatusBadge tone={d.condition === "NEW" ? "ok" : "done"}>
                          {CONDITION_LABEL[d.condition]}
                          {d.grade && ` · Hạng ${d.grade}`}
                        </StatusBadge>
                        {tab === "processing" && <span className="ml-2 text-xs text-muted-foreground">{STATUS_LABEL[d.status]}</span>}
                      </span>
                      <span className="col-start-1 font-mono text-[13px] text-muted-foreground md:col-start-auto">
                        {shortId(d.imei, d.serial)}
                      </span>
                      <span className="col-start-2 row-start-1 text-right font-mono text-sm font-semibold md:col-start-auto md:row-start-auto">
                        {formatVnd(d.listPrice)}
                      </span>
                      {showCost && (
                        <span className="col-start-2 row-start-2 text-right font-mono text-xs text-muted-foreground md:col-start-auto md:row-start-auto md:text-sm">
                          <span className="md:hidden">Vốn </span>
                          {d.costPrice !== undefined && formatVnd(d.costPrice)}
                        </span>
                      )}
                      {showCost && (
                        <span className="hidden text-right font-mono text-sm font-semibold text-brand-ink md:block">
                          {margin !== null ? `${margin >= 0n ? "+" : ""}${formatVnd(margin)}` : "—"}
                        </span>
                      )}
                      <span className="col-start-2 text-right md:col-start-auto">
                        <span
                          className={`rounded-lg px-2 py-0.5 font-mono text-xs font-semibold whitespace-nowrap ${
                            stale ? "bg-warn-soft text-warn-ink" : "text-muted-foreground"
                          }`}
                        >
                          {d.ageDays} ngày
                        </span>
                      </span>
                      <ChevronRight className="hidden size-5 text-muted-foreground md:block" aria-hidden />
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
          href={href}
          summary={
            <>
              <span className="font-mono">{total}</span> máy · {TAB_LABEL[tab].toLowerCase()}
            </>
          }
        />
      </section>
    </div>
  );
}
