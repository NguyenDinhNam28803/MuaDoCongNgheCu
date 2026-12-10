"use client";

// Tồn phụ kiện theo lô: nhập lô (có giá nhập), xuất bớt (có lý do), nhập giá cho lô tồn đầu kỳ.
// Bán / xuất lấy từ lô cũ nhất trước (FIFO) — danh sách lô xếp cũ trước để người dùng thấy đúng thứ tự đó.
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/money-input";
import { formatVnd } from "@/lib/money";
import { formatDate } from "@/lib/order-labels";
import type { AccessoryLotView } from "@/server/catalog/lots";
import { receiveLotAction, setOpeningCostAction, writeOffAction, type FormState } from "../actions";
import { FormError } from "../fields";

/** useActionState + số lần thành công: dùng làm `key` để form trống lại sau khi lưu (lỗi thì giữ nguyên dữ liệu). */
function useCountedAction(action: (prev: FormState, fd: FormData) => Promise<FormState>) {
  const [saved, setSaved] = useState(0);
  const [state, run, pending] = useActionState<FormState, FormData>(async (prev, fd) => {
    const r = await action(prev, fd);
    if (r.ok) setSaved((n) => n + 1);
    return r;
  }, {});
  return { state, run, pending, saved };
}

const val = (s: FormState, k: string) => {
  const v = s.values?.[k];
  return typeof v === "string" ? v : undefined;
};

export function AccessoryStock({ productId, variantId, lots }: { productId: string; variantId: string; lots: AccessoryLotView[] }) {
  const [mode, setMode] = useState<"in" | "out" | null>(null);
  const receive = useCountedAction(receiveLotAction.bind(null, productId, variantId));
  const writeOff = useCountedAction(writeOffAction.bind(null, productId, variantId));

  return (
    <div className="flex flex-col gap-3">
      {lots.length > 0 && (
        <ul aria-label="Lô nhập còn hàng" className="flex flex-col gap-1.5 text-sm">
          {lots.map((l) => (
            <li key={l.id} className="flex flex-col gap-2 rounded-md bg-subtle px-3 py-2">
              <div className="flex flex-wrap justify-between gap-2">
                <span>
                  {l.isOpening ? "Tồn đầu kỳ" : `Nhập ${formatDate(l.createdAt)}`} · còn{" "}
                  <span className="font-mono">
                    {l.remainingQty}/{l.receivedQty}
                  </span>
                  {l.note && !l.isOpening && <span className="text-muted-foreground"> · {l.note}</span>}
                </span>
                <span className="font-mono">{l.unitCost === null ? <span className="font-sans font-semibold text-warn-ink">Chưa có giá vốn</span> : `${formatVnd(l.unitCost)}/cái`}</span>
              </div>
              {l.unitCost === null && <OpeningCostForm productId={productId} lotId={l.id} />}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant={mode === "in" ? "default" : "outline"} className="h-10" onClick={() => setMode(mode === "in" ? null : "in")}>
          Nhập lô
        </Button>
        <Button type="button" size="sm" variant={mode === "out" ? "default" : "outline"} className="h-10" onClick={() => setMode(mode === "out" ? null : "out")}>
          Xuất bớt
        </Button>
      </div>
      {receive.saved > 0 && mode !== "in" && <p className="text-sm text-brand-ink">Đã nhập lô.</p>}

      {mode === "in" && (
        <form key={receive.saved} action={receive.run} className="flex flex-col gap-3 rounded-lg border p-3" aria-label="Nhập lô phụ kiện">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`qty-in-${variantId}`}>Số lượng nhập</Label>
            <Input id={`qty-in-${variantId}`} name="qty" type="number" inputMode="numeric" min={1} step={1} required defaultValue={val(receive.state, "qty")} className="h-11 w-32" />
          </div>
          <MoneyInput name="unitCost" label="Giá nhập mỗi cái" required />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`note-${variantId}`}>Ghi chú (nhà cung cấp, hóa đơn…)</Label>
            <Input id={`note-${variantId}`} name="note" maxLength={200} defaultValue={val(receive.state, "note")} className="h-11" />
          </div>
          <FormError error={receive.state.error} />
          <Button type="submit" disabled={receive.pending} className="h-11">
            {receive.pending ? "Đang lưu…" : "Lưu lô nhập"}
          </Button>
        </form>
      )}

      {mode === "out" && (
        <form key={writeOff.saved} action={writeOff.run} className="flex flex-col gap-3 rounded-lg border p-3" aria-label="Xuất bớt phụ kiện">
          <p className="text-xs text-muted-foreground">Dùng khi hàng hỏng, mất hoặc kiểm kê lệch. Trừ vào lô cũ nhất trước. Bán hàng thì dùng màn Bán hàng.</p>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`qty-out-${variantId}`}>Số lượng xuất</Label>
            <Input id={`qty-out-${variantId}`} name="qty" type="number" inputMode="numeric" min={1} step={1} required defaultValue={val(writeOff.state, "qty")} className="h-11 w-32" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`reason-${variantId}`}>Lý do</Label>
            <Input id={`reason-${variantId}`} name="reason" required maxLength={200} defaultValue={val(writeOff.state, "reason")} className="h-11" />
          </div>
          <FormError error={writeOff.state.error} />
          <Button type="submit" variant="outline" disabled={writeOff.pending} className="h-11">
            {writeOff.pending ? "Đang lưu…" : "Xuất bớt"}
          </Button>
        </form>
      )}
    </div>
  );
}

function OpeningCostForm({ productId, lotId }: { productId: string; lotId: string }) {
  const [state, run, pending] = useActionState<FormState, FormData>(setOpeningCostAction.bind(null, productId, lotId), {});
  return (
    <form action={run} className="flex flex-col gap-2" aria-label="Nhập giá vốn tồn đầu kỳ">
      <p className="text-xs text-muted-foreground">Nhập giá vốn ước tính mỗi cái để báo cáo tính được lãi phụ kiện. Chỉ nhập được một lần.</p>
      <MoneyInput name="unitCost" label="Giá vốn mỗi cái" required />
      <FormError error={state.error} />
      <Button type="submit" size="sm" disabled={pending} className="h-10 self-start">
        {pending ? "Đang lưu…" : "Lưu giá vốn"}
      </Button>
    </form>
  );
}
