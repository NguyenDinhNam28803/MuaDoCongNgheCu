"use client";

// Nút chia sẻ máy: trên điện thoại mở bảng chia sẻ của hệ điều hành (Web Share API — có Zalo, Messenger, Facebook);
// trình duyệt không hỗ trợ (máy tính) thì hiện link Facebook + sao chép link để dán vào Zalo.
import { useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { facebookShareUrl } from "@/lib/share";

export function ShareButton({ url, title, text, className }: { url: string; title: string; text: string; className?: string }) {
  const [fallback, setFallback] = useState(false);
  const [copied, setCopied] = useState(false);

  async function share() {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text, url });
      } catch (e) {
        // Người dùng tự đóng bảng chia sẻ → không làm gì. Lỗi khác → hiện cách dự phòng.
        if (!(e instanceof DOMException && e.name === "AbortError")) setFallback(true);
      }
      return;
    }
    setFallback(true);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className={`flex flex-col gap-2 ${className ?? ""}`}>
      <Button type="button" variant="outline" className="h-11 gap-2 rounded-xl" onClick={() => void share()}>
        <Share2 className="size-4" aria-hidden /> Chia sẻ máy này
      </Button>
      {fallback && (
        <div className="flex flex-wrap gap-2 animate-in fade-in slide-in-from-top-1" role="group" aria-label="Cách chia sẻ khác">
          <a
            href={facebookShareUrl(url)}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ variant: "outline", className: "h-11 flex-1 rounded-xl" })}
          >
            Facebook
          </a>
          <Button type="button" variant="outline" className="h-11 flex-1 gap-2 rounded-xl" onClick={() => void copy()}>
            {copied ? <Check key="done" className="size-4 animate-in fade-in zoom-in-50" aria-hidden /> : <Copy className="size-4" aria-hidden />}
            {copied ? "Đã chép link" : "Chép link (dán vào Zalo)"}
          </Button>
        </div>
      )}
    </div>
  );
}
