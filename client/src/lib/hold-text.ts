/** Thời gian giữ máy cho khách đọc: 120 → "2 giờ", 90 → "1 giờ 30 phút", 45 → "45 phút". */
export function holdText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} phút`;
  return m === 0 ? `${h} giờ` : `${h} giờ ${m} phút`;
}
