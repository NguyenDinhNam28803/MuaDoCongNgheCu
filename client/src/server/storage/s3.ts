// Kho ảnh S3-compatible (SeaweedFS khi dev, Cloudflare R2 khi chạy thật).
// Trình duyệt PUT thẳng lên presigned URL; server chỉ cấp URL và kiểm tra key khi lưu.
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getStorageConfig, type StorageConfig } from "./config";
import { buildPhotoKey, isKeyOfKind, mainKeyOfThumb, PHOTO_PREFIX, type PhotoKind, thumbKeyOf } from "./keys";
import type { PhotoStore, StoredObject } from "./store";

export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const URL_TTL_SECONDS = 300;

export class StorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageError";
  }
}

let cached: { key: string; client: S3Client; cfg: StorageConfig } | null = null;

function storage() {
  const cfg = getStorageConfig();
  const cacheKey = `${cfg.endpoint}|${cfg.accessKeyId}`;
  if (!cached || cached.key !== cacheKey) {
    cached = {
      key: cacheKey,
      cfg,
      client: new S3Client({
        endpoint: cfg.endpoint,
        region: cfg.region,
        forcePathStyle: cfg.forcePathStyle,
        credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
      }),
    };
  }
  return cached;
}

export function bucketFor(kind: PhotoKind, cfg: StorageConfig): string {
  return kind === "id-doc" ? cfg.privateBucket : cfg.publicBucket;
}

export async function createUploadUrl(
  kind: PhotoKind,
  contentType: string,
  size: number,
  now: Date = new Date(),
  thumbSize?: number,
): Promise<{ key: string; url: string; thumbUrl?: string }> {
  if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(contentType)) {
    throw new StorageError("Định dạng ảnh không hỗ trợ");
  }
  if (!Number.isSafeInteger(size) || size <= 0) throw new StorageError("Ảnh không hợp lệ");
  if (size > MAX_UPLOAD_BYTES) throw new StorageError("Ảnh quá lớn");
  if (thumbSize !== undefined) {
    if (kind !== "device") throw new StorageError("Ảnh không hợp lệ");
    if (!Number.isSafeInteger(thumbSize) || thumbSize <= 0 || thumbSize > MAX_UPLOAD_BYTES) throw new StorageError("Ảnh không hợp lệ");
  }

  const { client, cfg } = storage();
  const key = buildPhotoKey(kind, now);
  // Ký cả Content-Length và Content-Type: kho ảnh từ chối nếu file thật lệch kích thước đã khai (giới hạn
  // MAX_UPLOAD_BYTES có hiệu lực thật, không chỉ tin con số client gửi), hoặc đổi kiểu (vd. text/html vào
  // bucket công khai). Mặc định SDK chỉ ký content-length, không ký content-type.
  const sign = (Key: string, ContentLength: number) =>
    getSignedUrl(client, new PutObjectCommand({ Bucket: bucketFor(kind, cfg), Key, ContentType: contentType, ContentLength }), {
      expiresIn: URL_TTL_SECONDS,
      signableHeaders: new Set(["content-type", "content-length"]),
    });
  const url = await sign(key, size);
  // Bản thu nhỏ ký cùng lúc, key suy ra từ key gốc → client không chọn được key tùy ý.
  if (thumbSize === undefined) return { key, url };
  return { key, url, thumbUrl: await sign(thumbKeyOf(key), thumbSize) };
}

/** URL xem ảnh riêng tư (giấy tờ), hết hạn sau 5 phút. */
export async function createViewUrl(kind: "id-doc", key: string): Promise<string> {
  if (!isKeyOfKind(key, kind)) throw new StorageError("Ảnh không hợp lệ");
  const { client, cfg } = storage();
  return getSignedUrl(client, new GetObjectCommand({ Bucket: bucketFor(kind, cfg), Key: key }), {
    expiresIn: URL_TTL_SECONDS,
  });
}

/** URL công khai cho ảnh máy. */
export function publicUrl(key: string): string {
  return `${getStorageConfig().publicBaseUrl}/${key}`;
}

export async function objectExists(kind: PhotoKind, key: string): Promise<boolean> {
  // Key gốc, hoặc bản thu nhỏ của một key ảnh máy hợp lệ (dùng khi kiểm định ghi hasThumbs).
  const valid = isKeyOfKind(key, kind) || (kind === "device" && mainKeyOfThumb(key) !== null);
  if (!valid) return false;
  const { client, cfg } = storage();
  try {
    await client.send(new HeadObjectCommand({ Bucket: bucketFor(kind, cfg), Key: key }));
    return true;
  } catch (e) {
    const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 404 || status === 403) return false;
    throw e;
  }
}

/** Kho ảnh thật cho job dọn dẹp (liệt kê theo tiền tố của loại ảnh, xóa theo lô ≤ 1000 — giới hạn của S3). */
export function s3PhotoStore(): PhotoStore {
  return {
    async *list(kind: PhotoKind): AsyncIterable<StoredObject> {
      const { client, cfg } = storage();
      let token: string | undefined;
      do {
        const page = await client.send(
          new ListObjectsV2Command({ Bucket: bucketFor(kind, cfg), Prefix: `${PHOTO_PREFIX[kind]}/`, ContinuationToken: token }),
        );
        for (const o of page.Contents ?? []) {
          if (o.Key && o.LastModified) yield { key: o.Key, lastModified: o.LastModified };
        }
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (token);
    },
    async delete(kind: PhotoKind, keys: string[]): Promise<void> {
      const { client, cfg } = storage();
      for (let i = 0; i < keys.length; i += 1000) {
        const batch = keys.slice(i, i + 1000);
        const res = await client.send(
          new DeleteObjectsCommand({ Bucket: bucketFor(kind, cfg), Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true } }),
        );
        if (res.Errors?.length) throw new StorageError(`Không xóa được ${res.Errors.length} ảnh`);
      }
    },
  };
}
