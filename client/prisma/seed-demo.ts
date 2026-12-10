// Dữ liệu MẪU cho môi trường dev / demo: máy ở mọi trạng thái, báo cáo kiểm định có ảnh, đơn tại quầy + online,
// trả máy, phụ kiện có tồn — để người mới chạy lên là thấy ngay website có hàng, admin có việc, báo cáo có số.
//
// Chạy:  pnpm db:seed && pnpm db:seed:demo   (cần Postgres + kho ảnh: pnpm db:up && pnpm storage:init)
//
// Nguyên tắc:
// - Đi qua đúng các service nghiệp vụ (intakeDevices, submitInspection, counterSale, createOnlineOrder…), không ghi
//   thẳng vào bảng → dữ liệu mẫu luôn thỏa mọi ràng buộc (máy trạng thái, cổng kiểm định, vòng đời, bảo hành).
// - Lịch sử trải ~2,5 tháng (truyền `now` vào service) để trang Báo cáo có số nhiều tháng.
// - Ảnh là hình vẽ sinh bằng sharp, ghi rõ "ẢNH MẪU" — không phải ảnh máy thật, không phải giấy tờ thật.
// - Chỉ chạy MỘT lần (đánh dấu trong ShopSetting). Muốn làm lại: pnpm exec prisma migrate reset (xóa sạch DB dev).
// - Từ chối chạy khi NODE_ENV=production.
import "dotenv/config";
import sharp from "sharp";
import { createPrismaClient } from "../src/server/db";
import type { SessionUser } from "../src/server/auth/session";
import { receiveAccessoryLot } from "../src/server/catalog/lots";
import { checklistFor } from "../src/server/inspection/templates";
import { finishRefurbish, startInspection, submitInspection, type InspectionInput } from "../src/server/inspection/service";
import { intakeDevices, type IntakeDeviceInput } from "../src/server/inventory/intake";
import { cancelOrder, confirmOrder, counterSale, createOnlineOrder, markPaid, returnDevice } from "../src/server/orders/service";
import { createUploadUrl } from "../src/server/storage/s3";
import type { PhotoKind } from "../src/server/storage/keys";
import { createStaff } from "../src/server/users/service";
import { THUMB_WIDTH } from "../src/lib/photo-sizes";
import type { Grade, ProductCategory } from "../src/generated/prisma/enums";

const db = createPrismaClient();
const MARKER_KEY = "demo.seededAt";
const NOW = new Date();
const DAY = 86_400_000;
/** n ngày trước, lệch thêm h giờ để các bước trong cùng ngày có thứ tự. */
const ago = (days: number, hours = 0) => new Date(NOW.getTime() - days * DAY + hours * 3_600_000);
const M = (millions: number) => BigInt(Math.round(millions * 1_000_000));

// ── Ảnh mẫu ──────────────────────────────────────────────────────────────────────────────────────────────────
const PALETTE = ["#1f6f5c", "#2f4b7c", "#7a4b2a", "#5b3a7a", "#30373f", "#8a2f3c"];
const ANGLES = ["MAT TRUOC", "MAT SAU", "CANH BEN", "MAN HINH"];

