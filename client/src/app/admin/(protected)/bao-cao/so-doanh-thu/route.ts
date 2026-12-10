// Xuất sổ doanh thu CSV (chỉ Chủ). Route handler không đi qua layout quản trị → tự kiểm tra phiên + quyền.
import { getCurrentUser } from "@/lib/auth/dal";
import { toCsv } from "@/lib/csv";
import { CHANNEL_LABEL, PAYMENT_METHOD_LABEL, formatDateTime } from "@/lib/order-labels";
import { prisma } from "@/server/db";
import { can } from "@/server/auth/permissions";
import { revenueLedger } from "@/server/reports/queries";

// Giữ nguyên bộ cột (mẫu chờ kế toán xác nhận). Máy khách trả là một dòng ÂM ở ngày trả: Kênh "Trả hàng", SL −1,
// đơn giá dương, thành tiền âm, cùng mã đơn gốc — cột ngày khi đó là ngày trả.
const RETURN_LABEL = "Trả hàng";
const HEADER = ["Ngày hoàn tất", "Mã đơn", "Kênh", "Hàng", "IMEI/Serial", "SL", "Đơn giá", "Thành tiền", "Thanh toán", "Khách"];

export async function GET(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "report.viewProfit")) return new Response("Not found", { status: 404 });
  const sp = new URL(request.url).searchParams;
  const from = sp.get("tu") ?? "";
  const to = sp.get("den") ?? from;
  const rows = await revenueLedger(prisma, user, from, to);
  if (!rows) return new Response("Khoảng tháng không hợp lệ (tối đa 24 tháng)", { status: 400 });

  const csv = toCsv(
    HEADER,
    rows.map((r) => [
      formatDateTime(r.date),
      r.code,
      r.kind === "return" ? RETURN_LABEL : CHANNEL_LABEL[r.channel],
      r.item,
      r.identifier,
      r.quantity,
      r.unitPrice,
      r.amount,
      PAYMENT_METHOD_LABEL[r.paymentMethod],
      r.customerName,
    ]),
  );
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="so-doanh-thu-${from}${to !== from ? `_${to}` : ""}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
