// Đọc số trang từ URL. Giá trị sai ("abc", "-3", "1e400" → Infinity, số thực) đều về trang 1,
// và có trần để `skip` gửi xuống DB luôn là số nguyên hữu hạn (Infinity làm Prisma lỗi → 500).
export const MAX_PAGE = 10_000;

export function parsePageParam(raw: string | undefined): number {
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 1 ? Math.min(n, MAX_PAGE) : 1;
}
