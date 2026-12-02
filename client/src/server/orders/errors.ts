/** Lỗi nghiệp vụ đơn hàng; thông điệp hiển thị thẳng cho người dùng. */
export class OrderRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OrderRuleError";
  }
}
