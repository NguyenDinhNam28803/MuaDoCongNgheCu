// Chạy một lần khi server khởi động (Next.js instrumentation).
import type { Instrumentation } from "next";

export async function register() {
  // Mẫu theo tài liệu Next.js: điều kiện NEXT_RUNTIME được thay hằng lúc build → bundle Edge không chứa process.exit.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { checkEnvOnStartup } = await import("./instrumentation-node");
    checkEnvOnStartup();
  }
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
