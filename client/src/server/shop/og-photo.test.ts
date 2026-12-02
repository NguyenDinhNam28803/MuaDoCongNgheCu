import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { photoAsPngDataUrl } from "./og-photo";

const webp = () => sharp({ create: { width: 40, height: 20, channels: 3, background: "#0a7" } }).webp().toBuffer();
const respond = (body: Buffer | string, init: ResponseInit = {}) => (async () => new Response(body as BodyInit, init)) as unknown as typeof fetch;

describe("photoAsPngDataUrl", () => {
  it("converts a WebP photo into a square PNG data URL", async () => {
    const url = await photoAsPngDataUrl("http://s3/x.webp", 30, { fetch: respond(await webp()) });
    expect(url?.startsWith("data:image/png;base64,")).toBe(true);
    const meta = await sharp(Buffer.from(url!.split(",")[1], "base64")).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["png", 30, 30]);
  });

  it("returns null on HTTP errors, garbage, oversized files and network failures", async () => {
    expect(await photoAsPngDataUrl("u", 30, { fetch: respond("x", { status: 404 }) })).toBeNull();
    expect(await photoAsPngDataUrl("u", 30, { fetch: respond("not an image") })).toBeNull();
    expect(await photoAsPngDataUrl("u", 30, { fetch: respond("x", { headers: { "content-length": String(6 * 1024 * 1024) } }) })).toBeNull();
    const boom = (async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch;
    expect(await photoAsPngDataUrl("u", 30, { fetch: boom })).toBeNull();
  });
});
