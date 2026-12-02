// Đặt lại mật khẩu khi chủ shop quên: pnpm user:reset-password <sđt>
// Mật khẩu mới được hỏi khi chạy (ẩn ký tự) hoặc đọc từ stdin khi chạy qua pipe —
// không nhận qua tham số dòng lệnh vì sẽ lộ trong lịch sử shell và danh sách tiến trình (ps).
import "dotenv/config";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { createPrismaClient } from "../src/server/db";
import { UserRuleError, resetPasswordByPhone } from "../src/server/users/service";

async function readPassword(prompt: string): Promise<string> {
  if (!process.stdin.isTTY) {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks).toString("utf8").split(/\r?\n/)[0] ?? "";
  }
  process.stdout.write(prompt);
  const muted = new Writable({ write: (_chunk, _enc, done) => done() });
  const rl = createInterface({ input: process.stdin, output: muted, terminal: true });
  const answer = await new Promise<string>((resolve) => rl.question("", resolve));
  rl.close();
  process.stdout.write("\n");
  return answer;
}

async function main(): Promise<number> {
  const [phoneArg, extra] = process.argv.slice(2);
  if (!phoneArg || extra) {
    console.error("Cách dùng: pnpm user:reset-password <số-điện-thoại>   (mật khẩu mới được hỏi sau)");
    return 1;
  }
  const password = await readPassword("Mật khẩu mới: ");

  const db = createPrismaClient();
  try {
    const user = await resetPasswordByPhone(db, phoneArg, password);
    console.log(`Đã đặt lại mật khẩu cho ${user.name}; đã gỡ khóa đăng nhập sai.`);
    if (!user.active) console.warn("Lưu ý: tài khoản này đang bị khóa (không hoạt động), vẫn chưa đăng nhập được.");
    return 0;
  } catch (e) {
    if (e instanceof UserRuleError) {
      console.error(e.message);
      return 1;
    }
    throw e;
  } finally {
    await db.$disconnect();
  }
}

main().then((code) => {
  process.exitCode = code;
});
