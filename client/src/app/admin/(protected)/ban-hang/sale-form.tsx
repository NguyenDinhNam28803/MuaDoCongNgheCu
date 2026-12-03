"use client";

import { Minus, Plus, X } from "lucide-react";
import { useActionState, useEffect, useId, useState, useTransition } from "react";
import { Choice, StepTitle } from "@/components/choice";
import { ImeiScanner } from "@/components/imei-scanner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CONDITION_LABEL } from "@/lib/device-labels";
import { valueOf } from "@/lib/form-values";
import { formatVnd } from "@/lib/money";
import type { VariantSearchResult } from "@/server/catalog/products";
import type { SellableDevice } from "@/server/orders/queries";
import { counterSaleAction, lookupDeviceAction, searchAccessoriesAction, type SaleFormState } from "./actions";

type AccessoryLine = { variant: VariantSearchResult; quantity: number };

function DevicePicker({ onAdd }: { onAdd: (d: SellableDevice) => string | null }) {
  const id = useId();
  const [value, setValue] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const lookup = (raw: string) => {
    if (!raw.trim()) return;
    start(async () => {
      const r = await lookupDeviceAction(raw);
      if ("error" in r) return setMessage(r.error);
      const err = onAdd(r.device);
      setMessage(err);
      if (!err) setValue("");
    });
  };

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>Quét hoặc gõ IMEI / serial</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              lookup(value);
            }
          }}
          autoComplete="off"
          className="h-11 flex-1 font-mono text-base"
        />
        <Button type="button" variant="outline" className="h-11" disabled={pending} onClick={() => lookup(value)}>
          Thêm máy
        </Button>
      </div>
      <ImeiScanner onDetected={(imei) => lookup(imei)} />
      {pending && <p className="text-[13px] text-muted-foreground">Đang tìm máy…</p>}
      {!pending && message && (
        <p role="alert" className="text-[13px] font-semibold text-destructive">
          {message}
        </p>
      )}
    </div>
  );
}

