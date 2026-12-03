import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Headphones, MessageCircle, Package, PlugZap, ShieldCheck, type LucideIcon } from "lucide-react";
import { ACCESSORY_GROUPS, ACCESSORY_GROUP_LABEL, accessoryGroup, parseGroup, type AccessoryGroup } from "@/lib/accessory-group";
import { formatVnd } from "@/lib/money";
import { accessoryList, shopInfo } from "@/lib/shop-data";

export const metadata: Metadata = { title: "Phụ kiện", description: "Ốp lưng, cường lực, sạc, cáp và phụ kiện công nghệ." };

const GROUP_ICON: Record<AccessoryGroup, LucideIcon> = { charge: PlugZap, protect: ShieldCheck, audio: Headphones, other: Package };
const LOW_STOCK = 3;

const chip = (active: boolean) =>
  `inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border-[1.5px] px-4 text-sm font-semibold whitespace-nowrap ${
    active ? "border-ink bg-ink text-white" : "bg-card hover:border-ink"
  }`;
const count = (active: boolean) => `rounded-full px-1.5 font-mono text-xs ${active ? "bg-white/20" : "bg-muted"}`;

async function AccessoryList({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [sp, items, shop] = await Promise.all([searchParams, accessoryList(), shopInfo()]);
  const zalo = `https://zalo.me/${shop.zalo}`;

  if (items.length === 0) return <p className="text-sm text-muted-foreground">Phụ kiện đang được cập nhật.</p>;

  const grouped = items.map((a) => ({ ...a, group: accessoryGroup(a.name) }));
  const groups = ACCESSORY_GROUPS.map((g) => ({ g, n: grouped.filter((a) => a.group === g).length })).filter((x) => x.n > 0);
  const selected = parseGroup(sp.nhom);
  const shown = selected ? grouped.filter((a) => a.group === selected) : grouped;

  return (
    <>
      <nav aria-label="Nhóm phụ kiện" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 sm:mx-0 sm:flex-wrap sm:px-0">
        <Link href="/phu-kien" aria-current={!selected ? "page" : undefined} className={chip(!selected)}>
          Tất cả <span className={count(!selected)}>{grouped.length}</span>
        </Link>
        {groups.map(({ g, n }) => (
          <Link key={g} href={`/phu-kien?nhom=${g}`} aria-current={selected === g ? "page" : undefined} className={chip(selected === g)}>
            {ACCESSORY_GROUP_LABEL[g]} <span className={count(selected === g)}>{n}</span>
          </Link>
        ))}
      </nav>

      {shown.length === 0 ? (
        <p className="rounded-2xl border bg-card p-6 text-center text-sm text-muted-foreground">Nhóm này đang hết hàng.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {shown.map((a) => {
            const Icon = GROUP_ICON[a.group];
            const low = a.inStock <= LOW_STOCK;
            return (
              <li key={a.id} className="flex flex-col overflow-hidden rounded-2xl border bg-card">
                <div className="flex h-24 items-center justify-center bg-muted text-brand sm:h-32" aria-hidden>
                  <Icon className="size-9 sm:size-11" strokeWidth={1.6} />
                </div>
                <div className="flex flex-1 flex-col gap-1.5 p-3 sm:p-3.5">
                  <p className="leading-snug font-bold">{a.name}</p>
                  {a.label !== "Mặc định" && <p className="text-[13px] text-muted-foreground">{a.label}</p>}
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-1.5 pt-1">
                    <span className="font-mono text-base font-extrabold sm:text-[17px]">{formatVnd(a.price)}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${low ? "bg-warn-soft text-warn-ink" : "bg-brand-soft text-brand-ink"}`}
                    >
                      {low ? `Chỉ còn ${a.inStock}` : `Còn ${a.inStock}`}
                    </span>
                  </div>
                  <a
                    href={zalo}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Hỏi qua Zalo về ${a.name}`}
                    className="mt-1 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-soft px-3 text-[13px] font-bold text-brand-ink hover:bg-brand hover:text-white"
                  >
                    <MessageCircle className="size-4" aria-hidden />
                    Hỏi qua Zalo
                  </a>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-ink p-5 text-white">
        <span className="inline-flex size-11 items-center justify-center rounded-xl bg-white/10 text-brand-bright" aria-hidden>
          <MessageCircle className="size-[22px]" />
        </span>
        <div className="min-w-48 flex-1">
          <p className="font-bold">Không thấy món bạn cần?</p>
          <p className="text-sm text-white/75">Nhắn Zalo cho cửa hàng, tụi mình kiểm tra hàng và báo giá trong ngày.</p>
        </div>
        <a href={zalo} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-xl bg-brand px-4 text-sm font-bold text-white hover:bg-brand-ink">
          Nhắn Zalo {shop.zalo}
        </a>
      </div>
    </>
  );
}

export default function AccessoriesPage({ searchParams }: PageProps<"/phu-kien">) {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="mb-1 font-mono text-xs font-semibold tracking-widest text-brand uppercase">Phụ kiện</p>
        <h1 className="text-3xl font-extrabold tracking-tight">Phụ kiện cho máy của bạn</h1>
        <p className="mt-1 text-muted-foreground">Sạc, cáp, ốp lưng, tai nghe. Có sẵn tại quầy, hỏi qua Zalo để giữ hàng.</p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Đang tải phụ kiện…</p>}>
        <AccessoryList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
