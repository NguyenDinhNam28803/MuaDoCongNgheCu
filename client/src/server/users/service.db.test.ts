import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "../auth/permissions";
import { createUser, resetDb, testDb as db } from "../../../test/db";
import { authenticate } from "../auth/login";
import { verifyPassword } from "../auth/password";
import { createSession, validateSession } from "../auth/session";
import { UserRuleError, changePassword, createStaff, listUsers, resetPasswordByPhone, setUserActive } from "./service";

let owner: Awaited<ReturnType<typeof createUser>>;
beforeEach(async () => {
  await resetDb();
  owner = await createUser({ role: "OWNER", phone: "0909999999" });
});
afterAll(() => db.$disconnect());

describe("createStaff", () => {
  it("normalizes the phone, sets STAFF and hashes the password", async () => {
    const u = await createStaff(db, owner, { name: "Nhân viên B", phone: "090 111 2222", password: "matkhau123" });
    expect(u.phone).toBe("0901112222");
    expect(u.role).toBe("STAFF");
    const row = await db.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(await verifyPassword("matkhau123", row.passwordHash)).toBe(true);
  });

  it("rejects a duplicate phone", async () => {
    await createUser({ phone: "0901112222" });
    await expect(createStaff(db, owner, { name: "X", phone: "0901112222", password: "matkhau123" })).rejects.toThrow(
      new UserRuleError("Số điện thoại đã được dùng"),
    );
  });

  it("rejects an invalid phone", async () => {
    await expect(createStaff(db, owner, { name: "X", phone: "123", password: "matkhau123" })).rejects.toThrow(
      new UserRuleError("Số điện thoại không hợp lệ"),
    );
  });

  it("rejects a 7-character password", async () => {
    await expect(createStaff(db, owner, { name: "X", phone: "0901112222", password: "1234567" })).rejects.toThrow(
      new UserRuleError("Mật khẩu tối thiểu 8 ký tự"),
    );
  });

  it("staff cannot create accounts", async () => {
    const staff = await createUser({ role: "STAFF" });
    await expect(createStaff(db, staff, { name: "X", phone: "0901112222", password: "matkhau123" })).rejects.toThrow(
      ForbiddenError,
    );
  });

  it("concurrent creates with the same phone: one succeeds, the other gets a rule error (not a 500)", async () => {
    const input = { name: "X", phone: "0901112222", password: "matkhau123" };
    const results = await Promise.allSettled([createStaff(db, owner, input), createStaff(db, owner, input)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toEqual(new UserRuleError("Số điện thoại đã được dùng"));
  });

  it("rejects an over-long password", async () => {
    await expect(createStaff(db, owner, { name: "X", phone: "0901112222", password: "a".repeat(129) })).rejects.toThrow(
      new UserRuleError("Mật khẩu tối đa 128 ký tự"),
    );
  });

  it("rejects an empty name", async () => {
    await expect(createStaff(db, owner, { name: "  ", phone: "0901112222", password: "matkhau123" })).rejects.toThrow(
      new UserRuleError("Vui lòng nhập tên"),
    );
  });
});

describe("setUserActive", () => {
  it("deactivating revokes every session of that user", async () => {
    const staff = await createUser({ role: "STAFF" });
    const { token } = await createSession(db, staff.id);
    await setUserActive(db, owner, staff.id, false);
    expect(await db.session.count({ where: { userId: staff.id } })).toBe(0);
    expect(await validateSession(db, token)).toBeNull();
    await setUserActive(db, owner, staff.id, true);
    expect((await db.user.findUniqueOrThrow({ where: { id: staff.id } })).active).toBe(true);
  });

  it("an owner cannot deactivate themselves", async () => {
    await expect(setUserActive(db, owner, owner.id, false)).rejects.toThrow(
      new UserRuleError("Không thể tự khóa tài khoản của mình"),
    );
  });

  it("an owner cannot deactivate another owner", async () => {
    const other = await createUser({ role: "OWNER" });
    await expect(setUserActive(db, owner, other.id, false)).rejects.toThrow(
      new UserRuleError("Không thể khóa tài khoản chủ cửa hàng"),
    );
    expect((await db.user.findUniqueOrThrow({ where: { id: other.id } })).active).toBe(true);
  });

  it("unknown user id is a rule error, not a 500", async () => {
    await expect(setUserActive(db, owner, "khong-co", false)).rejects.toThrow(new UserRuleError("Không tìm thấy tài khoản"));
  });
});

describe("changePassword", () => {
  it("revokes old sessions and the new password works", async () => {
    const staff = await createUser({ role: "STAFF", phone: "0912345678", password: "cu-matkhau" });
    const { token } = await createSession(db, staff.id);
    await changePassword(db, owner, staff.id, "moi-matkhau");
    expect(await validateSession(db, token)).toBeNull();
    expect((await authenticate(db, "0912345678", "moi-matkhau")).ok).toBe(true);
  });

  it("enforces the minimum length", async () => {
    const staff = await createUser();
    await expect(changePassword(db, owner, staff.id, "ngan")).rejects.toThrow(new UserRuleError("Mật khẩu tối thiểu 8 ký tự"));
  });
});

describe("changePassword rules", () => {
  it("an owner may change their own password", async () => {
    await changePassword(db, owner, owner.id, "matkhau-moi-1");
    expect((await authenticate(db, owner.phone, "matkhau-moi-1")).ok).toBe(true);
  });

  it("an owner cannot change another owner's password", async () => {
    const other = await createUser({ role: "OWNER" });
    await expect(changePassword(db, owner, other.id, "matkhau-moi-1")).rejects.toThrow(
      new UserRuleError("Không thể đổi mật khẩu của chủ cửa hàng khác"),
    );
  });
});

describe("resetPasswordByPhone (script)", () => {
  it("sets the password, revokes sessions and clears the login lockout", async () => {
    const { token } = await createSession(db, owner.id);
    for (let i = 0; i < 5; i++) await authenticate(db, owner.phone, "sai-mat-khau");
    expect((await authenticate(db, owner.phone, "doimatkhau")).ok).toBe(false); // đang bị khóa

    const r = await resetPasswordByPhone(db, "+84 909 999 999", "mat-khau-moi-123");
    expect(r).toEqual({ name: owner.name, active: true });
    expect(await validateSession(db, token)).toBeNull();
    expect((await authenticate(db, owner.phone, "mat-khau-moi-123")).ok).toBe(true);
  });

  it("rejects unknown phones and short passwords", async () => {
    await expect(resetPasswordByPhone(db, "0911111111", "mat-khau-moi-123")).rejects.toThrow(UserRuleError);
    await expect(resetPasswordByPhone(db, owner.phone, "ngan")).rejects.toThrow(UserRuleError);
  });
});

describe("listUsers", () => {
  it("lists owners first, then by name, with active flag", async () => {
    await db.user.delete({ where: { id: owner.id } });
    await createUser({ role: "STAFF", name: "B nhân viên" });
    await createUser({ role: "OWNER", name: "Chủ" });
    await createUser({ role: "STAFF", name: "A nhân viên", active: false });
    const rows = await listUsers(db);
    expect(rows.map((r) => [r.name, r.role, r.active])).toEqual([
      ["Chủ", "OWNER", true],
      ["A nhân viên", "STAFF", false],
      ["B nhân viên", "STAFF", true],
    ]);
    expect(rows[0]).not.toHaveProperty("passwordHash");
  });
});
