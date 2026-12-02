// Xuất CSV cho Excel tiếng Việt: UTF-8 có BOM (Excel mới nhận đúng dấu), dòng CRLF, ô được bọc nháy khi cần.
// Chống "CSV injection": ô chữ bắt đầu bằng = + - @ (hoặc tab/CR) bị Excel hiểu là công thức → thêm dấu ' phía trước.
// Tên khách/ghi chú do người ngoài nhập (đơn online) nên đây là rủi ro thật, không phải lý thuyết.

export type CsvCell = string | number | bigint | null | undefined;

const BOM = "﻿";

function cell(v: CsvCell): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number" || typeof v === "bigint") return v.toString();
  let s = v;
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: CsvCell[][]): string {
  return BOM + [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
