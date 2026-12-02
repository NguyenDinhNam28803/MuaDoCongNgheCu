"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/dal";
import { formValues, type FormValues } from "@/lib/form-values";
import { prisma } from "@/server/db";
import { ForbiddenError } from "@/server/auth/permissions";
import { searchVariants, type VariantSearchResult } from "@/server/catalog/products";
import { OrderRuleError } from "@/server/orders/errors";
import { findSellableDevice, type SellableDevice } from "@/server/orders/queries";
import { counterSale, MAX_ACCESSORY_QTY } from "@/server/orders/service";

export type SaleFormState = { error?: string; values?: FormValues };

export async function lookupDeviceAction(identifier: string): Promise<{ device: SellableDevice } | { error: string }> {
  const user = await requirePermission("order.sell");
  return findSellableDevice(prisma, user, String(identifier).slice(0, 64));
}

/** Phụ kiện (biến thể không quản lý theo máy) có giá bán. */
export async function searchAccessoriesAction(q: string): Promise<VariantSearchResult[]> {
  await requirePermission("order.sell");
  const query = String(q).trim().slice(0, 50);
  if (query.length < 2) return [];
  const found = await searchVariants(prisma, query);
  return found.filter((v) => !v.isSerialized && v.newPrice !== null);
}

export async function counterSaleAction(_prev: SaleFormState, fd: FormData): Promise<SaleFormState> {
  const user = await requirePermission("order.sell");
  const text = (k: string) => String(fd.get(k) ?? "").trim();
  let result: { orderId: string };
  try {
    const accIds = fd.getAll("accVariant").map(String);
    const accQty = fd.getAll("accQty").map(String);
    const accessories = accIds.map((variantId, i) => {
      const quantity = Number(accQty[i]);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_ACCESSORY_QTY) {
        throw new OrderRuleError(`Số lượng phụ kiện phải từ 1 đến ${MAX_ACCESSORY_QTY}`);
      }
      return { variantId, quantity };
    });
    const method = text("paymentMethod");
    if (method !== "CASH" && method !== "BANK_TRANSFER") throw new OrderRuleError("Chọn hình thức thanh toán");
    result = await counterSale(prisma, user, {
      customerName: text("customerName"),
      customerPhone: text("customerPhone"),
      paymentMethod: method,
      deviceIds: fd.getAll("deviceId").map(String),
      accessories,
      note: text("note") || null,
    });
  } catch (e) {
    if (e instanceof OrderRuleError || e instanceof ForbiddenError) return { error: e.message, values: formValues(fd) };
    throw e;
  }
  // Máy vừa bán phải biến khỏi website ngay.
  updateTag("devices");
  revalidatePath("/admin/kho");
  revalidatePath("/admin/don-hang");
  redirect(`/admin/don-hang/${result.orderId}`);
}
