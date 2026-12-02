"use client";

import { useActionState, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { OrderStatus, PaymentStatus } from "@/generated/prisma/enums";
import { valueOf } from "@/lib/form-values";
import {
  cancelOrderAction,
  completeOrderAction,
  confirmOrderAction,
  markPaidAction,
  returnDeviceAction,
  type OrderActionState,
} from "../actions";

function ErrorText({ error }: { error?: string }) {
  return error ? (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  ) : null;
}

function SimpleAction({
  label,
  run,
  variant = "default",
}: {
  label: string;
  run: () => Promise<OrderActionState>;
  variant?: "default" | "outline";
}) {
  const [state, action, pending] = useActionState<OrderActionState, FormData>(() => run(), {});
  return (
    <form action={action} className="flex flex-col gap-1.5">
      <Button type="submit" variant={variant} disabled={pending} className="h-11">
        {pending ? "Đang lưu…" : label}
      </Button>
      <ErrorText error={state.error} />
    </form>
  );
}

/** Thao tác cần lý do (hủy đơn, trả máy): mở ô lý do trước, tránh bấm nhầm. */
function ReasonAction({
  label,
  confirmLabel,
  placeholder,
  run,
}: {
  label: string;
  confirmLabel: string;
  placeholder: string;
  run: (prev: OrderActionState, fd: FormData) => Promise<OrderActionState>;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<OrderActionState, FormData>(run, {});
  const id = useId();
  if (!open) {
    return (
      <Button type="button" variant="outline" className="h-11" onClick={() => setOpen(true)}>
        {label}
      </Button>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-2 rounded-xl border p-3">
      <Label htmlFor={id}>Lý do</Label>
      <Input id={id} name="reason" defaultValue={valueOf(state.values, "reason")} required maxLength={300} placeholder={placeholder} autoFocus className="h-11 text-base" />
      <ErrorText error={state.error} />
      <div className="flex gap-2">
        <Button type="submit" variant="destructive" disabled={pending} className="h-11 flex-1">
          {pending ? "Đang lưu…" : confirmLabel}
        </Button>
        <Button type="button" variant="ghost" className="h-11" onClick={() => setOpen(false)}>
          Thôi
        </Button>
      </div>
    </form>
  );
}

export function OrderActions({ orderId, status, paymentStatus }: { orderId: string; status: OrderStatus; paymentStatus: PaymentStatus }) {
  const open = status === "PENDING" || status === "CONFIRMED";
  if (!open && !(status === "COMPLETED" && paymentStatus === "UNPAID")) return null;
  return (
    <section aria-label="Xử lý đơn" className="flex flex-col gap-2">
      {status === "PENDING" && <SimpleAction label="Xác nhận đơn (giữ máy 72 giờ)" run={() => confirmOrderAction(orderId)} />}
      {paymentStatus === "UNPAID" && <SimpleAction label="Đã nhận tiền" variant="outline" run={() => markPaidAction(orderId)} />}
      {open && <SimpleAction label="Hoàn tất — khách đã nhận máy" run={() => completeOrderAction(orderId)} />}
      {open && (
        <ReasonAction
          label={paymentStatus === "PAID" ? "Hủy đơn & hoàn tiền" : "Hủy đơn"}
          confirmLabel={paymentStatus === "PAID" ? "Đã hoàn tiền — hủy đơn, thả máy" : "Hủy đơn, thả máy"}
          placeholder="vd: khách không nghe máy"
          run={cancelOrderAction.bind(null, orderId)}
        />
      )}
    </section>
  );
}

export function ReturnDeviceButton({ orderId, deviceId }: { orderId: string; deviceId: string }) {
  return (
    <ReasonAction
      label="Trả máy"
      confirmLabel="Nhận lại máy"
      placeholder="vd: lỗi loa trong 7 ngày"
      run={returnDeviceAction.bind(null, orderId, deviceId)}
    />
  );
}
