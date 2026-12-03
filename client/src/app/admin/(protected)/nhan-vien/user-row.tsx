"use client";

import { useActionState, useState } from "react";
import { StatusBadge } from "@/components/admin/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { changePasswordAction, setActiveAction, type FormState } from "./actions";

type Props = {
  id: string;
  name: string;
  phone: string;
  roleLabel: string;
  isOwner: boolean;
  active: boolean;
  isSelf: boolean;
};

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : name.slice(0, 2)) || "?").toUpperCase();
}

export function UserRow({ id, name, phone, roleLabel, isOwner, active, isSelf }: Props) {
  const [toggleState, toggleAction, toggling] = useActionState<FormState, FormData>(
    () => setActiveAction(id, !active),
    {},
  );
  const [pwState, pwAction, savingPw] = useActionState<FormState, FormData>(
    changePasswordAction.bind(null, id),
    {},
  );
  const [showPw, setShowPw] = useState(false);
  const error = toggleState.error ?? pwState.error;

  return (
    <li className={`flex flex-col gap-3 border-t px-4 py-3.5 first:border-t-0 md:px-5 ${showPw ? "bg-[#f8faf9]" : ""}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 md:grid md:grid-cols-[2fr_1fr_1fr_auto]">
        <span className="flex min-w-0 flex-1 items-center gap-3">
          <span
            aria-hidden
            className={`inline-flex size-9 shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-white ${
              !active ? "bg-[#9aa5b1]" : isOwner ? "bg-brand" : "bg-ink"
            }`}
          >
            {initials(name)}
          </span>
          <span className="min-w-0">
            <span className="block font-bold">
              {name}
              {isSelf && <span className="ml-1 text-xs font-normal text-muted-foreground">(bạn)</span>}
            </span>
            <span className="font-mono text-xs text-muted-foreground">{phone}</span>
          </span>
        </span>
        <span>
          <StatusBadge tone={isOwner ? "ink" : "done"}>{roleLabel}</StatusBadge>
        </span>
        <span>
          <StatusBadge tone={active ? "ok" : "warn"}>{active ? "Đang hoạt động" : "Đã khóa"}</StatusBadge>
        </span>
        <span className="flex flex-wrap gap-2 md:justify-end">
          <Button type="button" variant="outline" className="h-10 rounded-[10px] px-3" aria-expanded={showPw} onClick={() => setShowPw((v) => !v)}>
            Đổi mật khẩu
          </Button>
          {!isSelf && (
            <form action={toggleAction}>
              <Button type="submit" variant="outline" disabled={toggling} className="h-10 rounded-[10px] px-3">
                {active ? "Khóa" : "Mở khóa"}
              </Button>
            </form>
          )}
        </span>
      </div>

      {showPw && (
        <form action={pwAction} className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-56 flex-1 flex-col gap-1.5 text-sm font-semibold">
            Mật khẩu mới cho {name}
            <Input name="password" type="password" autoComplete="new-password" minLength={8} required className="h-11 rounded-xl text-base" />
            <span className="text-xs font-normal text-muted-foreground">Tối thiểu 8 ký tự.</span>
          </label>
          <Button type="submit" disabled={savingPw} className="mb-6 h-11 rounded-xl px-4">
            Lưu
          </Button>
        </form>
      )}
      {pwState.ok && <p className="text-sm text-brand-ink">Đã đổi mật khẩu</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </li>
  );
}
