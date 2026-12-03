import { describe, expect, it } from "vitest";
import { currentStepKey, orderSteps } from "./order-progress";

const states = (s: ReturnType<typeof orderSteps>) => s.map((x) => `${x.key}:${x.state}`);

describe("orderSteps", () => {
  it("đơn mới: bước Đã đặt là bước hiện tại", () => {
    const s = orderSteps("PENDING", "UNPAID");
    expect(states(s)).toEqual(["placed:current", "confirmed:todo", "completed:todo"]);
    expect(s[0].note).toBe("Chờ cửa hàng gọi");
    expect(currentStepKey(s)).toBe("placed");
  });

  it("đã xác nhận: ghi chú đổi theo đã nhận tiền hay chưa", () => {
    expect(states(orderSteps("CONFIRMED", "UNPAID"))).toEqual(["placed:done", "confirmed:current", "completed:todo"]);
    expect(orderSteps("CONFIRMED", "UNPAID")[1].note).toBe("Máy đang được giữ");
    expect(orderSteps("CONFIRMED", "PAID")[1].note).toBe("Đã nhận tiền");
  });

  it("hoàn tất: mọi bước xong, bước hiện tại là bước cuối", () => {
    const s = orderSteps("COMPLETED", "PAID");
    expect(states(s)).toEqual(["placed:done", "confirmed:done", "completed:done"]);
    expect(currentStepKey(s)).toBe("completed");
  });

  it("đã hủy: chỉ còn Đã đặt → Đã hủy, ghi hoàn tiền nếu có", () => {
    const s = orderSteps("CANCELLED", "REFUNDED");
    expect(states(s)).toEqual(["placed:done", "cancelled:cancelled"]);
    expect(s[1].note).toBe("Đã hoàn tiền");
    expect(currentStepKey(s)).toBe("cancelled");
  });
});
