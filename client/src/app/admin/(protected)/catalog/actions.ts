"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import type { ProductCategory } from "@/generated/prisma/enums";
import { parseVndInput } from "@/lib/money";
import { requirePermission } from "@/lib/auth/dal";
import { formValues, type FormValues } from "@/lib/form-values";
import { ForbiddenError } from "@/server/auth/permissions";
import type { SessionUser } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { CatalogRuleError } from "@/server/catalog/errors";
import {
  addVariant,
  createProduct,
  deleteVariant,
  setArchived,
  updateProduct,
  updateVariant,
  type ProductInput,
  type VariantInput,
} from "@/server/catalog/products";
import { receiveAccessoryLot, setOpeningLotCost, writeOffAccessory } from "@/server/catalog/lots";

export type FormState = { error?: string; ok?: boolean; values?: FormValues };

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

function price(fd: FormData, key: string): bigint | null {
  const raw = text(fd, key);
  if (!raw) return null;
  const v = parseVndInput(raw);
  if (v === null) throw new CatalogRuleError("Giá không hợp lệ");
  return v;
}

function productFromForm(fd: FormData): ProductInput {
  return { name: text(fd, "name"), brand: text(fd, "brand"), category: text(fd, "category") as ProductCategory };
}

function variantFromForm(fd: FormData, isSerialized: boolean): VariantInput {
  return {
    storage: text(fd, "storage"),
    ram: text(fd, "ram"),
    color: text(fd, "color"),
    isSerialized,
    referencePrice: price(fd, "referencePrice"),
    newPrice: price(fd, "newPrice"),
  };
}

/** `fd`: khi có lỗi, trả lại giá trị đã gửi để form không xóa trắng. */
async function run(
  productId: string | null,
  fn: (actor: SessionUser) => Promise<void>,
  fd?: FormData,
): Promise<FormState> {
  const actor = await requirePermission("catalog.manage");
  try {
    await fn(actor);
  } catch (e) {
    if (e instanceof CatalogRuleError || e instanceof ForbiddenError) {
      return { error: e.message, ...(fd && { values: formValues(fd) }) };
    }
    throw e;
  }
  updateTag("devices"); // tên model, ẩn/hiện, tồn phụ kiện hiển thị trên website
  revalidatePath("/admin/catalog");
  if (productId) revalidatePath(`/admin/catalog/${productId}`);
  return { ok: true };
}

export async function createProductAction(_prev: FormState, fd: FormData): Promise<FormState> {
  let productId = "";
  const state = await run(null, async (actor) => {
    const isSerialized = fd.get("accessory") !== "on";
    ({ productId } = await createProduct(prisma, actor, { ...productFromForm(fd), firstVariant: variantFromForm(fd, isSerialized) }));
  }, fd);
  if (state.error) return state;
  redirect(`/admin/catalog/${productId}`);
}

export async function updateProductAction(productId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  return run(productId, (actor) => updateProduct(prisma, actor, productId, productFromForm(fd)), fd);
}

export async function addVariantAction(productId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  return run(productId, async (actor) => {
    await addVariant(prisma, actor, productId, variantFromForm(fd, fd.get("isSerialized") === "true"));
  }, fd);
}

export async function updateVariantAction(
  productId: string,
  variantId: string,
  _prev: FormState,
  fd: FormData,
): Promise<FormState> {
  return run(
    productId,
    (actor) => updateVariant(prisma, actor, variantId, variantFromForm(fd, fd.get("isSerialized") === "true")),
    fd,
  );
}

export async function setProductArchivedAction(productId: string, archived: boolean): Promise<FormState> {
  return run(productId, (actor) => setArchived(prisma, actor, { productId }, archived));
}

export async function setVariantArchivedAction(productId: string, variantId: string, archived: boolean): Promise<FormState> {
  return run(productId, (actor) => setArchived(prisma, actor, { variantId }, archived));
}

export async function deleteVariantAction(productId: string, variantId: string): Promise<FormState> {
  return run(productId, (actor) => deleteVariant(prisma, actor, variantId));
}

function quantity(fd: FormData): number {
  const qty = Number(text(fd, "qty"));
  if (!Number.isInteger(qty) || qty <= 0) throw new CatalogRuleError("Số lượng phải là số nguyên dương");
  return qty;
}

/** Nhập một lô phụ kiện: số lượng + giá nhập mỗi cái (giá vốn FIFO). */
export async function receiveLotAction(productId: string, variantId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  return run(productId, async (actor) => {
    const unitCost = price(fd, "unitCost");
    if (unitCost === null) throw new CatalogRuleError("Nhập giá nhập mỗi cái");
    await receiveAccessoryLot(prisma, actor, { variantId, quantity: quantity(fd), unitCost, note: text(fd, "note") });
  }, fd);
}

/** Xuất bớt (hỏng, mất, kiểm kê lệch): trừ lô cũ nhất trước, bắt buộc lý do. */
export async function writeOffAction(productId: string, variantId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  return run(productId, (actor) => writeOffAccessory(prisma, actor, { variantId, quantity: quantity(fd), reason: text(fd, "reason") }).then(() => {}), fd);
}

/** Nhập giá vốn cho lô tồn đầu kỳ (một lần). */
export async function setOpeningCostAction(productId: string, lotId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  return run(productId, async (actor) => {
    const unitCost = price(fd, "unitCost");
    if (unitCost === null) throw new CatalogRuleError("Nhập giá vốn mỗi cái");
    await setOpeningLotCost(prisma, actor, lotId, unitCost);
  }, fd);
}
