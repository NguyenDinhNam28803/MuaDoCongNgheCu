"use client";

// Chép link trang hiện tại (link đơn bí mật) để khách dán vào Zalo / ghi chú, xem lại tình trạng đơn sau.
import { useState } from "react";
import { Check, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function CopyLinkButton({ label, doneLabel, className }: { label: string; doneLabel: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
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
