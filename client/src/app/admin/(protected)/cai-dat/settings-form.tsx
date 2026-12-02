"use client";

import { useActionState, useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ShopInfo } from "@/server/shop/settings";
import { saveShopInfoAction, type FormState } from "./actions";
import { valueOf } from "@/lib/form-values";

function Field({
  label,
  name,
  defaultValue,
  type = "text",
  multiline,
  hint,
}: {
  label: string;
  name: keyof ShopInfo;
  defaultValue: string | number;
  type?: string;
  multiline?: boolean;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {multiline ? (
        <textarea id={id} name={name} defaultValue={defaultValue} rows={3} className="rounded-lg border border-input bg-background px-3 py-2 text-base" />
      ) : (
        <Input id={id} name={name} type={type} defaultValue={defaultValue} className="h-11 text-base" />
      )}
    </div>
  );
}

export function SettingsForm({ info }: { info: ShopInfo }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveShopInfoAction, {});
  const v = (k: keyof ShopInfo) => valueOf(state.values, k) ?? info[k];
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="Tên cửa hàng" name="name" defaultValue={valueOf(state.values, "name") ?? info.name} />
      <Field label="Số điện thoại" name="phone" type="tel" defaultValue={valueOf(state.values, "phone") ?? info.phone} />
      <Field label="Số Zalo" name="zalo" type="tel" defaultValue={valueOf(state.values, "zalo") ?? info.zalo} />
      <Field label="Địa chỉ" name="address" defaultValue={valueOf(state.values, "address") ?? info.address} />
      <Field label="Giờ mở cửa" name="hours" defaultValue={valueOf(state.values, "hours") ?? info.hours} />
      <Field label="Số ngày bảo hành máy cũ" name="warrantyUsedDays" type="number" defaultValue={valueOf(state.values, "warrantyUsedDays") ?? info.warrantyUsedDays} />
      <Field label="Chính sách bảo hành" name="warrantyText" defaultValue={valueOf(state.values, "warrantyText") ?? info.warrantyText} multiline />
      <Field label="Chính sách đổi trả" name="returnText" defaultValue={valueOf(state.values, "returnText") ?? info.returnText} multiline />
      <Field label="Số tháng bảo hành máy mới" name="warrantyNewMonths" type="number" defaultValue={v("warrantyNewMonths")} hint="Theo chính sách hãng; 0 = không bảo hành" />

      <h2 className="pt-2 text-base font-extrabold">Bán hàng online</h2>
      <Field label="Giữ máy cho đơn online (phút)" name="holdMinutes" type="number" defaultValue={v("holdMinutes")} hint="15–1440. Quá thời gian này đơn chưa xác nhận tự hủy, máy về Đang bán." />
      <Field label="Cảnh báo máy tồn quá (ngày)" name="staleDays" type="number" defaultValue={v("staleDays")} />
      <Field
        label="Lưu thông tin người bán (tháng)"
        name="sellerDataMonths"
        type="number"
        defaultValue={v("sellerDataMonths")}
        hint="6–120. Quá hạn, tên, SĐT và ảnh giấy tờ người bán tự xóa (Nghị định 13/2023: chỉ lưu dữ liệu cá nhân khi còn cần)."
      />

      <h2 className="pt-2 text-base font-extrabold">Tài khoản nhận chuyển khoản (VietQR)</h2>
      <p className="-mt-2 text-xs text-muted-foreground">Để trống số tài khoản nếu chưa muốn nhận chuyển khoản — khách chỉ chọn được trả khi nhận máy.</p>
      <Field label="Mã BIN ngân hàng (6 số)" name="bankBin" defaultValue={v("bankBin")} hint="vd: Vietcombank 970436, VietinBank 970415, MB 970422 — tra tại vietqr.io" />
      <Field label="Số tài khoản" name="bankAccountNo" defaultValue={v("bankAccountNo")} />
      <Field label="Tên chủ tài khoản" name="bankAccountName" defaultValue={v("bankAccountName")} />
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state.ok && <p className="text-sm text-emerald-700">Đã lưu — website cập nhật ngay.</p>}
      <Button type="submit" disabled={pending} className="h-11">
        Lưu cài đặt
      </Button>
    </form>
  );
}
