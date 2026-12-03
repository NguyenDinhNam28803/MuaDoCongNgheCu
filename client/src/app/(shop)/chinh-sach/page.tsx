import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { MessageCircle, Phone, Recycle } from "lucide-react";
import { daysIn } from "@/lib/policy";
import { shopInfo } from "@/lib/shop-data";
import { GRADE_CRITERIA } from "@/server/inspection/templates";

export const metadata: Metadata = {
  title: "Chính sách bảo hành, đổi trả & phân hạng",
  description: "Tiêu chí phân hạng máy A/B/C, chính sách bảo hành, đổi trả và quyền riêng tư.",
};

const TOC = [
  ["hang-may", "Phân hạng máy cũ"],
  ["bao-hanh", "Bảo hành"],
  ["doi-tra", "Đổi trả"],
  ["thu-mua", "Thu mua máy cũ"],
  ["quyen-rieng-tu", "Quyền riêng tư"],
] as const;

const GRADES = [
  { g: "A", name: "Như mới", color: "border-t-brand", tile: "bg-brand" },
  { g: "B", name: "Trầy nhẹ", color: "border-t-[#1e4fa8]", tile: "bg-[#1e4fa8]" },
  { g: "C", name: "Có dấu dùng", color: "border-t-warn", tile: "bg-warn" },
] as const;

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-t`} className="flex scroll-mt-4 flex-col gap-3.5 rounded-2xl border bg-card p-5 sm:p-6">
      <h2 id={`${id}-t`} className="text-xl font-extrabold tracking-tight">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Tile({ value, unit, label, hint }: { value: number; unit: string; label: string; hint: string }) {
  return (
    <div className="min-w-40 flex-1 rounded-2xl bg-brand-soft px-4 py-3.5">
      <p className="flex items-baseline gap-1.5 text-brand-ink">
        <span className="font-mono text-3xl font-bold">{value}</span>
        <span className="font-bold">{unit}</span>
      </p>
      <p className="mt-0.5 font-bold">{label}</p>
      <p className="text-[13px] text-muted-foreground">{hint}</p>
    </div>
  );
}

export default async function PolicyPage() {
  const shop = await shopInfo();
  const returnDays = daysIn(shop.returnText);
  const text = "text-[15px] leading-relaxed";

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="mb-1 font-mono text-xs font-semibold tracking-widest text-brand uppercase">Chính sách</p>
        <h1 className="text-3xl font-extrabold tracking-tight">Bảo hành, đổi trả &amp; phân hạng máy</h1>
        <p className="mt-1 text-muted-foreground">Những gì bạn được đảm bảo khi mua máy tại {shop.name}.</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start">
        <nav aria-label="Mục lục" className="lg:sticky lg:top-4 lg:rounded-2xl lg:border lg:bg-card lg:p-2.5">
          <p className="mx-3 mt-1.5 mb-2 hidden text-xs font-bold tracking-wide text-muted-foreground uppercase lg:block">Trên trang này</p>
          <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:gap-0.5 lg:px-0">
            {TOC.map(([id, label]) => (
              <li key={id} className="shrink-0">
                <a
                  href={`#${id}`}
                  className="flex min-h-11 items-center rounded-full border-[1.5px] bg-card px-4 text-sm font-semibold whitespace-nowrap hover:border-ink lg:min-h-10 lg:rounded-xl lg:border-0 lg:px-3 lg:hover:bg-muted"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex min-w-0 flex-col gap-4">
          <Section id="hang-may" title="Phân hạng máy cũ">
            <p className={`${text} text-muted-foreground`}>
              Mỗi máy cũ được kiểm định và xếp một hạng. Hạng, phần trăm pin và các lỗi (nếu có) ghi trong hộ chiếu của từng máy.
            </p>
            <ul className="grid gap-3 md:grid-cols-3">
              {GRADES.map(({ g, name, color, tile }) => (
                <li key={g} className={`flex flex-col gap-2.5 rounded-2xl border border-t-4 p-4 ${color}`}>
                  <div className="flex items-center gap-3">
                    <span className={`inline-flex size-11 items-center justify-center rounded-xl font-mono text-[22px] font-bold text-white ${tile}`} aria-hidden>
                      {g}
                    </span>
                    <div>
                      <h3 className="text-[17px] font-bold">Hạng {g}</h3>
                      <p className="text-[13px] text-muted-foreground">{name}</p>
                    </div>
                  </div>
                  <p className="text-sm leading-relaxed">{GRADE_CRITERIA[g]}</p>
                </li>
              ))}
            </ul>
            <p className={`${text} text-muted-foreground`}>
              &ldquo;Nguyên trạng&rdquo; là máy chưa thay linh kiện; &ldquo;Đã tân trang&rdquo; là máy đã được thay linh kiện hoặc làm mới
              vỏ — linh kiện đã thay luôn được ghi trong hộ chiếu thiết bị.
            </p>
          </Section>

          <Section id="bao-hanh" title="Bảo hành">
            {(shop.warrantyUsedDays > 0 || shop.warrantyNewMonths > 0) && (
              <div className="flex flex-wrap gap-3">
                {shop.warrantyUsedDays > 0 && <Tile value={shop.warrantyUsedDays} unit="ngày" label="Máy đã qua sử dụng" hint="Lỗi phần cứng do nhà sản xuất" />}
                {shop.warrantyNewMonths > 0 && <Tile value={shop.warrantyNewMonths} unit="tháng" label="Máy mới" hint="Theo chính sách hãng" />}
              </div>
            )}
            <p className={text}>{shop.warrantyText}</p>
          </Section>

          <Section id="doi-tra" title="Đổi trả">
            {returnDays !== null && (
              <div className="flex flex-wrap gap-3">
                <Tile value={returnDays} unit="ngày" label="Đổi máy hoặc hoàn tiền" hint="Theo điều kiện bên dưới" />
              </div>
            )}
            <p className={text}>{shop.returnText}</p>
          </Section>

          <Section id="thu-mua" title="Thu mua máy cũ">
            <p className={text}>
              Cửa hàng chỉ nhận máy có nguồn gốc rõ ràng: người bán xuất trình giấy tờ tùy thân và cam kết quyền sở hữu. Máy còn
              khóa iCloud/Google/MDM không được thu mua.
            </p>
            <Link
              href="/#thu-cu"
              className="inline-flex min-h-11 items-center gap-2 self-start rounded-xl bg-brand-soft px-4 text-sm font-bold text-brand-ink hover:bg-brand hover:text-white"
            >
              <Recycle className="size-[18px]" aria-hidden />
              Ước giá máy của bạn
            </Link>
          </Section>

          <Section id="quyen-rieng-tu" title="Quyền riêng tư">
            <p className={text}>
              Thông tin người bán máy (họ tên, số điện thoại, ảnh giấy tờ) chỉ dùng để đối chiếu nguồn gốc, lưu riêng và chỉ chủ cửa
              hàng xem được. Dữ liệu trên máy thu mua được xóa trước khi bán lại. Bạn có thể yêu cầu xem hoặc xóa thông tin của mình
              bằng cách liên hệ {shop.phone}.
            </p>
          </Section>

          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-brand-soft p-5 sm:p-6">
            <div className="min-w-48 flex-1">
              <p className="text-[17px] font-bold">Còn thắc mắc?</p>
              <p className="text-sm text-brand-ink">Gọi hoặc nhắn Zalo, cửa hàng trả lời trong giờ mở cửa ({shop.hours}).</p>
            </div>
            <a href={`tel:${shop.phone}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-bold text-white hover:bg-ink/90">
              <Phone className="size-[18px]" aria-hidden />
              Gọi cửa hàng
            </a>
            <a
              href={`https://zalo.me/${shop.zalo}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border-[1.5px] bg-card px-4 text-sm font-bold hover:border-ink"
            >
              <MessageCircle className="size-[18px]" aria-hidden />
              Nhắn Zalo
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
