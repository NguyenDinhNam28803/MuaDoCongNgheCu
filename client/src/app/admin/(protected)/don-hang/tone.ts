import type { Tone } from "@/components/admin/ui";
import type { OrderStatus } from "@/generated/prisma/enums";

/** Màu nhãn trạng thái đơn: chờ xác nhận nổi bật (cam), đã huỷ gạch ngang. */
export const ORDER_TONE: Record<OrderStatus, Tone> = {
  PENDING: "warn",
  CONFIRMED: "ok",
  COMPLETED: "done",
  CANCELLED: "off",
};
