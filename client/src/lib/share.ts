// Nội dung khi chia sẻ một máy lên Facebook/Zalo (Web Share API hoặc link chia sẻ).
// Thuần, không phụ thuộc trình duyệt → test được và dùng chung cho ảnh OG.
import { formatVnd } from "./money";

type ShareDevice = {
  productName: string;
  variantLabel: string;
  condition: "NEW" | "USED";
  grade: "A" | "B" | "C" | null;
  isRefurbished: boolean;
  batteryPct: number | null;
  listPrice: bigint | null;
};

/** "Cũ · Hạng A", "Mới", "Cũ · Hạng B · Đã tân trang" */
export function conditionLabel(d: Pick<ShareDevice, "condition" | "grade" | "isRefurbished">): string {
  if (d.condition === "NEW") return "Mới";
  return ["Cũ", d.grade ? `Hạng ${d.grade}` : null, d.isRefurbished ? "Đã tân trang" : null].filter(Boolean).join(" · ");
}

export function shareTitle(d: ShareDevice): string {
  return `${d.productName} ${d.variantLabel}`.trim();
}

/** Một dòng ngắn: tên máy, tình trạng, pin, giá — đủ để người nhận quyết định có bấm vào hay không. */
export function shareText(d: ShareDevice, shopName: string): string {
  const parts = [shareTitle(d), conditionLabel(d)];
  if (d.condition === "USED" && d.batteryPct !== null) parts.push(`Pin ${d.batteryPct}%`);
  if (d.listPrice !== null) parts.push(formatVnd(d.listPrice));
  return `${parts.join(" · ")} — ảnh thật, có báo cáo kiểm định tại ${shopName}`;
}

/** Link chia sẻ Facebook (dự phòng khi trình duyệt không có Web Share API, vd. máy tính). */
export function facebookShareUrl(url: string): string {
  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
}
