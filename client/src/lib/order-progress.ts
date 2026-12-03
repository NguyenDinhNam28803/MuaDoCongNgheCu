// Các bước của đơn cho khách xem ở /don/[token]: Đã đặt → Đã xác nhận → Hoàn tất (đơn hủy: Đã đặt → Đã hủy).
// Hàm thuần để test được và để trang chỉ lo hiển thị.
export type OrderStatusValue = "PENDING" | "CONFIRMED" | "COMPLETED" | "CANCELLED";
export type PaymentStatusValue = "UNPAID" | "PAID" | "REFUNDED";
export type StepState = "done" | "current" | "todo" | "cancelled";
export type OrderStep = { key: string; label: string; note?: string; state: StepState };

export function orderSteps(status: OrderStatusValue, paymentStatus: PaymentStatusValue): OrderStep[] {
  const paid = paymentStatus === "PAID" ? "Đã nhận tiền" : undefined;
  if (status === "CANCELLED") {
    return [
      { key: "placed", label: "Đã đặt", state: "done" },
      { key: "cancelled", label: "Đã hủy", note: paymentStatus === "REFUNDED" ? "Đã hoàn tiền" : undefined, state: "cancelled" },
    ];
  }
  const order = ["PENDING", "CONFIRMED", "COMPLETED"] as const;
  const at = order.indexOf(status);
  const state = (i: number): StepState => (i < at || status === "COMPLETED" ? "done" : i === at ? "current" : "todo");
  return [
    { key: "placed", label: "Đã đặt", note: status === "PENDING" ? "Chờ cửa hàng gọi" : undefined, state: state(0) },
    { key: "confirmed", label: "Đã xác nhận", note: status === "CONFIRMED" ? (paid ?? "Máy đang được giữ") : undefined, state: state(1) },
    { key: "completed", label: "Hoàn tất", state: state(2) },
  ];
}

/** Bước khách đang ở (để đánh dấu aria-current="step"); đơn hoàn tất thì là bước cuối. */
export function currentStepKey(steps: OrderStep[]): string {
  return (steps.find((s) => s.state === "current" || s.state === "cancelled") ?? steps[steps.length - 1]).key;
}
