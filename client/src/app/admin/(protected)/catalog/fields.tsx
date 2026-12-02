"use client";

import { useId } from "react";
import { MoneyInput } from "@/components/money-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { valueOf, type FormValues } from "@/lib/form-values";
import { CATEGORY_LABEL, PRODUCT_CATEGORIES } from "@/server/catalog/schemas";

function TextField({ label, name, defaultValue, required }: { label: string; name: string; defaultValue?: string | null; required?: boolean }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={name} defaultValue={defaultValue ?? ""} required={required} className="h-11 text-base" />
    </div>
  );
}

/** `values`: giá trị vừa gửi khi action báo lỗi — ưu tiên hơn `defaults` để form không mất chữ đã gõ. */
export function ProductFields({
  defaults,
  values,
}: {
  defaults?: { name: string; brand: string; category: string };
  values?: FormValues;
}) {
  const id = useId();
  return (
    <>
      <TextField label="Tên model" name="name" defaultValue={valueOf(values, "name") ?? defaults?.name} required />
      <TextField label="Hãng" name="brand" defaultValue={valueOf(values, "brand") ?? defaults?.brand} required />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={id}>Loại</Label>
        <select
          id={id}
          name="category"
          defaultValue={valueOf(values, "category") ?? defaults?.category ?? "PHONE"}
          className="h-11 rounded-lg border border-input bg-background px-3 text-base"
        >
          {PRODUCT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

export type VariantDefaults = {
  storage?: string | null;
  ram?: string | null;
  color?: string | null;
  referencePrice?: bigint | null;
  newPrice?: bigint | null;
};

export function VariantFields({
  defaults,
  values,
  isSerialized = true,
}: {
  defaults?: VariantDefaults;
  values?: FormValues;
  isSerialized?: boolean;
}) {
  return (
    <>
      {isSerialized && (
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Dung lượng" name="storage" defaultValue={valueOf(values, "storage") ?? defaults?.storage} />
          <TextField label="RAM" name="ram" defaultValue={valueOf(values, "ram") ?? defaults?.ram} />
        </div>
      )}
      <TextField label="Màu" name="color" defaultValue={valueOf(values, "color") ?? defaults?.color} />
      {isSerialized && (
        <MoneyInput name="referencePrice" label="Giá tham chiếu thu" defaultValue={defaults?.referencePrice} />
      )}
      <MoneyInput name="newPrice" label="Giá máy mới / giá bán" defaultValue={defaults?.newPrice} />
    </>
  );
}

export function FormError({ error }: { error?: string }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  );
}
