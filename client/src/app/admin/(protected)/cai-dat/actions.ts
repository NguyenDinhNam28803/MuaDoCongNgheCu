"use server";

import { revalidatePath, updateTag } from "next/cache";
import { requirePermission } from "@/lib/auth/dal";
import { formValues, type FormValues } from "@/lib/form-values";
import { prisma } from "@/server/db";
import { ForbiddenError } from "@/server/auth/permissions";
import { ShopSettingError, saveShopInfo } from "@/server/shop/settings";

export type FormState = { error?: string; ok?: boolean; values?: FormValues };

export async function saveShopInfoAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const actor = await requirePermission("user.manage");
  const text = (k: string) => String(fd.get(k) ?? "");
  const daysRaw = text("warrantyUsedDays").trim();
  const days = daysRaw === "" ? Number.NaN : Number(daysRaw);
  try {
    await saveShopInfo(prisma, actor, {
      name: text("name"),
      phone: text("phone"),
      zalo: text("zalo"),
      address: text("address"),
      hours: text("hours"),
      warrantyUsedDays: Number.isFinite(days) ? days : -1,
      warrantyText: text("warrantyText"),
      returnText: text("returnText"),
    });
  } catch (e) {
    if (e instanceof ShopSettingError || e instanceof ForbiddenError) return { error: e.message, values: formValues(fd) };
    throw e;
  }
  updateTag("shop");
  revalidatePath("/admin/cai-dat");
  return { ok: true };
}
