"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatVnd } from "@/lib/money";
import type { VariantDetail } from "@/server/catalog/products";
import type { AccessoryLotView } from "@/server/catalog/lots";
import {
  deleteVariantAction,
  setVariantArchivedAction,
  updateVariantAction,
  type FormState,
} from "../actions";
import { FormError, VariantFields } from "../fields";
import { AccessoryStock } from "./accessory-stock";

export function VariantItem({ productId, v, lots }: { productId: string; v: VariantDetail; lots: AccessoryLotView[] }) {
  const [editing, setEditing] = useState(false);

  const [editState, editAction, saving] = useActionState<FormState, FormData>(async (prev, fd) => {
    const r = await updateVariantAction(productId, v.id, prev, fd);
    if (r.ok) setEditing(false);
    return r;
  }, {});
  const [archiveState, archiveAction, archiving] = useActionState<FormState, FormData>(
    () => setVariantArchivedAction(productId, v.id, !v.archived),
    {},
  );
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteState, deleteAction, deleting] = useActionState<FormState, FormData>(
    () => deleteVariantAction(productId, v.id),
    {},
  );

  return (
    <li className="flex flex-col gap-3 rounded-lg border p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-medium">
            {v.label}
            {v.archived && <span className="ml-2 text-xs text-muted-foreground">(đã ẩn)</span>}
          </p>
          <p className="text-xs text-muted-foreground">{v.sku}</p>
        </div>
        <div className="text-right text-sm">
          {v.isSerialized ? (
            <>
              <p>Thu: {formatVnd(v.referencePrice)}</p>
              <p className="text-muted-foreground">Mới: {formatVnd(v.newPrice)}</p>
              <p className="text-xs text-muted-foreground">
                {v.listedDeviceCount} đang bán / {v.deviceCount} máy
              </p>
            </>
          ) : (
            <>
              <p>{formatVnd(v.newPrice)}</p>
              <p className="text-muted-foreground">Tồn: {v.stockQty}</p>
            </>
          )}
        </div>
      </div>

      {!v.isSerialized && <AccessoryStock productId={productId} variantId={v.id} lots={lots} />}

      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={() => setEditing((e) => !e)}>
          {editing ? "Đóng" : "Sửa"}
        </Button>
        <form action={archiveAction}>
          <Button type="submit" size="sm" variant="ghost" disabled={archiving}>
            {v.archived ? "Hiện" : "Ẩn"}
          </Button>
        </form>
        {v.canDelete &&
          (confirmingDelete ? (
            // Xác nhận hai bước ngay trong nút: một lần chạm nhầm trên điện thoại không xóa mất biến thể.
            <form action={deleteAction} className="flex items-center gap-2">
              <Button type="submit" size="sm" variant="destructive" disabled={deleting}>
                {deleting ? "Đang xóa…" : "Bấm lần nữa để xóa"}
              </Button>
              <Button type="button" size="sm" variant="ghost" disabled={deleting} onClick={() => setConfirmingDelete(false)}>
                Không xóa
              </Button>
            </form>
          ) : (
            <Button type="button" size="sm" variant="destructive" onClick={() => setConfirmingDelete(true)}>
              Xóa
            </Button>
          ))}
      </div>
      <FormError error={archiveState.error ?? deleteState.error} />

      {editing && (
        <form action={editAction} className="flex flex-col gap-3 border-t pt-3">
          <input type="hidden" name="isSerialized" value={String(v.isSerialized)} />
          <VariantFields defaults={v} values={editState.values} isSerialized={v.isSerialized} />
          <FormError error={editState.error} />
          <Button type="submit" disabled={saving} className="h-11">
            Lưu biến thể
          </Button>
        </form>
      )}
    </li>
  );
}
