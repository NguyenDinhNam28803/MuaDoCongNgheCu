"use client";

import { useActionState, useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { Choice } from "@/components/choice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { valueOf } from "@/lib/form-values";
import { holdText as readHold } from "@/lib/hold-text";
import { placeOrderAction, type PlaceOrderState } from "./actions";

export function OrderForm({ deviceId, holdMinutes, bankEnabled }: { deviceId: string; holdMinutes: number; bankEnabled: boolean }) {
  const [state, action, pending] = useActionState<PlaceOrderState, FormData>(placeOrderAction.bind(null, deviceId), {});
  const [delivery, setDelivery] = useState(valueOf(state.values, "delivery") ?? "PICKUP");
  const nameId = useId();
  const phoneId = useId();
  const addressId = useId();
  const noteId = useId();
  const payment = valueOf(state.values, "paymentMethod") ?? "COD";
  const holdText = readHold(holdMinutes);

  return (
    <form action={action} className="flex flex-col gap-4">
      {/* Honeypot: người dùng không thấy, bot hay điền. */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={nameId}>Họ tên</Label>
        <Input id={nameId} name="customerName" defaultValue={valueOf(state.values, "customerName")} required maxLength={100} autoComplete="name" className="h-12 text-base" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={phoneId}>Số điện thoại</Label>
        <Input id={phoneId} name="customerPhone" defaultValue={valueOf(state.values, "customerPhone")} type="tel" inputMode="tel" required autoComplete="tel" className="h-12 text-base" />
      </div>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Nhận máy</legend>
        <div className="grid grid-cols-2 gap-1.5">
          <Choice name="delivery" value="PICKUP" checked={delivery === "PICKUP"} onChange={() => setDelivery("PICKUP")}>
            Tới cửa hàng xem & lấy
          </Choice>
          <Choice name="delivery" value="DELIVERY" checked={delivery === "DELIVERY"} onChange={() => setDelivery("DELIVERY")}>
            Giao tận nơi
          </Choice>
        </div>
      </fieldset>
      {delivery === "DELIVERY" && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={addressId}>Địa chỉ nhận hàng</Label>
          <Input id={addressId} name="address" defaultValue={valueOf(state.values, "address")} required maxLength={300} autoComplete="street-address" className="h-12 text-base" />
        </div>
      )}

      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Thanh toán</legend>
        <div className={`grid gap-1.5 ${bankEnabled ? "grid-cols-2" : "grid-cols-1"}`}>
          <Choice name="paymentMethod" value="COD" defaultChecked={payment === "COD" || !bankEnabled}>
            Trả khi nhận máy
          </Choice>
          {bankEnabled && (
            <Choice name="paymentMethod" value="BANK_TRANSFER" defaultChecked={payment === "BANK_TRANSFER"}>
              Chuyển khoản (mã QR)
            </Choice>
          )}
        </div>
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={noteId}>Ghi chú (không bắt buộc)</Label>
        <Input id={noteId} name="note" defaultValue={valueOf(state.values, "note")} maxLength={500} placeholder="vd: chiều nay 5h tôi qua" className="h-12 text-base" />
      </div>

      {state.error && (
        <p role="alert" className="rounded-xl bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="h-13 gap-2 rounded-xl text-base">
        {pending ? (
          <>
            <Loader2 className="size-5 animate-spin" aria-hidden /> Đang gửi…
          </>
        ) : (
          "Giữ máy cho tôi"
        )}
      </Button>
      <p className="text-[13px] text-muted-foreground">
        Máy được giữ riêng cho bạn trong {holdText}. Cửa hàng sẽ gọi xác nhận; chưa cần trả tiền trước.
      </p>
    </form>
  );
}
