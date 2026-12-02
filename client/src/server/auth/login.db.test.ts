import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createUser, resetDb, testDb as db } from "../../../test/db";
import { authenticate } from "./login";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

const PHONE = "0900000000";
const MIN = 60_000;

async function failTimes(n: number, now: Date) {
  for (let i = 0; i < n; i++) await authenticate(db, PHONE, "sai-mat-khau", now);
}

describe("authenticate", () => {
  it("accepts a correctly formatted variant of the phone", async () => {
    await createUser({ phone: PHONE, password: "doimatkhau" });
    const r = await authenticate(db, "+84 900 000 000", "doimatkhau");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.user.phone).toBe(PHONE);
  });

  it("returns invalid for a wrong password and for an unknown phone", async () => {
    await createUser({ phone: PHONE });
    expect(await authenticate(db, PHONE, "sai")).toEqual({ ok: false, reason: "invalid" });
    expect(await authenticate(db, "0911111111", "doimatkhau")).toEqual({ ok: false, reason: "invalid" });
  });

  it("locks after 5 failures within 15 minutes even with the right password", async () => {
    await createUser({ phone: PHONE, password: "doimatkhau" });
    const now = new Date("2026-11-14T08:00:00Z");
    await failTimes(5, now);
    expect(await authenticate(db, PHONE, "doimatkhau", new Date(now.getTime() + MIN))).toEqual({
      ok: false,
      reason: "locked",
    });
  });

  it("unlocks after the window passes", async () => {
    await createUser({ phone: PHONE, password: "doimatkhau" });
    const now = new Date("2026-11-14T08:00:00Z");
    await failTimes(5, now);
    const r = await authenticate(db, PHONE, "doimatkhau", new Date(now.getTime() + 16 * MIN));
    expect(r.ok).toBe(true);
  });

  it("failures from one IP do not lock the owner out on another IP", async () => {
    await createUser({ phone: PHONE, password: "doimatkhau" });
    const now = new Date("2026-11-14T08:00:00Z");
    for (let i = 0; i < 5; i++) await authenticate(db, PHONE, "sai", now, "203.0.113.9");
    const later = new Date(now.getTime() + MIN);
    expect(await authenticate(db, PHONE, "doimatkhau", later, "203.0.113.9")).toEqual({ ok: false, reason: "locked" });
    expect((await authenticate(db, PHONE, "doimatkhau", later, "198.51.100.7")).ok).toBe(true);
  });

  it("hammering from an already-locked IP does not push the phone into the global lock", async () => {
    await createUser({ phone: PHONE, password: "doimatkhau" });
    const now = new Date("2026-11-14T08:00:00Z");
    for (let i = 0; i < 100; i++) await authenticate(db, PHONE, "sai", now, "203.0.113.9");
    expect(await db.loginAttempt.count()).toBe(5);
    expect((await authenticate(db, PHONE, "doimatkhau", new Date(now.getTime() + MIN), "198.51.100.7")).ok).toBe(true);
  });

  it("locks the phone everywhere after 30 failures spread across IPs", async () => {
    await createUser({ phone: PHONE, password: "doimatkhau" });
    const now = new Date("2026-11-14T08:00:00Z");
    for (let i = 0; i < 30; i++) await authenticate(db, PHONE, "sai", now, `203.0.113.${i}`);
    expect(await authenticate(db, PHONE, "doimatkhau", new Date(now.getTime() + MIN), "198.51.100.7")).toEqual({
      ok: false,
      reason: "locked",
    });
  });

  it("unknown phones still pay the scrypt cost (no timing oracle for existing accounts)", async () => {
    await createUser({ phone: PHONE, password: "doimatkhau" });
    const time = async (phone: string) => {
      const t = performance.now();
      for (let i = 0; i < 3; i++) await authenticate(db, phone, "sai-mat-khau");
      return performance.now() - t;
    };
    await time("0911111111"); // làm nóng hash giả
    const known = await time(PHONE);
    const unknown = await time("0911111111");
    expect(unknown).toBeGreaterThan(known * 0.4);
  });

  it("over-long passwords are rejected without hashing them", async () => {
    await createUser({ phone: PHONE, password: "doimatkhau" });
    expect(await authenticate(db, PHONE, "x".repeat(10_000))).toEqual({ ok: false, reason: "invalid" });
  });

  it("rejects a deactivated user with the right password", async () => {
    await createUser({ phone: PHONE, password: "doimatkhau", active: false });
    expect(await authenticate(db, PHONE, "doimatkhau")).toEqual({ ok: false, reason: "invalid" });
  });

  it("records exactly one attempt per call", async () => {
    await createUser({ phone: PHONE, password: "doimatkhau" });
    await authenticate(db, PHONE, "sai");
    await authenticate(db, PHONE, "doimatkhau");
    const attempts = await db.loginAttempt.findMany({ orderBy: { createdAt: "asc" } });
    expect(attempts.map((a) => [a.phone, a.success])).toEqual([
      [PHONE, false],
      [PHONE, true],
    ]);
  });
});
