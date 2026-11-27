import type { Db } from "../db";
import { isUniqueViolation } from "../db-errors";
import { assertCan } from "../auth/permissions";
import { hashPassword } from "../auth/password";
import { normalizePhone } from "../auth/phone";
import type { SessionUser } from "../auth/session";

export const MIN_PASSWORD_LENGTH = 8;
/** Trần độ dài: mật khẩu dài bất thường làm scrypt tốn CPU vô ích. */
export const MAX_PASSWORD_LENGTH = 128;
export const MAX_NAME_LENGTH = 100;

/** Lỗi nghiệp vụ; thông điệp hiển thị thẳng cho người dùng. */
export class UserRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserRuleError";
  }
}

export type UserListItem = SessionUser & { active: boolean; createdAt: Date };

function assertPassword(password: string) {
  if (password.length < MIN_PASSWORD_LENGTH) throw new UserRuleError(`Mật khẩu tối thiểu ${MIN_PASSWORD_LENGTH} ký tự`);
  if (password.length > MAX_PASSWORD_LENGTH) throw new UserRuleError(`Mật khẩu tối đa ${MAX_PASSWORD_LENGTH} ký tự`);
}

export async function listUsers(db: Db): Promise<UserListItem[]> {
  const rows = await db.user.findMany({
    select: { id: true, name: true, phone: true, role: true, active: true, createdAt: true },
    orderBy: [{ role: "asc" }, { name: "asc" }],
  });
  return rows;
}

export async function createStaff(
  db: Db,
  actor: SessionUser,
  input: { name: string; phone: string; password: string },
): Promise<SessionUser> {
  assertCan(actor.role, "user.manage");
  const name = input.name.trim();
  if (!name) throw new UserRuleError("Vui lòng nhập tên");
  if (name.length > MAX_NAME_LENGTH) throw new UserRuleError(`Tên tối đa ${MAX_NAME_LENGTH} ký tự`);
  const phone = normalizePhone(input.phone);
  if (!phone) throw new UserRuleError("Số điện thoại không hợp lệ");
  assertPassword(input.password);
  if (await db.user.findUnique({ where: { phone }, select: { id: true } })) {
    throw new UserRuleError("Số điện thoại đã được dùng");
  }

  try {
    return await db.user.create({
      data: { name, phone, role: "STAFF", passwordHash: await hashPassword(input.password) },
      select: { id: true, name: true, phone: true, role: true },
    });
  } catch (e) {
    // Hai lần thêm cùng SĐT gần như đồng thời: lần kiểm tra trên đều qua, ràng buộc unique chặn lần sau.
    if (isUniqueViolation(e)) throw new UserRuleError("Số điện thoại đã được dùng");
    throw e;
  }
}

/** Đọc người bị tác động; không có → lỗi nghiệp vụ thay vì 500. */
async function loadTarget(db: Db, userId: string) {
  const target = await db.user.findUnique({ where: { id: userId }, select: { id: true, role: true } });
  if (!target) throw new UserRuleError("Không tìm thấy tài khoản");
  return target;
}

/**
 * Khóa / mở khóa tài khoản. Không tự khóa mình và không khóa chủ cửa hàng khác: nếu không, một tài khoản chủ
 * bị lộ có thể khóa mọi chủ còn lại và chiếm cửa hàng. Tài khoản chủ chỉ xử lý qua script quản trị.
 */
export async function setUserActive(db: Db, actor: SessionUser, userId: string, active: boolean): Promise<void> {
  assertCan(actor.role, "user.manage");
  if (!active && actor.id === userId) throw new UserRuleError("Không thể tự khóa tài khoản của mình");
  const target = await loadTarget(db, userId);
  if (!active && target.role === "OWNER") throw new UserRuleError("Không thể khóa tài khoản chủ cửa hàng");
  await db.$transaction([
    db.user.update({ where: { id: userId }, data: { active } }),
    ...(active ? [] : [db.session.deleteMany({ where: { userId } })]),
  ]);
}

/** Đổi mật khẩu của chính mình hoặc của nhân viên; không đổi mật khẩu chủ cửa hàng khác. */
export async function changePassword(db: Db, actor: SessionUser, userId: string, newPassword: string): Promise<void> {
  assertCan(actor.role, "user.manage");
  assertPassword(newPassword);
  const target = await loadTarget(db, userId);
  if (target.id !== actor.id && target.role === "OWNER") {
    throw new UserRuleError("Không thể đổi mật khẩu của chủ cửa hàng khác");
  }
  await setPassword(db, userId, newPassword);
}

async function setPassword(db: Db, userId: string, newPassword: string): Promise<void> {
  const passwordHash = await hashPassword(newPassword);
  await db.$transaction([
    db.user.update({ where: { id: userId }, data: { passwordHash } }),
    db.session.deleteMany({ where: { userId } }),
  ]);
}

/**
 * Đặt lại mật khẩu từ dòng lệnh (người chạy có quyền truy cập máy chủ/DB, không qua phân quyền web).
 * Xóa lịch sử đăng nhập sai để chủ shop đang bị khóa 15 phút đăng nhập được ngay.
 */
export async function resetPasswordByPhone(
  db: Db,
  phoneInput: string,
  newPassword: string,
): Promise<{ name: string; active: boolean }> {
  const phone = normalizePhone(phoneInput);
  if (!phone) throw new UserRuleError("Số điện thoại không hợp lệ");
  assertPassword(newPassword);
  const user = await db.user.findUnique({ where: { phone }, select: { id: true, name: true, active: true } });
  if (!user) throw new UserRuleError(`Không có tài khoản với số ${phone}`);
  await setPassword(db, user.id, newPassword);
  await db.loginAttempt.deleteMany({ where: { phone } });
  return { name: user.name, active: user.active };
}
