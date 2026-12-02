// Giữ dữ liệu người dùng đã nhập khi Server Action trả lỗi.
// React 19 reset mọi ô nhập không kiểm soát sau khi action chạy xong — kể cả khi action trả { error } — nên
// action trả lại các giá trị đã gửi, và form dùng chúng làm defaultValue / defaultChecked: lần reset đó đưa ô
// nhập về đúng giá trị vừa gõ thay vì để trống.

export type FormValues = Record<string, string | string[]>;

/** Không bao giờ gửi ngược lại trình duyệt: mật khẩu và file. */
const NEVER_ECHO = /password|matkhau/i;

/** Giá trị dạng chữ của form; khóa lặp lại (checkbox nhiều lựa chọn) thành mảng. */
export function formValues(fd: FormData): FormValues {
  const out: FormValues = {};
  for (const [key, value] of fd.entries()) {
    if (typeof value !== "string" || NEVER_ECHO.test(key) || key.startsWith("$ACTION")) continue;
    const prev = out[key];
    out[key] = prev === undefined ? value : Array.isArray(prev) ? [...prev, value] : [prev, value];
  }
  return out;
}

/** Giá trị đơn để làm defaultValue (mảng → phần tử đầu). */
export function valueOf(values: FormValues | undefined, key: string): string | undefined {
  const v = values?.[key];
  return Array.isArray(v) ? v[0] : v;
}

/** Checkbox đã được tick lần gửi trước? */
export function checkedOf(values: FormValues | undefined, key: string, on = "on"): boolean | undefined {
  if (!values) return undefined;
  const v = values[key];
  return Array.isArray(v) ? v.includes(on) : v === on;
}

/** Mọi giá trị của một khóa lặp lại (vd. linh kiện đã thay). */
export function listOf(values: FormValues | undefined, key: string): string[] {
  const v = values?.[key];
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
}
