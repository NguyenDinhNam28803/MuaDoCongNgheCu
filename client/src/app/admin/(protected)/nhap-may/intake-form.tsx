"use client";

import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { useActionState, useCallback, useId, useRef, useState } from "react";
import { Choice, StepTitle } from "@/components/choice";
import { PhotoCapture } from "@/components/photo-capture";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { checkedOf, valueOf } from "@/lib/form-values";
import { intakeAction, type IntakeState } from "./actions";
import { DeviceRow } from "./device-row";

type Source = "TRADE_IN" | "WHOLESALE" | "NEW_STOCK";

const SOURCES: { value: Source; label: string }[] = [
  { value: "TRADE_IN", label: "Thu từ khách" },
  { value: "WHOLESALE", label: "Nhập buôn" },
  { value: "NEW_STOCK", label: "Nhập máy mới (NPP)" },
];

function Field({
  label,
  name,
  type = "text",
  inputMode,
  defaultValue,
}: {
  label: string;
  name: string;
  type?: string;
  inputMode?: "tel" | "text";
  defaultValue?: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={name}
        type={type}
        inputMode={inputMode}
        autoComplete="off"
        defaultValue={defaultValue}
        className="h-11 text-base"
      />
    </div>
  );
}

function IntakeFormInner({ onReset }: { onReset: () => void }) {
  const [state, formAction, pending] = useActionState<IntakeState, FormData>(intakeAction, {});
  const [source, setSource] = useState<Source>("TRADE_IN");
  // Id hàng phải giống nhau giữa server và client → hàng đầu cố định, hàng thêm sau đếm trong component.
  const [rows, setRows] = useState<string[]>(["r0"]);
  const nextRow = useRef(1);
  const [blocking, setBlocking] = useState<Record<string, boolean>>({});
  const [photoUploading, setPhotoUploading] = useState(false);

  const onBlockingChange = useCallback((row: string, value: boolean) => {
    setBlocking((b) => (b[row] === value ? b : { ...b, [row]: value }));
  }, []);
  const hasBlocking = rows.some((r) => blocking[r]);
  const sourceLabel = SOURCES.find((s) => s.value === source)!.label;

  if (state.done) {
    return (
      <div className="flex max-w-2xl flex-col gap-4 rounded-2xl border bg-card p-5">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="size-8 text-brand" aria-hidden />
          <p className="text-lg font-extrabold text-brand-ink">Đã nhập {state.done.count} máy vào kho</p>
        </div>
        {state.warnings?.map((w) => (
          <p key={w} role="alert" className="rounded-xl bg-warn-soft px-3 py-2.5 text-sm text-warn-ink">
            {w}
          </p>
        ))}
        <p className="text-sm text-muted-foreground">Bước tiếp theo: kiểm định máy để đưa lên kệ.</p>
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" onClick={onReset} className="h-12 rounded-xl">
            Nhập máy khác
          </Button>
          <Link href="/admin/kho?tab=processing" className={buttonVariants({ variant: "outline", className: "h-12 rounded-xl border-ink" })}>
            Xem trong kho
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-5">
      <div className="flex min-w-0 flex-col gap-4 lg:flex-[3_1_0%]">
      <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4 md:p-5">
        <StepTitle n={1}>Nguồn máy</StepTitle>
        <input type="hidden" name="type" value={source} />
        <div role="radiogroup" aria-label="Nguồn máy" className="grid grid-cols-3 gap-1.5">
          {SOURCES.map((s) => (
            <Choice
              key={s.value}
              name="source"
              value={s.value}
              checked={source === s.value}
              onChange={() => setSource(s.value)}
              tone="ink"
              className="min-h-13 px-1.5 text-[13px] leading-tight font-semibold"
            >
              {s.label}
            </Choice>
          ))}
        </div>
      </section>

      {source === "TRADE_IN" ? (
        <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
          <StepTitle n={2}>Người bán</StepTitle>
          <Field label="Họ tên người bán" name="sellerName" defaultValue={valueOf(state.values, "sellerName")} />
          <Field
            label="Số điện thoại người bán"
            name="sellerPhone"
            type="tel"
            inputMode="tel"
            defaultValue={valueOf(state.values, "sellerPhone")}
          />
          <PhotoCapture
            kind="id-doc"
            name="idDocKey"
            label="Ảnh CCCD/giấy tờ"
            required
            onUploadingChange={setPhotoUploading}
          />
          <p className="-mt-1 text-xs text-muted-foreground">Lưu riêng, chỉ chủ cửa hàng xem được.</p>
          <label className="flex items-start gap-2.5 text-sm leading-snug">
            <input
              type="checkbox"
              name="originPledged"
              defaultChecked={checkedOf(state.values, "originPledged")}
              className="mt-0.5 size-5 shrink-0 accent-brand"
            />
            Người bán cam kết máy thuộc sở hữu hợp pháp, không phải tài sản trộm cắp hay tranh chấp
          </label>
          <label className="flex items-start gap-2.5 text-sm leading-snug">
            <input
              type="checkbox"
              name="consent"
              defaultChecked={checkedOf(state.values, "consent")}
              className="mt-0.5 size-5 shrink-0 accent-brand"
            />
            Người bán đồng ý cho cửa hàng lưu thông tin để đối chiếu nguồn gốc
          </label>
        </section>
      ) : (
        <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
          <StepTitle n={2}>Nguồn hàng</StepTitle>
          <Field label="Tên nguồn hàng" name="sourceName" defaultValue={valueOf(state.values, "sourceName")} />
        </section>
      )}

      <section className="flex flex-col gap-3">
        <StepTitle n={3}>Máy</StepTitle>
        {rows.map((row, i) => (
          <DeviceRow
            key={row}
            row={row}
            index={i}
            defaultCondition={source === "NEW_STOCK" ? "NEW" : "USED"}
            canRemove={rows.length > 1}
            onRemove={() => setRows((rs) => rs.filter((r) => r !== row))}
            onBlockingChange={onBlockingChange}
          />
        ))}
        <Button
          type="button"
          variant="outline"
          className="h-12 rounded-xl border-dashed"
          onClick={() => {
            const row = `r${nextRow.current++}`;
            setRows((rs) => [...rs, row]);
          }}
        >
          + Thêm máy
        </Button>
      </section>

      <section className="rounded-2xl border bg-card p-4 md:p-5">
        <Field label="Ghi chú (không bắt buộc)" name="note" defaultValue={valueOf(state.values, "note")} />
      </section>

      {state.error && (
        <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
          {state.error}
        </p>
      )}
      </div>

      {/* Điện thoại: thanh dính đáy. Màn hình rộng: thẻ tóm tắt cột phải. */}
      <aside
        aria-label="Tóm tắt phiếu nhập"
        className="sticky bottom-[4.5rem] z-10 -mx-4 flex flex-col gap-2 border-t bg-surface/95 px-4 py-3 backdrop-blur md:bottom-0 md:mx-0 md:rounded-2xl md:border lg:top-6 lg:bottom-auto lg:flex-[1_1_300px] lg:gap-3 lg:bg-card lg:p-5 lg:backdrop-blur-none"
      >
        <h2 className="hidden text-[17px] font-bold lg:block">Tóm tắt phiếu nhập</h2>
        <dl className="hidden flex-col gap-2 text-sm lg:flex">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Nguồn</dt>
            <dd className="font-semibold">{sourceLabel}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Số máy</dt>
            <dd className="font-mono font-semibold">{rows.length}</dd>
          </div>
        </dl>
        <p className="flex justify-between text-sm text-muted-foreground lg:hidden">
          <span>
            {rows.length} máy · {sourceLabel}
          </span>
          {hasBlocking && <span className="font-semibold text-warn">Có máy không nhận được</span>}
        </p>
        {hasBlocking && (
          <p className="hidden rounded-xl bg-warn-soft px-3 py-2 text-sm font-semibold text-warn-ink lg:block">Có máy không nhận được</p>
        )}
        <Button type="submit" disabled={pending || hasBlocking || photoUploading} className="h-13 rounded-xl text-base">
          {pending ? "Đang nhập…" : photoUploading ? "Đang tải ảnh…" : "Nhập kho"}
        </Button>
        <p className="hidden text-[13px] text-muted-foreground lg:block">
          <strong className="text-foreground">Bước tiếp theo:</strong> kiểm định từng máy để đưa lên kệ và website.
        </p>
      </aside>
    </form>
  );
}

/** Đổi key sau khi nhập xong để form trống lại cho máy kế tiếp. */
export function IntakeForm() {
  const [key, setKey] = useState(0);
  return <IntakeFormInner key={key} onReset={() => setKey((k) => k + 1)} />;
}
