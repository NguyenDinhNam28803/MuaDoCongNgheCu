// Phần chỉ chạy trên Node.js runtime (process.exit không có trên Edge). Được nạp động từ instrumentation.ts.
import { checkEnv } from "./server/env";

export function checkEnvOnStartup() {
  const production = process.env.NODE_ENV === "production";
  const { errors, warnings } = checkEnv(process.env, production);
  for (const w of warnings) console.warn(JSON.stringify({ level: "warn", msg: w, source: "env" }));
  if (errors.length === 0) return;
  const message = `Cấu hình môi trường sai: ${errors.join("; ")}`;
  // Production: dừng hẳn (fail-fast) để nền tảng deploy báo lỗi ngay. Next.js chỉ ghi log khi register() ném lỗi
  // rồi vẫn phục vụ request, nên phải tự thoát tiến trình. Dev: chỉ cảnh báo.
  if (production) {
    console.error(JSON.stringify({ level: "fatal", msg: message, source: "env" }));
    process.exit(1);
  }
  console.warn(JSON.stringify({ level: "warn", msg: message, source: "env" }));
}
