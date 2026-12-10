"use client";

import { useActionState, useId } from "react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ShopInfo } from "@/server/shop/settings";
import { saveShopInfoAction, type FormState } from "./actions";
import { valueOf } from "@/lib/form-values";
import { SECTION_ID } from "./sections";

function Field({
  label,
  name,
  defaultValue,
  type = "text",
  multiline,
  hint,
  className = "",
}: {
  label: string;
  name: keyof ShopInfo;
  defaultValue: string | number;
  type?: string;
  multiline?: boolean;
  hint?: string;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <Label htmlFor={id}>{label}</Label>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {multiline ? (
        <textarea id={id} name={name} defaultValue={defaultValue} rows={3} className="rounded-xl border border-input bg-background px-3 py-2 text-base" />
      ) : (
        <Input id={id} name={name} type={type} defaultValue={defaultValue} className="h-11 rounded-xl text-base" />
      )}
    </div>
  );
}

function Section({ id, title, description, children }: { id: string; title: string; description: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="flex scroll-mt-6 flex-col gap-4 rounded-2xl border bg-card p-4 md:p-5">
      <div>
        <h2 id={`${id}-h`} className="text-[17px] font-bold">
          {title}
        </h2>
        <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

export function SettingsForm({ info }: { info: ShopInfo }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveShopInfoAction, {});
  const v = (k: keyof ShopInfo) => valueOf(state.values, k) ?? info[k];
  return (
    <form action={action} className="flex min-w-0 flex-col gap-4">
      <Section id={SECTION_ID.shop} title="Thông tin cửa hàng" description="Hiện ở chân trang, trang liên hệ và phiếu bảo hành.">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Tên cửa hàng" name="name" defaultValue={v("name")} />
          <Field label="Giờ mở cửa" name="hours" defaultValue={v("hours")} />
          <Field label="Số điện thoại" name="phone" type="tel" defaultValue={v("phone")} />
          <Field label="Số Zalo" name="zalo" type="tel" defaultValue={v("zalo")} />
          <Field label="Địa chỉ" name="address" defaultValue={v("address")} className="md:col-span-2" />
        </div>
      </Section>

      <Section id={SECTION_ID.warranty} title="Bảo hành & đổi trả" description="Dùng khi tạo phiếu bảo hành tự động lúc bán.">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Số ngày bảo hành máy cũ" name="warrantyUsedDays" type="number" defaultValue={v("warrantyUsedDays")} />
          <Field
            label="Số tháng bảo hành máy mới"
            name="warrantyNewMonths"
            type="number"
            defaultValue={v("warrantyNewMonths")}
            hint="Theo chính sách hãng; 0 = không bảo hành"
          />
        </div>
        <Field label="Chính sách bảo hành" name="warrantyText" defaultValue={v("warrantyText")} multiline />
        <Field label="Chính sách đổi trả" name="returnText" defaultValue={v("returnText")} multiline />
      </Section>

      <Section id={SECTION_ID.online} title="Bán hàng online" description="Quy tắc tự động cho đơn website và kho.">
        <div className="grid gap-4 md:grid-cols-3">
          <Field
            label="Giữ máy cho đơn online (phút)"
            name="holdMinutes"
            type="number"
            defaultValue={v("holdMinutes")}
            hint="15–1440. Quá thời gian này đơn chưa xác nhận tự hủy, máy về Đang bán."
          />
          <Field
            label="Cảnh báo máy tồn quá (ngày)"
            name="staleDays"
            type="number"
            defaultValue={v("staleDays")}
            hint="Máy quá hạn được tô cam ở Kho, Tổng quan và Báo cáo."
          />
          <Field
            label="Lưu thông tin người bán (tháng)"
            name="sellerDataMonths"
            type="number"
            defaultValue={v("sellerDataMonths")}
            hint="6–120. Quá hạn, tên, SĐT và ảnh giấy tờ người bán tự xóa (Nghị định 13/2023: chỉ lưu dữ liệu cá nhân khi còn cần)."
          />
        </div>
      </Section>

      <Section
        id={SECTION_ID.bank}
        title="Tài khoản nhận chuyển khoản (VietQR)"
        description="Để trống số tài khoản nếu chưa muốn nhận chuyển khoản — khách chỉ chọn được trả khi nhận máy."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Mã BIN ngân hàng (6 số)" name="bankBin" defaultValue={v("bankBin")} hint="vd: Vietcombank 970436, VietinBank 970415, MB 970422 — tra tại vietqr.io" />
          <Field label="Số tài khoản" name="bankAccountNo" defaultValue={v("bankAccountNo")} />
          <Field label="Tên chủ tài khoản" name="bankAccountName" defaultValue={v("bankAccountName")} className="md:col-span-2" />
        </div>
      </Section>

      <div className="sticky bottom-20 z-10 flex flex-col gap-2 rounded-2xl border border-ink bg-ink p-4 text-white shadow-sm md:bottom-4 md:flex-row md:items-center md:justify-between md:px-5">
        <div className="text-sm">
          {state.error ? (
            <p role="alert" className="font-semibold text-on-ink-danger">
              {state.error}
            </p>
          ) : state.ok ? (
            <p className="font-semibold text-brand-bright">Đã lưu — website cập nhật ngay.</p>
          ) : (
            <p className="text-on-ink-muted">Lưu xong, website cập nhật ngay.</p>
          )}
        </div>
        <Button type="submit" disabled={pending} className="h-11 rounded-xl bg-brand px-5 font-bold text-white hover:bg-brand-ink">
          {pending ? "Đang lưu…" : "Lưu cài đặt"}
        </Button>
      </div>
    </form>
  );
}
