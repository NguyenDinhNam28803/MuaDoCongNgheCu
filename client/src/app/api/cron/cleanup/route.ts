// Dọn dẹp định kỳ: thả máy hết hạn giữ, hủy đơn quá hạn, xóa phiên/nhật ký cũ. Lịch gọi: vercel.json — gói Hobby
// chỉ cho chạy 1 lần/ngày (03:00 giờ VN). Không sao về đúng đắn: hết hạn giữ được xử lý "lười" ngay lúc bán/đặt;
// chỉ là đơn quá hạn còn hiện "Chờ xác nhận" trong admin tới lần chạy kế tiếp. Gói trả phí: đổi lịch thành */15.
import { isAuthorizedCron } from "@/lib/cron-auth";
import { prisma } from "@/server/db";
import { runCleanup } from "@/server/maintenance/cleanup";
import { s3PhotoStore } from "@/server/storage/s3";
import { revalidateTag } from "next/cache";

export async function GET(request: Request): Promise<Response> {
  if (!isAuthorizedCron(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  // Kho ảnh chưa cấu hình (dev không chạy SeaweedFS) → bỏ qua hai bước xóa ảnh, phần còn lại vẫn chạy.
  const store = process.env.S3_ENDPOINT ? s3PhotoStore() : undefined;
  const result = await runCleanup(prisma, new Date(), { store });
  // Máy vừa được thả phải hiện lại "đang bán" trên website.
  if (result.releasedDevices > 0 || result.expiredOrders > 0) revalidateTag("devices", { expire: 0 });
  return Response.json({ ok: true, ...result });
}