function deviceSvg(label: string, angle: string, color: string, size: number) {
  // Chữ không dấu: không phụ thuộc phông tiếng Việt trên máy chạy seed.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1000 1000">
  <rect width="1000" height="1000" fill="#eef1f4"/>
  <rect x="330" y="120" width="340" height="680" rx="56" fill="${color}"/>
  <rect x="352" y="150" width="296" height="600" rx="36" fill="${angle === "MAT SAU" ? color : "#0f1418"}" opacity="0.92"/>
  ${angle === "MAT SAU" ? `<circle cx="420" cy="220" r="38" fill="#0f1418"/><circle cx="500" cy="220" r="38" fill="#0f1418"/>` : ""}
  <text x="500" y="870" font-family="sans-serif" font-size="46" font-weight="700" text-anchor="middle" fill="#1b232b">${label}</text>
  <text x="500" y="930" font-family="sans-serif" font-size="30" text-anchor="middle" fill="#5b6672">ANH MAU · ${angle}</text>
</svg>`;
}

function idDocSvg(name: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="760" viewBox="0 0 1200 760">
  <rect width="1200" height="760" rx="40" fill="#e9eef3"/>
  <rect x="60" y="60" width="300" height="380" rx="20" fill="#c9d2db"/>
  <text x="420" y="140" font-family="sans-serif" font-size="56" font-weight="700" fill="#1b232b">GIAY TO MAU</text>
  <text x="420" y="220" font-family="sans-serif" font-size="40" fill="#3a4550">${name}</text>
  <text x="420" y="300" font-family="sans-serif" font-size="32" fill="#8a2f3c">KHONG PHAI GIAY TO THAT</text>
</svg>`;
}

async function put(url: string, body: Buffer) {
  const res = await fetch(url, { method: "PUT", body: new Uint8Array(body), headers: { "Content-Type": "image/webp" } });
  if (!res.ok) throw new Error(`Tải ảnh mẫu lên kho thất bại (${res.status})`);
}

/** Tải một ảnh (kèm bản thu nhỏ với ảnh máy) qua presigned URL — đúng đường trình duyệt dùng. */
async function upload(kind: PhotoKind, svg: string, now: Date): Promise<string> {
  const full = await sharp(Buffer.from(svg)).webp({ quality: 80 }).toBuffer();
  if (kind === "id-doc") {
    const { key, url } = await createUploadUrl(kind, "image/webp", full.length, now);
    await put(url, full);
    return key;
  }
  const thumb = await sharp(full).resize(THUMB_WIDTH).webp({ quality: 75 }).toBuffer();
  const { key, url, thumbUrl } = await createUploadUrl(kind, "image/webp", full.length, now, thumb.length);
  await Promise.all([put(url, full), put(thumbUrl!, thumb)]);
  return key;
}

async function devicePhotos(label: string, count: number, colorIndex: number, now: Date) {
  const color = PALETTE[colorIndex % PALETTE.length];
  const keys: string[] = [];
  for (let i = 0; i < count; i++) keys.push(await upload("device", deviceSvg(label, ANGLES[i % 4], color, 1000), now));
  return keys;
}

