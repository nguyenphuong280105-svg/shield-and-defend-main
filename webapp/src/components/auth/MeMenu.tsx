"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  KeyRound,
  LogIn,
  LogOut,
  ShieldCheck,
  User,
  UserPlus,
} from "lucide-react";
import { useAppStore } from "@/lib/store";

export function MeMenu() {
  const { user, refreshUser, showToast } = useAppStore();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const handleLogout = async () => {
    setOpen(false);
    await fetch("/api/auth/logout", { method: "POST" });
    await refreshUser();
    showToast("Đã đăng xuất.", "info");
    if (typeof window !== "undefined") {
      window.location.assign("/");
    }
  };

  return (
    <div ref={menuRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Menu tài khoản Tôi"
        className="inline-flex h-9 sm:h-10 items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 sm:px-3 text-[12.5px] sm:text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-sunken)] whitespace-nowrap"
      >
        <User className="h-4 w-4 text-[var(--primary-accent)] shrink-0" aria-hidden="true" />
        <span className="max-w-[84px] sm:max-w-[130px] truncate">
          {user ? user.displayName : "Tôi"}
        </span>
        <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-1 w-56 border border-[var(--border-strong)] bg-[var(--surface-card)] z-50"
        >
          {user ? (
            <>
              <div className="border-b border-[var(--border-subtle)] px-3.5 py-2.5">
                <div className="text-[13px] font-bold text-[var(--text-primary)] truncate">
                  {user.displayName}
                </div>
                <div className="text-[11.5px] text-[var(--text-muted)] truncate">
                  {user.email} · {user.role === "admin" ? "Quản trị" : "Khách"}
                </div>
              </div>
              <div className="py-1">
                <Link
                  role="menuitem"
                  href="/app#account"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2.5 px-3.5 py-2 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-sunken)]"
                >
                  <User className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                  <span>Hồ sơ</span>
                </Link>
                <Link
                  role="menuitem"
                  href="/app#account"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2.5 px-3.5 py-2 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-sunken)]"
                >
                  <KeyRound className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                  <span>Đổi mật khẩu</span>
                </Link>
                {user.role === "admin" && (
                  <Link
                    role="menuitem"
                    href="/admin"
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-2.5 px-3.5 py-2 text-[13px] font-semibold text-[var(--primary-accent)] hover:bg-[var(--surface-sunken)]"
                  >
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    <span>Trang quản trị</span>
                  </Link>
                )}
              </div>
              <div className="border-t border-[var(--border-subtle)] py-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13px] font-semibold text-[var(--status-danger)] hover:bg-[var(--surface-sunken)]"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>Đăng xuất</span>
                </button>
              </div>
            </>
          ) : (
            <div className="py-1">
              <Link
                role="menuitem"
                href="/login"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 px-3.5 py-2.5 text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-sunken)]"
              >
                <LogIn className="h-4 w-4 text-[var(--primary-accent)]" aria-hidden="true" />
                <span>Đăng nhập</span>
              </Link>
              <Link
                role="menuitem"
                href="/login?mode=register"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 px-3.5 py-2.5 text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-sunken)]"
              >
                <UserPlus className="h-4 w-4 text-[var(--primary-accent)]" aria-hidden="true" />
                <span>Đăng ký</span>
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
