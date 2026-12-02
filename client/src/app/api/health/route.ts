// Kiểm tra sống cho nền tảng/uptime monitor: server chạy + DB trả lời. Không lộ chi tiết lỗi hay phiên bản.
import { connection } from "next/server";
import { prisma } from "@/server/db";

export async function GET(): Promise<Response> {
  await connection();
  const headers = { "Cache-Control": "no-store" };
  try {
    await prisma.$queryRaw`SELECT 1`;
    return Response.json({ ok: true }, { headers });
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "health: database unreachable", name: (e as Error).name }));
    return Response.json({ ok: false }, { status: 503, headers });
  }
}
