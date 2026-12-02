// Ảnh máy cho thẻ chia sẻ (opengraph-image). Ảnh trong kho là WebP — bộ vẽ của next/og (satori) không đọc WebP,
// nên tải về rồi chuyển sang PNG vuông bằng sharp. Có giới hạn thời gian/dung lượng: ảnh chia sẻ là phụ, lỗi thì
// trả null để thẻ vẫn vẽ được (không ảnh), không làm hỏng trang.
import sharp from "sharp";

const MAX_BYTES = 5 * 1024 * 1024;

export async function photoAsPngDataUrl(
  url: string,
  size: number,
  deps: { fetch?: typeof fetch; timeoutMs?: number } = {},
): Promise<string | null> {
  const doFetch = deps.fetch ?? fetch;
  try {
    const res = await doFetch(url, { signal: AbortSignal.timeout(deps.timeoutMs ?? 4000) });
    if (!res.ok) return null;
    const declared = Number(res.headers.get("content-length") ?? 0);
    if (declared > MAX_BYTES) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) return null;
    const png = await sharp(buf).resize(size, size, { fit: "cover" }).png().toBuffer();
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch {
    return null;
  }
}
