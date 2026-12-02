// Thẻ ảnh khi chia sẻ link máy lên Facebook/Zalo/Messenger: ảnh thật + tên + tình trạng + pin + giá + tên shop.
// Ảnh 1200×630 (chuẩn og:image). Font Be Vietnam Pro (OFL, assets/fonts) để chữ có dấu hiện đúng.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { formatVnd } from "@/lib/money";
import { conditionLabel, shareTitle } from "@/lib/share";
import { deviceDetail, shopInfo } from "@/lib/shop-data";
import { parseDeviceParam } from "@/server/shop/queries";
import { photoAsPngDataUrl } from "@/server/shop/og-photo";

export const alt = "Ảnh thật và giá của máy";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Font không có glyph "₫" (U+20AB) → satori sẽ tải font từ mạng lúc vẽ (và lỗi nếu chặn mạng). Dùng chữ "đ".
const priceText = (v: bigint) => formatVnd(v).replace("₫", "đ");

const font = (file: string) => readFile(join(process.cwd(), "assets/fonts", file));

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const [d, shop] = await Promise.all([deviceDetail(parseDeviceParam((await params).slug)), shopInfo()]);
  const [latin400, viet400, latin700, viet700] = await Promise.all([
    font("be-vietnam-pro-latin-400-normal.woff"),
    font("be-vietnam-pro-vietnamese-400-normal.woff"),
    font("be-vietnam-pro-latin-700-normal.woff"),
    font("be-vietnam-pro-vietnamese-700-normal.woff"),
  ]);
  const photo = d?.photos[0] ? await photoAsPngDataUrl(d.photos[0], size.height) : null;

  const badge = d ? conditionLabel(d) : "";
  const status = d?.status === "sold" ? "Đã bán" : d?.status === "reserved" ? "Đang có khách giữ" : null;

  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: "#f6f5f0", fontFamily: "Be Vietnam Pro", color: "#141414" }}>
        {photo ? (
          <img src={photo} width={630} height={630} alt="" style={{ objectFit: "cover" }} />
        ) : (
          <div style={{ display: "flex", width: 630, height: 630, alignItems: "center", justifyContent: "center", background: "#e4e2da", fontSize: 40, color: "#6b6b6b" }}>
            Ảnh thật tại cửa hàng
          </div>
        )}
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1, padding: "56px 52px" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div style={{ display: "flex", fontSize: 30, fontWeight: 700, letterSpacing: 2, color: "#0b7a5a" }}>{shop.name.toUpperCase()}</div>
            <div style={{ display: "flex", fontSize: 54, fontWeight: 700, lineHeight: 1.1 }}>{d ? shareTitle(d) : "Không tìm thấy máy"}</div>
            {d && (
              <div style={{ display: "flex", gap: 12, fontSize: 28 }}>
                <span style={{ background: "#141414", color: "#fff", padding: "6px 18px", borderRadius: 999 }}>{badge}</span>
                {d.condition === "USED" && d.batteryPct !== null && (
                  <span style={{ background: "#e4e2da", padding: "6px 18px", borderRadius: 999 }}>Pin {d.batteryPct}%</span>
                )}
              </div>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {status && <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: "#b45309" }}>{status}</div>}
            {d?.listPrice != null && <div style={{ display: "flex", fontSize: 64, fontWeight: 700, color: "#0b7a5a" }}>{priceText(d.listPrice)}</div>}
            <div style={{ display: "flex", fontSize: 24, color: "#6b6b6b" }}>Ảnh thật · Báo cáo kiểm định chi tiết</div>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Be Vietnam Pro", data: latin400, weight: 400, style: "normal" },
        { name: "Be Vietnam Pro", data: viet400, weight: 400, style: "normal" },
        { name: "Be Vietnam Pro", data: latin700, weight: 700, style: "normal" },
        { name: "Be Vietnam Pro", data: viet700, weight: 700, style: "normal" },
      ],
    },
  );
}
