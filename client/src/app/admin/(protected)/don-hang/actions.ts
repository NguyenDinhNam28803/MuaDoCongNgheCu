"use server";

import { revalidatePath, updateTag } from "next/cache";
import { requirePermission } from "@/lib/auth/dal";
import { formValues, type FormValues } from "@/lib/form-values";
import { prisma } from "@/server/db";
import { ForbiddenError } from "@/server/auth/permissions";
import { OrderRuleError } from "@/server/orders/errors";
import { cancelOrder, completeOrder, confirmOrder, markPaid, returnDevice } from "@/server/orders/service";

export type OrderActionState = { error?: string; ok?: boolean; values?: FormValues };

async function run(orderId: string, fn: () => Promise<unknown>, fd?: FormData): Promise<OrderActionState> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof OrderRuleError || e instanceof ForbiddenError) return { error: e.message, values: fd && formValues(fd) };
    throw e;
  }
  // Trạng thái máy đổi (giữ ↔ đang bán ↔ đã bán ↔ trả) → website và kho phải thấy ngay.
  updateTag("devices");
  revalidatePath("/admin/kho");
  revalidatePath("/admin/don-hang");
  revalidatePath(`/admin/don-hang/${orderId}`);
  return { ok: true };
}

export async function confirmOrderAction(orderId: string): Promise<OrderActionState> {
  const user = await requirePermission("order.sell");
  return run(orderId, () => confirmOrder(prisma, user, orderId));
}

export async function markPaidAction(orderId: string): Promise<OrderActionState> {
  const user = await requirePermission("order.sell");
  return run(orderId, () => markPaid(prisma, user, orderId));
}

export async function completeOrderAction(orderId: string): Promise<OrderActionState> {
  const user = await requirePermission("order.sell");
  return run(orderId, () => completeOrder(prisma, user, orderId));
}

export async function cancelOrderAction(orderId: string, _prev: OrderActionState, fd: FormData): Promise<OrderActionState> {
  const user = await requirePermission("order.sell");
  return run(orderId, () => cancelOrder(prisma, user, orderId, String(fd.get("reason") ?? "")), fd);
}

export async function returnDeviceAction(
  orderId: string,
  deviceId: string,
  _prev: OrderActionState,
  fd: FormData,
): Promise<OrderActionState> {
  const user = await requirePermission("order.sell");
  return run(orderId, () => returnDevice(prisma, user, orderId, deviceId, String(fd.get("reason") ?? "")), fd);
}
