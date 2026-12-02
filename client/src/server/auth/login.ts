import type { Db } from "../db";
import { hashPassword, verifyPassword } from "./password";
import { normalizePhone } from "./phone";
import type { SessionUser } from "./session";

/** Sai từng ấy lần trong cửa sổ từ CÙNG một IP → khóa (SĐT, IP) đó. */
export const LOGIN_MAX_FAILURES = 5;
/**
 * Sai từng ấy lần trong cửa sổ từ MỌI IP cộng lại → khóa SĐT. Chặn dò mật khẩu xoay vòng IP
 * (hoặc giả mạo X-Forwarded-For khi không có proxy tin cậy phía trước).
 */
export const LOGIN_MAX_FAILURES_ANY_IP = 30;
export const LOGIN_WINDOW_MINUTES = 15;
/** Mật khẩu dài hơn chắc chắn sai (giới hạn khi đặt là 128); không chạy scrypt trên chuỗi tùy ý. */
const MAX_PASSWORD_INPUT = 256;

export type LoginResult = { ok: true; user: SessionUser } | { ok: false; reason: "invalid" | "locked" };

let dummyHash: Promise<string> | null = null;
/**
 * SĐT không tồn tại / tài khoản bị khóa vẫn chạy scrypt trên một hash giả, để thời gian phản hồi như nhau —
 * nếu không, trả lời nhanh bất thường tiết lộ SĐT nào có tài khoản.
 */
function dummyPasswordHash(): Promise<string> {
  dummyHash ??= hashPassword("khong-phai-mat-khau-that");
  return dummyHash;
}

export async function authenticate(
  db: Db,
  phoneInput: string,
  password: string,
  now: Date = new Date(),
  ip: string | null = null,
): Promise<LoginResult> {
  const phone = normalizePhone(phoneInput);
  if (!phone) return { ok: false, reason: "invalid" };

  const since = new Date(now.getTime() - LOGIN_WINDOW_MINUTES * 60_000);
  const window = { gt: since, lte: now };
  const [failuresFromIp, failuresAnyIp] = await Promise.all([
    db.loginAttempt.count({ where: { phone, ip, success: false, createdAt: window } }),
    db.loginAttempt.count({ where: { phone, success: false, createdAt: window } }),
  ]);

  // Request bị từ chối vì đang khóa KHÔNG được ghi: nó không thử mật khẩu nào. Nếu ghi, kẻ tấn công từ một IP
  // đã bị khóa chỉ cần gửi tiếp vài chục request là đẩy bộ đếm mọi-IP lên ngưỡng và khóa chủ shop ở mọi nơi.
  if (failuresFromIp >= LOGIN_MAX_FAILURES || failuresAnyIp >= LOGIN_MAX_FAILURES_ANY_IP) {
    return { ok: false, reason: "locked" };
  }

  const record = (success: boolean) => db.loginAttempt.create({ data: { phone, ip, success, createdAt: now } });

  const user = await db.user.findUnique({ where: { phone } });
  let valid = false;
  if (password.length <= MAX_PASSWORD_INPUT) {
    const matches = await verifyPassword(password, user?.passwordHash ?? (await dummyPasswordHash()));
    valid = !!user && user.active && matches;
  }
  await record(valid);
  if (!valid || !user) return { ok: false, reason: "invalid" };

  return { ok: true, user: { id: user.id, name: user.name, phone: user.phone, role: user.role } };
}
