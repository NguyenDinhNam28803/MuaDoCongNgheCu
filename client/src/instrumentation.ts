// Chạy một lần khi server khởi động (Next.js instrumentation).
import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { checkEnv } = await import("./server/env");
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

/**
 * Lỗi chưa bắt ở server → một dòng JSON (đọc được trong log của Vercel/nền tảng, lọc theo digest mà trang lỗi
 * hiển thị cho người dùng). Không ghi body/cookie/header của request: có thể chứa SĐT, phiên đăng nhập.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const err = error as Error & { digest?: string };
  console.error(
    JSON.stringify({
      level: "error",
      msg: err.message,
      name: err.name,
      digest: err.digest,
      method: request.method,
      path: request.path.split("?")[0],
      routePath: context.routePath,
      routeType: context.routeType,
      stack: err.stack?.split("\n").slice(0, 6).join("\n"),
    }),
  );
};
