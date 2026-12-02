// Giao diện tối thiểu của kho ảnh cho việc dọn dẹp: liệt kê và xóa object. Bản thật bọc S3 (s3.ts);
// test dùng bản giả trong bộ nhớ → logic "xóa cái gì" test được trên DB thật mà không cần kho ảnh.
import type { PhotoKind } from "./keys";

export type StoredObject = { key: string; lastModified: Date };

export interface PhotoStore {
  list(kind: PhotoKind): AsyncIterable<StoredObject>;
  /** Xóa theo key; key không tồn tại coi như đã xóa (idempotent). */
  delete(kind: PhotoKind, keys: string[]): Promise<void>;
}
