// Dọn ảnh mồ côi: ảnh đã tải lên kho (presigned PUT) nhưng form không bao giờ được gửi — vd. nhân viên chụp
// rồi bỏ dở phiếu nhập/kiểm định. Không ai xem được các ảnh này nhưng vẫn tốn dung lượng, và với ảnh giấy tờ
// thì đó là dữ liệu cá nhân nằm lại không có lý do.
//
// An toàn trước hết — chỉ xóa khi đủ CẢ ba điều kiện:
// 1. key đúng định dạng do hệ thống sinh (isKeyOfKind) → không đụng file lạ ai đó để trong bucket;
// 2. cũ hơn GRACE_HOURS (presigned URL sống 5 phút, form gửi trong vài phút → 48 giờ là dư);
// 3. không bản ghi nào trong DB tham chiếu (kiểm tra trên DB ngay trước khi xóa, theo lô).
// Mỗi lần chạy xóa tối đa MAX_DELETE_PER_RUN ảnh: nếu có lỗi logic, thiệt hại bị chặn ở mức nhỏ.
import type { Db } from "../db";
import { isKeyOfKind, type PhotoKind } from "../storage/keys";
import type { PhotoStore } from "../storage/store";

export const ORPHAN_GRACE_HOURS = 48;
export const MAX_DELETE_PER_RUN = 500;
const CHECK_BATCH = 200;

async function referencedKeys(db: Db, kind: PhotoKind, keys: string[]): Promise<Set<string>> {
  if (kind === "id-doc") {
    const rows = await db.acquisition.findMany({ where: { sellerIdDocKey: { in: keys } }, select: { sellerIdDocKey: true } });
    return new Set(rows.map((r) => r.sellerIdDocKey!));
  }
  // Báo cáo kiểm định chỉ ghi thêm → ảnh đã gắn vào báo cáo thì không bao giờ mồ côi.
  const rows = await db.inspectionReport.findMany({ where: { photoKeys: { hasSome: keys } }, select: { photoKeys: true } });
  return new Set(rows.flatMap((r) => r.photoKeys));
}

export async function deleteOrphanPhotos(db: Db, store: PhotoStore, now: Date = new Date()): Promise<number> {
  const cutoff = now.getTime() - ORPHAN_GRACE_HOURS * 3_600_000;
  let deleted = 0;
  for (const kind of ["device", "id-doc"] as PhotoKind[]) {
    let batch: string[] = [];
    const flush = async () => {
      if (batch.length === 0) return;
      const used = await referencedKeys(db, kind, batch);
      const orphans = batch.filter((k) => !used.has(k)).slice(0, MAX_DELETE_PER_RUN - deleted);
      if (orphans.length) await store.delete(kind, orphans);
      deleted += orphans.length;
      batch = [];
    };
    for await (const o of store.list(kind)) {
      if (deleted >= MAX_DELETE_PER_RUN) return deleted;
      if (o.lastModified.getTime() >= cutoff || !isKeyOfKind(o.key, kind)) continue;
      batch.push(o.key);
      if (batch.length >= CHECK_BATCH) await flush();
    }
    await flush();
  }
  return deleted;
}
