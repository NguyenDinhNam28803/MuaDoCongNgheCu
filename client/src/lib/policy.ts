/** Số ngày đầu tiên nhắc trong đoạn chính sách ("… trong 7 ngày …" → 7); null nếu không có. */
export function daysIn(text: string): number | null {
  const m = /(\d+)\s*ngày/i.exec(text);
  return m ? Number(m[1]) : null;
}