function AccessoryPicker({ onAdd }: { onAdd: (v: VariantSearchResult) => void }) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<VariantSearchResult[]>([]);
  const searching = query.trim().length >= 2;

  useEffect(() => {
    if (!searching) return;
    let stale = false;
    const t = setTimeout(async () => {
      try {
        const found = await searchAccessoriesAction(query);
        if (!stale) setResults(found);
      } catch {
        if (!stale) setResults([]);
      }
    }, 250);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [query, searching]);
  const shown = searching ? results : [];

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>Thêm phụ kiện</Label>
      <Input
        id={id}
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="vd: sạc, ốp lưng"
        autoComplete="off"
        className="h-11 text-base"
      />
      {shown.length > 0 && (
        <div className="flex flex-col divide-y overflow-hidden rounded-xl border">
          {shown.map((r) => (
            <button
              key={r.variantId}
              type="button"
              className="flex min-h-11 justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-brand-soft"
              onClick={() => {
                onAdd(r);
                setQuery("");
                setResults([]);
              }}
            >
              <span>
                {r.productName} · {r.label}
              </span>
              <span className="font-mono">{formatVnd(r.newPrice)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function SaleForm({ maxDevices }: { maxDevices: number }) {
  const [state, action, pending] = useActionState<SaleFormState, FormData>(counterSaleAction, {});
  const [devices, setDevices] = useState<SellableDevice[]>([]);
  const [accessories, setAccessories] = useState<AccessoryLine[]>([]);
  const nameId = useId();
  const phoneId = useId();
  const noteId = useId();
  const method = valueOf(state.values, "paymentMethod") ?? "CASH";

  const total =
    devices.reduce((s, d) => s + d.listPrice, 0n) +
    accessories.reduce((s, a) => s + (a.variant.newPrice ?? 0n) * BigInt(a.quantity), 0n);

  const addDevice = (d: SellableDevice): string | null => {
    if (devices.some((x) => x.id === d.id)) return "Máy này đã có trong đơn";
    if (devices.length >= maxDevices) return `Mỗi đơn tối đa ${maxDevices} máy`;
    setDevices((list) => [...list, d]);
    return null;
  };
  const addAccessory = (v: VariantSearchResult) =>
    setAccessories((list) =>
      list.some((a) => a.variant.variantId === v.variantId)
        ? list.map((a) => (a.variant.variantId === v.variantId ? { ...a, quantity: a.quantity + 1 } : a))
        : [...list, { variant: v, quantity: 1 }],
    );
  const setQty = (variantId: string, delta: number) =>
    setAccessories((list) =>
      list.flatMap((a) => (a.variant.variantId !== variantId ? [a] : a.quantity + delta <= 0 ? [] : [{ ...a, quantity: a.quantity + delta }])),
    );

  const empty = devices.length === 0 && accessories.length === 0;

  return (
    <form action={action} className="flex flex-col gap-5 lg:flex-row lg:items-start">
      <div className="flex min-w-0 flex-col gap-5 lg:flex-[3_1_0%]">
      <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4 md:p-5">
        <StepTitle n={1}>Hàng bán</StepTitle>
        <DevicePicker onAdd={addDevice} />
        {devices.length > 0 && (
          <ul className="flex flex-col gap-2" aria-label="Máy trong đơn">
            {devices.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2 rounded-xl border-[1.5px] border-brand bg-brand-soft py-2 pr-1.5 pl-3">
                <input type="hidden" name="deviceId" value={d.id} />
                <span className="flex flex-col text-sm">
                  <span className="font-bold">
                    {d.name} · {d.variantLabel}
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {d.imei ?? d.serial} · {CONDITION_LABEL[d.condition]}
                    {d.grade && ` · Hạng ${d.grade}`}
                  </span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="font-mono text-sm font-semibold">{formatVnd(d.listPrice)}</span>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={`Bỏ ${d.name}`}
                    className="size-11"
                    onClick={() => setDevices((list) => list.filter((x) => x.id !== d.id))}
                  >
                    <X className="size-4" aria-hidden />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}

        <AccessoryPicker onAdd={addAccessory} />
        {accessories.length > 0 && (
          <ul className="flex flex-col gap-2" aria-label="Phụ kiện trong đơn">
            {accessories.map((a) => (
              <li key={a.variant.variantId} className="flex items-center justify-between gap-2 rounded-xl border bg-card py-1.5 pr-1.5 pl-3">
                <input type="hidden" name="accVariant" value={a.variant.variantId} />
                <input type="hidden" name="accQty" value={a.quantity} />
                <span className="text-sm">
                  <span className="font-bold">{a.variant.productName}</span> · {a.variant.label}
                  <span className="block font-mono text-xs text-muted-foreground">{formatVnd(a.variant.newPrice)} / cái</span>
                </span>
                <span className="flex items-center">
                  <Button type="button" size="icon" variant="ghost" className="size-11" aria-label="Bớt một" onClick={() => setQty(a.variant.variantId, -1)}>
                    <Minus className="size-4" aria-hidden />
                  </Button>
                  <span className="w-6 text-center font-mono" aria-label="Số lượng">
                    {a.quantity}
                  </span>
                  <Button type="button" size="icon" variant="ghost" className="size-11" aria-label="Thêm một" onClick={() => setQty(a.variant.variantId, 1)}>
                    <Plus className="size-4" aria-hidden />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4 md:grid md:grid-cols-2 md:gap-4 md:p-5">
        <div className="md:col-span-2">
          <StepTitle n={2}>Khách hàng</StepTitle>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={nameId}>Tên khách</Label>
          <Input id={nameId} name="customerName" defaultValue={valueOf(state.values, "customerName")} maxLength={100} required autoComplete="off" className="h-11 text-base" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={phoneId}>Số điện thoại (tra bảo hành)</Label>
          <Input id={phoneId} name="customerPhone" defaultValue={valueOf(state.values, "customerPhone")} type="tel" inputMode="tel" required autoComplete="off" className="h-11 text-base" />
        </div>
        <div className="flex flex-col gap-1.5 md:col-span-2">
          <Label htmlFor={noteId}>Ghi chú</Label>
          <Input id={noteId} name="note" defaultValue={valueOf(state.values, "note")} maxLength={500} autoComplete="off" className="h-11 text-base" />
        </div>
      </section>

      </div>

      <aside aria-label="Thanh toán" className="flex flex-col gap-4 lg:sticky lg:top-6 lg:flex-[1_1_320px]">
      <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4 md:p-5">
        <StepTitle n={3}>Thanh toán</StepTitle>
        <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Hình thức thanh toán">
          <Choice name="paymentMethod" value="CASH" defaultChecked={method === "CASH"}>
            Tiền mặt
          </Choice>
          <Choice name="paymentMethod" value="BANK_TRANSFER" defaultChecked={method === "BANK_TRANSFER"}>
            Chuyển khoản
          </Choice>
        </div>
      </section>

      <div className="sticky bottom-20 flex flex-col gap-2 rounded-2xl border bg-card p-4 shadow-sm md:bottom-4 md:p-5 lg:static lg:shadow-none">
        <p className="flex items-baseline justify-between">
          <span className="text-sm text-muted-foreground">Tổng cộng</span>
          <span className="font-mono text-xl font-extrabold" data-testid="sale-total">
            {formatVnd(total)}
          </span>
        </p>
        {state.error && (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        )}
        <Button type="submit" disabled={pending || empty} className="h-12 text-base">
          {pending ? "Đang lưu…" : "Bán & in phiếu"}
        </Button>
        <p className="text-xs text-muted-foreground">Bảo hành tạo tự động theo Cài đặt.</p>
      </div>
      </aside>
    </form>
  );
}
