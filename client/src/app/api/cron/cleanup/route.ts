// Dọn dẹp định kỳ: thả máy hết hạn giữ, hủy đơn quá hạn, xóa phiên/nhật ký cũ. Lịch gọi: vercel.json (mỗi 15 phút).
import { isAuthorizedCron } from "@/lib/cron-auth";
import { prisma } from "@/server/db";
import { runCleanup } from "@/server/maintenance/cleanup";
import { revalidateTag } from "next/cache";

export async function GET(request: Request): Promise<Response> {
  if (!isAuthorizedCron(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const result = await runCleanup(prisma);
  // Máy vừa được thả phải hiện lại "đang bán" trên website.
  if (result.releasedDevices > 0 || result.expiredOrders > 0) revalidateTag("devices", { expire: 0 });
  return Response.json({ ok: true, ...result });
}
