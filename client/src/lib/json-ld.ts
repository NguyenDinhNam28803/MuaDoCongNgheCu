// Chuỗi JSON an toàn để nhúng vào <script type="application/ld+json">.
// JSON.stringify không escape "<", nên tên sản phẩm chứa "</script>" (do admin nhập) sẽ đóng thẻ script
// sớm và phần còn lại chạy như HTML → XSS. Escape "<" và các ký tự ngắt dòng U+2028/2029.
const LINE_SEPARATOR = String.fromCharCode(0x2028);
const PARAGRAPH_SEPARATOR = String.fromCharCode(0x2029);

export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll("<", "\\u003c")
    .replaceAll(LINE_SEPARATOR, "\\u2028")
    .replaceAll(PARAGRAPH_SEPARATOR, "\\u2029");
}