// ── IMEI hợp lệ (Luhn) có tiền tố riêng cho dữ liệu mẫu ─────────────────────────────────────────────────────────
function imei(n: number): string {
  const body = `35999900${String(n).padStart(6, "0")}`; // 14 số
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    let d = Number(body[i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return body + ((10 - (sum % 10)) % 10);
}

// ── Kịch bản ─────────────────────────────────────────────────────────────────────────────────────────────────
type Plan = {
  sku: string;
  label: string;
  condition?: "USED" | "NEW";
  cost: number;
  list?: number;
  grade?: Grade;
  battery?: number;
  region?: string;
};

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Không chạy dữ liệu mẫu trên production");
  if (await db.shopSetting.findUnique({ where: { key: MARKER_KEY } })) {
    console.log("Dữ liệu mẫu đã có (chạy một lần). Muốn làm lại: pnpm exec prisma migrate reset");
    return;
  }

  const ownerRow = await db.user.findFirst({ where: { role: "OWNER", active: true }, orderBy: { createdAt: "asc" } });
  if (!ownerRow) throw new Error("Chưa có tài khoản chủ shop: chạy pnpm db:seed trước");
  const owner: SessionUser = { id: ownerRow.id, name: ownerRow.name, phone: ownerRow.phone, role: "OWNER" };

  const staffRow = await db.user.findUnique({ where: { phone: "0911111111" } });
  const staff: SessionUser = staffRow
    ? { id: staffRow.id, name: staffRow.name, phone: staffRow.phone, role: staffRow.role }
    : await createStaff(db, owner, { name: "Nhân viên Lan", phone: "0911111111", password: "doimatkhau" });

  // Kho ảnh phải chạy được trước khi ghi gì vào DB (tránh dữ liệu mẫu dở dang).
  try {
    await upload("device", deviceSvg("KIEM TRA", "MAT TRUOC", PALETTE[0], 200), NOW);
  } catch (e) {
    throw new Error(`Không tải được ảnh lên kho (${(e as Error).message}). Chạy: pnpm db:up && pnpm storage:init`);
  }

  const variants = await db.productVariant.findMany({ include: { product: { select: { category: true } } } });
  const bySku = new Map(variants.map((v) => [v.sku, v]));
  const variant = (sku: string) => {
    const v = bySku.get(sku);
    if (!v) throw new Error(`Thiếu biến thể ${sku}: chạy pnpm db:seed trước`);
    return v;
  };

  let imeiSeq = 0;
  let colorSeq = 0;
  const deviceInput = (p: Plan): IntakeDeviceInput => ({
    variantId: variant(p.sku).id,
    imei: imei(++imeiSeq),
    condition: p.condition ?? "USED",
    costPrice: M(p.cost),
    regionCode: p.region ?? "VN/A",
  });

  async function intake(
    at: Date,
    plans: Plan[],
    source: { seller?: { name: string; phone: string }; wholesale?: string; newStock?: string },
  ): Promise<string[]> {
    const seller = source.seller && {
      ...source.seller,
      idDocKey: await upload("id-doc", idDocSvg(source.seller.name), at),
      originPledged: true,
      consent: true,
    };
    const { deviceIds } = await intakeDevices(
      db,
      staff,
      {
        type: seller ? "TRADE_IN" : source.newStock ? "NEW_STOCK" : "WHOLESALE",
        seller,
        sourceName: source.wholesale ?? source.newStock,
        note: "[Dữ liệu mẫu]",
        devices: plans.map(deviceInput),
      },
      { now: at },
    );
    return deviceIds;
  }

  async function inspect(
    deviceId: string,
    p: Plan,
    at: Date,
    decision: InspectionInput["decision"] = "LIST",
    extra: Partial<InspectionInput> = {},
  ) {
    const category: ProductCategory = variant(p.sku).product.category;
    const isNew = p.condition === "NEW";
    await startInspection(db, staff, deviceId, { now: at });
    await submitInspection(
      db,
      staff,
      deviceId,
      {
        checklist: checklistFor(category).map((i) => ({ key: i.key, label: i.label, result: "ok" as const })),
        batteryPct: p.battery ?? null,
        grade: isNew ? null : (p.grade ?? "A"),
        replacedParts: [],
        regionCode: p.region ?? "VN/A",
        photoKeys: await devicePhotos(p.label, isNew ? 1 : 4, colorSeq++, at),
        accountLocked: false,
        dataWiped: true,
        isRefurbished: false,
        notes: null,
        decision,
        listPrice: decision === "LIST" ? M(p.list!) : null,
        ...extra,
      },
      { now: new Date(at.getTime() + 3_600_000) },
    );
  }

  // 1) ~75 ngày trước: thu iPhone 13 từ khách lẻ → kiểm định → bán tại quầy kèm kính cường lực (tháng trước nữa).
  const ip13: Plan = { sku: "IP13-128", label: "iPhone 13 128GB", cost: 6.8, list: 8.9, grade: "A", battery: 88 };
  const [ip13Id] = await intake(ago(75), [ip13], { seller: { name: "Nguyễn Văn An", phone: "0987000001" } });
  await inspect(ip13Id, ip13, ago(74));

  // Phụ kiện có tồn: chủ shop nhập lô có giá nhập (giá vốn FIFO cho báo cáo lãi phụ kiện).
  await receiveAccessoryLot(db, owner, { variantId: variant("ACC-CL-IP").id, quantity: 40, unitCost: 30_000n, note: "Lô mẫu" }, { now: ago(76) });
  await receiveAccessoryLot(db, owner, { variantId: variant("ACC-SAC-20W").id, quantity: 25, unitCost: 120_000n, note: "Lô mẫu" }, { now: ago(76) });

  await counterSale(
    db,
    staff,
    {
      customerName: "Phạm Thu Hà",
      customerPhone: "0912000101",
      paymentMethod: "CASH",
      deviceIds: [ip13Id],
      accessories: [{ variantId: variant("ACC-CL-IP").id, quantity: 1 }],
    },
    { now: ago(62) },
  );

  // 2) ~70 ngày trước: lô buôn 4 máy.
  const lot: Plan[] = [
    { sku: "IP14-128", label: "iPhone 14 128GB", cost: 8.6, list: 10.9, grade: "A", battery: 91 },
    { sku: "IP14-256", label: "iPhone 14 256GB", cost: 9.5, list: 11.9, grade: "B", battery: 85 },
    { sku: "IP15P-128", label: "iPhone 15 Pro 128GB", cost: 13.8, list: 16.9, grade: "A", battery: 93 },
    { sku: "SS-S24-256", label: "Galaxy S24 256GB", cost: 7.9, list: 9.9, grade: "B", battery: 87 },
  ];
  const lotIds = await intake(ago(70), lot, { wholesale: "Kho buôn Hà Nội (mẫu)" });
  for (let i = 0; i < lot.length; i++) await inspect(lotIds[i], lot[i], ago(69, i));

  await counterSale(
    db,
    owner,
    { customerName: "Đỗ Quang Huy", customerPhone: "0912000102", paymentMethod: "BANK_TRANSFER", deviceIds: [lotIds[0]], accessories: [] },
    { now: ago(40) },
  );
  await counterSale(
    db,
    staff,
    {
      customerName: "Vũ Mai Linh",
      customerPhone: "0912000103",
      paymentMethod: "CASH",
      deviceIds: [lotIds[2]],
      accessories: [{ variantId: variant("ACC-SAC-20W").id, quantity: 1 }],
    },
    { now: ago(20) },
  );

  // 3) Laptop thu từ khách → đang bán.
  const mba: Plan = { sku: "MBA-M2-8-256", label: "MacBook Air M2", cost: 11.5, list: 14.5, grade: "A", battery: 92 };
  const [mbaId] = await intake(ago(45), [mba], { seller: { name: "Trần Thị Bình", phone: "0987000002" } });
  await inspect(mbaId, mba, ago(44));

  // 4) Máy mới từ nhà phân phối (1 ảnh, không xếp hạng).
  const ip16: Plan = { sku: "IP16-128", label: "iPhone 16 128GB", condition: "NEW", cost: 18.2, list: 19.5 };
  const [ip16Id] = await intake(ago(30), [ip16], { newStock: "Nhà phân phối chính hãng (mẫu)" });
  await inspect(ip16Id, ip16, ago(30, 2));

  // 5) Máy cần tân trang (thay pin) → lên kệ; hôm nay có khách đặt giữ online (chờ xác nhận).
  const ip13b: Plan = { sku: "IP13-256", label: "iPhone 13 256GB", cost: 7.2, list: 9.5, grade: "B", battery: 74 };
  const [ip13bId] = await intake(ago(25), [ip13b], { seller: { name: "Lê Minh Cường", phone: "0987000003" } });
  await inspect(ip13bId, ip13b, ago(24), "REFURBISH", { notes: "Pin 74%, cần thay" });
  await finishRefurbish(
    db,
    staff,
    ip13bId,
    { cost: M(0.8), note: "Thay pin", listPrice: M(9.5), batteryPct: 100, replacedParts: ["Pin"] },
    { now: ago(20) },
  );
  await createOnlineOrder(db, {
    deviceId: ip13bId,
    customerName: "Hoàng Gia Bảo",
    customerPhone: "0912000104",
    delivery: "PICKUP",
    paymentMethod: "COD",
    note: "Chiều nay qua xem máy",
  });

  // 6) Lô buôn thứ hai: một máy khóa iCloud bị loại, một máy bán rồi khách trả, một máy có đơn online đã chuyển khoản.
  const lot2: Plan[] = [
    { sku: "IP15P-256", label: "iPhone 15 Pro 256GB", cost: 15.2, list: 17.9, grade: "A", battery: 95 },
    { sku: "MBA-M3-16-256", label: "MacBook Air M3", cost: 17, list: 21.5, grade: "A", battery: 98 },
    { sku: "IP14-128", label: "iPhone 14 128GB", cost: 7.5, grade: "C", battery: 80 },
  ];
  const lot2Ids = await intake(ago(15), lot2, { wholesale: "Đại lý Sài Gòn (mẫu)" });
  await inspect(lot2Ids[0], lot2[0], ago(14));
  await inspect(lot2Ids[1], lot2[1], ago(14, 1));
  await inspect(lot2Ids[2], lot2[2], ago(14, 2), "REJECT", {
    accountLocked: true,
    notes: "Máy còn khóa iCloud, nguồn hàng không liên hệ được chủ cũ",
  });

  const sold = await counterSale(
    db,
    owner,
    { customerName: "Ngô Thanh Tâm", customerPhone: "0912000105", paymentMethod: "BANK_TRANSFER", deviceIds: [lot2Ids[1]], accessories: [] },
    { now: ago(10) },
  );
  await returnDevice(db, owner, sold.orderId, lot2Ids[1], "Khách đổi ý trong 7 ngày, máy còn nguyên", { now: ago(5) });

  const paidOrder = await createOnlineOrder(db, {
    deviceId: lot2Ids[0],
    customerName: "Bùi Khánh Linh",
    customerPhone: "0912000106",
    delivery: "DELIVERY",
    address: "12 Nguyễn Trãi, Thanh Xuân, Hà Nội",
    paymentMethod: "BANK_TRANSFER",
  });
  const paidId = (await db.order.findUniqueOrThrow({ where: { code: paidOrder.code }, select: { id: true } })).id;
  await confirmOrder(db, owner, paidId);
  await markPaid(db, owner, paidId);

  // Một đơn online đã hủy (khách không đến) để danh sách đơn có đủ trạng thái; máy quay lại Đang bán.
  const cancelled = await createOnlineOrder(db, {
    deviceId: lotIds[3],
    customerName: "Khách vãng lai",
    customerPhone: "0912000107",
    delivery: "PICKUP",
    paymentMethod: "COD",
  });
  const cancelledId = (await db.order.findUniqueOrThrow({ where: { code: cancelled.code }, select: { id: true } })).id;
  await cancelOrder(db, owner, cancelledId, "Khách báo không đến được");

  // Hôm qua: bán tại quầy để thẻ "tháng này" trên trang Báo cáo có số.
  await counterSale(
    db,
    staff,
    {
      customerName: "Trịnh Văn Nam",
      customerPhone: "0912000108",
      paymentMethod: "CASH",
      deviceIds: [lotIds[1]],
      accessories: [{ variantId: variant("ACC-CL-IP").id, quantity: 1 }],
    },
    { now: ago(1) },
  );

  // 7) Hai ngày trước: vừa thu 2 máy, chưa kiểm định — hàng chờ của nhân viên.
  await intake(
    ago(2),
    [
      { sku: "IP13-128", label: "iPhone 13 128GB", cost: 6.5 },
      { sku: "IP14-256", label: "iPhone 14 256GB", cost: 9.2 },
    ],
    { seller: { name: "Phan Hữu Đức", phone: "0987000004" } },
  );

  await db.shopSetting.create({ data: { key: MARKER_KEY, value: NOW.toISOString() } });

  const byStatus = await db.device.groupBy({ by: ["status"], _count: true });
  const orders = await db.order.count();
  console.log("Dữ liệu mẫu xong:");
  for (const s of byStatus) console.log(`  ${s.status.padEnd(12)} ${s._count} máy`);
  console.log(`  ${orders} đơn hàng; nhân viên mẫu 0911111111 / doimatkhau`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
