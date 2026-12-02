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
  // Ô số để trống / không phải số → -1 để service báo lỗi theo đúng trường.
  const num = (k: string) => {
    const raw = text(k).trim();
    const n = raw === "" ? Number.NaN : Number(raw);
    return Number.isFinite(n) ? n : -1;
  };
  try {
    await saveShopInfo(prisma, actor, {
      name: text("name"),
      phone: text("phone"),
      zalo: text("zalo"),
      address: text("address"),
      hours: text("hours"),
      warrantyUsedDays: num("warrantyUsedDays"),
      warrantyText: text("warrantyText"),
      returnText: text("returnText"),
      warrantyNewMonths: num("warrantyNewMonths"),
      holdMinutes: num("holdMinutes"),
      staleDays: num("staleDays"),
      sellerDataMonths: num("sellerDataMonths"),
      bankBin: text("bankBin"),
      bankAccountNo: text("bankAccountNo"),
      bankAccountName: text("bankAccountName"),
    });
  } catch (e) {
    if (e instanceof ShopSettingError || e instanceof ForbiddenError) return { error: e.message, values: formValues(fd) };
    throw e;
  }
  updateTag("shop");
  revalidatePath("/admin/cai-dat");
  return { ok: true };
}
