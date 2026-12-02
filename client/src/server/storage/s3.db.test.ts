// Tích hợp với kho ảnh thật (SeaweedFS trong docker-compose). Cần: pnpm db:up && pnpm storage:init
import { describe, expect, it } from "vitest";
import { createUploadUrl, createViewUrl, objectExists, publicUrl, s3PhotoStore } from "./s3";

const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4]);

async function upload(kind: "device" | "id-doc") {
  const { key, url } = await createUploadUrl(kind, "image/webp", webp.byteLength);
  const res = await fetch(url, { method: "PUT", body: webp, headers: { "Content-Type": "image/webp" } });
  expect(res.ok).toBe(true);
  return key;
}

describe("S3 round trip", () => {
  it("uploads a device photo via presigned PUT and serves it publicly", async () => {
    const key = await upload("device");
    expect(await objectExists("device", key)).toBe(true);
    const res = await fetch(publicUrl(key));
    expect(res.status).toBe(200);
  });

  it("keeps id documents private but viewable through a signed URL", async () => {
    const key = await upload("id-doc");
    expect(await objectExists("id-doc", key)).toBe(true);
    const base = process.env.S3_ENDPOINT;
    expect((await fetch(`${base}/${process.env.S3_PRIVATE_BUCKET}/${key}`)).ok).toBe(false);
    expect((await fetch(await createViewUrl("id-doc", key))).status).toBe(200);
  });

  it("reports missing objects and foreign keys as absent", async () => {
    expect(await objectExists("device", "devices/2026/11/000000000000000000000000.webp")).toBe(false);
    expect(await objectExists("id-doc", "devices/2026/11/000000000000000000000000.webp")).toBe(false);
  });
});

describe("s3PhotoStore (job dọn dẹp)", () => {
  it("lists uploaded photos with their timestamp under the kind's prefix and deletes them in a batch", async () => {
    const store = s3PhotoStore();
    const keys = [await upload("id-doc"), await upload("id-doc")];
    const listed = new Map<string, Date>();
    for await (const o of store.list("id-doc")) listed.set(o.key, o.lastModified);
    for (const k of keys) expect(listed.get(k)).toBeInstanceOf(Date);
    for (const k of listed.keys()) expect(k.startsWith("id-docs/")).toBe(true);

    await store.delete("id-doc", keys);
    for (const k of keys) expect(await objectExists("id-doc", k)).toBe(false);
    // Xóa key không còn tồn tại không phải lỗi (idempotent, job chạy lại an toàn).
    await expect(store.delete("id-doc", keys)).resolves.toBeUndefined();
  });
});

describe("thumbnail upload", () => {
  it("uploads the thumbnail to the derived public key with the presigned URL", async () => {
    const { key, url, thumbUrl } = await createUploadUrl("device", "image/webp", webp.byteLength, new Date(), webp.byteLength);
    for (const u of [url, thumbUrl!]) {
      expect((await fetch(u, { method: "PUT", body: webp, headers: { "Content-Type": "image/webp" } })).ok).toBe(true);
    }
    expect((await fetch(publicUrl(key.replace(".webp", "_480.webp")))).status).toBe(200);
    // objectExists (kiểm định dùng để ghi hasThumbs) phải nhận key bản thu nhỏ.
    expect(await objectExists("device", key.replace(".webp", "_480.webp"))).toBe(true);
    expect(await objectExists("id-doc", key.replace(".webp", "_480.webp"))).toBe(false);
  });
});
