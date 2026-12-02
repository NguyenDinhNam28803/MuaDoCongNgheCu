"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { clientIp } from "@/lib/client-ip";
import { formValues, type FormValues } from "@/lib/form-values";
import { prisma } from "@/server/db";
import { OrderRuleError } from "@/server/orders/errors";
import { createOnlineOrder } from "@/server/orders/service";
import { consumeRateLimit } from "@/server/rate-limit";

export type PlaceOrderState = { error?: string; values?: FormValues };

/** Mỗi IP tối đa 5 lần đặt mỗi giờ (lớp phụ; lớp chính là ≤ 2 đơn chờ mỗi SĐT trong service). */
const PER_IP = { limit: 5, windowMs: 60 * 60_000 };

export async function placeOrderAction(deviceId: string, _prev: PlaceOrderState, fd: FormData): Promise<PlaceOrderState> {
  const text = (k: string) => String(fd.get(k) ?? "").trim();
  const back = (error: string): PlaceOrderState => ({ error, values: formValues(fd) });

  // Honeypot: ô ẩn với người thật, bot điền mọi ô. Trả lỗi chung chung, không tiết lộ lý do.
  if (text("website")) return back("Không gửi được đơn, vui lòng gọi cửa hàng");

  const ip = await clientIp();
  if (ip && !(await consumeRateLimit(prisma, `order:ip:${ip}`, PER_IP))) {
    return back("Bạn đặt quá nhiều lần, vui lòng thử lại sau hoặc gọi cửa hàng");
  }

  const delivery = text("delivery");
  const paymentMethod = text("paymentMethod");
  if (delivery !== "PICKUP" && delivery !== "DELIVERY") return back("Chọn cách nhận máy");
  if (paymentMethod !== "COD" && paymentMethod !== "BANK_TRANSFER") return back("Chọn cách thanh toán");

  let accessToken: string;
  try {
    ({ accessToken } = await createOnlineOrder(prisma, {
      deviceId,
      customerName: text("customerName"),
      customerPhone: text("customerPhone"),
      delivery,
      address: text("address"),
      paymentMethod,
      note: text("note"),
    }));
  } catch (e) {
    if (e instanceof OrderRuleError) return back(e.message);
    throw e;
  }
  // Máy chuyển sang "Đang có khách giữ" trên website ngay; admin thấy đơn mới.
  updateTag("devices");
  revalidatePath("/admin/don-hang");
  redirect(`/don/${accessToken}`);
}
