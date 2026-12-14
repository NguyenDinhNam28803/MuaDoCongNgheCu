"use client";

// Chép link (mặc định trang hiện tại — link đơn bí mật) để dán vào Zalo / ghi chú. Admin truyền `url` để gửi lại link cho khách.
import { useState } from "react";
import { Check, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function CopyLinkButton({ label, doneLabel, url, className }: { label: string; doneLabel: string; url?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url ?? window.location.href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <Button type="button" variant="outline" className={`h-11 gap-2 rounded-xl ${className ?? ""}`} onClick={() => void copy()}>
      {copied ? <Check key="done" className="size-4 animate-in fade-in zoom-in-50" aria-hidden /> : <Link2 className="size-4" aria-hidden />}
      <span aria-live="polite">{copied ? doneLabel : label}</span>
    </Button>
  );
}
