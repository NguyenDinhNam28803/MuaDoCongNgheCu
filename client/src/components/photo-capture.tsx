"use client";

import { Camera, RotateCcw } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { requestUploadAction } from "@/app/admin/(protected)/upload-actions";
import { FULL_WIDTH, THUMB_WIDTH } from "@/lib/photo-sizes";
import type { PhotoKind } from "@/server/storage/keys";

type Status = { state: "idle" } | { state: "uploading" } | { state: "done"; key: string } | { state: "error"; message: string };

/**
 * Chụp/chọn ảnh → nén WebP (≤1600px, q=0.8) → PUT thẳng lên kho ảnh → đặt key vào input ẩn `name`.
 * Tải lỗi thì input ẩn để trống, form không gửi được (required).
 */
export function PhotoCapture({
  kind,
  name,
  label,
  required,
  onUploadingChange,
}: {
  kind: PhotoKind;
  name: string;
  label: string;
  required?: boolean;
  /** Báo cho form cha khi ảnh đang tải, để khóa nút gửi (gửi lúc này thì key ảnh còn trống → lỗi). */
  onUploadingChange?: (uploading: boolean) => void;
}) {
  const id = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [lastFile, setLastFile] = useState<File | null>(null);
  const [status, setStatus] = useState<Status>({ state: "idle" });
  const [preview, setPreview] = useState<string | null>(null);
  const uploading = status.state === "uploading";
  useEffect(() => {
    onUploadingChange?.(uploading);
    // Gỡ khung ảnh giữa lúc đang tải (vd. đổi nguồn hàng) → báo form cha thôi khóa nút gửi.
    return () => onUploadingChange?.(false);
  }, [uploading, onUploadingChange]);

  async function upload(file: File) {
    setLastFile(file);
    setStatus({ state: "uploading" });
    try {
      // Tải thư viện nén khi cần (không nằm trong bundle trang). Không dùng web worker: worker của thư viện
      // tải code từ CDN jsdelivr lúc chạy (phụ thuộc bên thứ ba, CSP phải mở cho CDN). Nén ảnh ≤1600px trên
      // luồng chính mất vài trăm ms, trong lúc đó giao diện đang hiện "đang tải ảnh".
      const { default: imageCompression } = await import("browser-image-compression");
      const compressed = await imageCompression(file, {
        maxWidthOrHeight: FULL_WIDTH,
        fileType: "image/webp",
        initialQuality: 0.8,
        maxSizeMB: 0.5,
        useWebWorker: false,
      });
      setPreview((old) => {
        if (old) URL.revokeObjectURL(old);
        return URL.createObjectURL(compressed);
      });
      // Ảnh máy lên website: thêm bản 480px cho lưới sản phẩm (điện thoại tải ~40KB thay vì ~300KB mỗi ô).
      // Nén từ ảnh đã nén nên rất nhanh. Giấy tờ người bán không cần (không bao giờ hiện công khai).
      const thumb =
        kind === "device"
          ? await imageCompression(compressed, {
              maxWidthOrHeight: THUMB_WIDTH,
              fileType: "image/webp",
              initialQuality: 0.75,
              maxSizeMB: 0.1,
              useWebWorker: false,
            })
          : null;
      const grant = await requestUploadAction(kind, "image/webp", compressed.size, thumb?.size);
      if ("error" in grant) throw new Error(grant.error);
      const put = (url: string, body: Blob) => fetch(url, { method: "PUT", body, headers: { "Content-Type": "image/webp" } });
      const [res, thumbRes] = await Promise.all([put(grant.url, compressed), thumb && grant.thumbUrl ? put(grant.thumbUrl, thumb) : null]);
      if (!res.ok) throw new Error("Tải ảnh lên thất bại");
      // Bản thu nhỏ lỗi không chặn: server thấy thiếu thì website dùng ảnh gốc.
      if (thumbRes && !thumbRes.ok) console.warn("Tải ảnh thu nhỏ thất bại", thumbRes.status);
      setStatus({ state: "done", key: grant.key });
    } catch (e) {
      setStatus({ state: "error", message: e instanceof Error ? e.message : "Tải ảnh lên thất bại" });
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>
        {label}
        {required && <span className="text-destructive"> *</span>}
      </Label>
      {/* Input ẩn không được trình duyệt kiểm tra required → server báo lỗi khi thiếu ảnh. */}
      <input type="hidden" name={name} value={status.state === "done" ? status.key : ""} />
      <input
        ref={fileRef}
        id={id}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void upload(file);
          e.target.value = "";
        }}
      />
      <div
        className={`flex items-center gap-3 rounded-xl border-[1.5px] p-2.5 ${
          status.state === "done"
            ? "border-brand bg-brand-soft"
            : status.state === "error"
              ? "border-warn bg-warn-soft"
              : "border-dashed border-muted-foreground/50"
        }`}
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- ảnh xem trước từ blob cục bộ
          <img src={preview} alt="" className="size-14 shrink-0 rounded-lg border object-cover" />
        ) : (
          <span className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-muted" aria-hidden>
            <Camera className="size-5 text-muted-foreground" />
          </span>
        )}
        <p className="flex-1 text-sm" aria-live="polite" role={status.state === "error" ? "alert" : undefined}>
          {status.state === "idle" && <span className="text-muted-foreground">Chưa có ảnh</span>}
          {status.state === "uploading" && <span className="text-muted-foreground">Đang tải ảnh…</span>}
          {status.state === "done" && <span className="font-semibold text-brand-ink">Đã tải ảnh</span>}
          {status.state === "error" && <span className="font-semibold text-warn-ink">{status.message}</span>}
        </p>
        {status.state === "error" && lastFile ? (
          <Button type="button" variant="outline" className="h-10 gap-1.5 rounded-lg" onClick={() => void upload(lastFile)}>
            <RotateCcw />
            Thử lại
          </Button>
        ) : (
          <Button
            type="button"
            variant={status.state === "idle" ? "default" : "outline"}
            className="h-10 gap-1.5 rounded-lg"
            onClick={() => fileRef.current?.click()}
          >
            <Camera />
            {status.state === "idle" ? "Chụp ảnh" : "Chụp lại"}
          </Button>
        )}
      </div>
    </div>
  );
}
