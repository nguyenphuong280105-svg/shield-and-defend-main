"use client";

import React, { useState } from "react";
import {
  Eraser,
  LogIn,
  LogOut,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { formatDateTime } from "@/lib/formatters";
import { useAppStore } from "@/lib/store";
import { ErrorBanner, StatusBadge } from "@/components/ui/Primitives";

export function AccountView() {
  const { user, refreshUser, deletePrivacyData, showToast } = useAppStore();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const endpoint =
        mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        mode === "login"
          ? { email, password }
          : { email, password, displayName };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Thao tác tài khoản thất bại.");
        return;
      }

      await refreshUser();
      setPassword("");
      showToast(
        mode === "login" ? "Đăng nhập thành công." : "Đăng ký tài khoản thành công.",
        "success"
      );
    } catch {
      setError("Không thể kết nối máy chủ xác thực.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    await refreshUser();
    showToast("Đã đăng xuất.", "info");
  };

  const handleDeleteAccount = async () => {
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/me", { method: "DELETE" });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        showToast(data.error || "Không thể xoá tài khoản.", "danger");
        return;
      }
      await refreshUser();
      setDeleteConfirmOpen(false);
      showToast(
        data.message || "Đã xoá tài khoản và dữ liệu tạm thời.",
        "success"
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (user) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-[13px] border border-[var(--primary-accent)]/30 bg-[var(--primary-accent)]/12 text-[var(--primary-accent)]">
            <UserCheck className="h-[22px] w-[22px]" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-[19px] font-bold">Tài khoản &amp; Quyền riêng tư</h1>
            <p className="text-[12.5px] text-[var(--text-secondary)]">
              Quản lý phiên đăng nhập và dữ liệu cá nhân
            </p>
          </div>
        </div>

        <div className="paper-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[18px] font-bold">{user.displayName}</div>
              <div className="text-[13.5px] text-[var(--text-secondary)]">
                {user.email}
              </div>
            </div>
            <StatusBadge
              label={user.role === "admin" ? "Quản trị viên (Admin)" : "Thành viên"}
              tone={user.role === "admin" ? "info" : "success"}
            />
          </div>

          <div className="text-[12.5px] text-[var(--text-muted)]">
            Ngày tạo: {formatDateTime(user.createdAt)}
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={async () => {
                const res = await deletePrivacyData();
                showToast(res.message, res.ok ? "success" : "danger");
              }}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 text-[13.5px] font-semibold hover:bg-[var(--surface-sunken)]"
            >
              <Eraser className="h-4 w-4" aria-hidden="true" />
              <span>Xoá dữ liệu ảnh/video tạm</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 text-[13.5px] font-semibold hover:bg-[var(--surface-sunken)]"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Đăng xuất</span>
            </button>

            <button
              type="button"
              onClick={() => setDeleteConfirmOpen(true)}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-[var(--status-danger)] px-4 text-[13.5px] font-semibold text-white hover:opacity-90"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Xoá tài khoản</span>
            </button>
          </div>
        </div>

        {deleteConfirmOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1317]/60 p-4 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-title"
          >
            <div className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-2xl">
              <div className="flex items-center gap-2 text-[var(--status-danger)]">
                <ShieldAlert className="h-5 w-5" />
                <h2 id="delete-account-title" className="text-[17px] font-bold">
                  Xác nhận xoá tài khoản?
                </h2>
              </div>
              <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                Tài khoản và dữ liệu media tạm thời sẽ bị xoá vĩnh viễn.
              </p>
              <div className="mt-5 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setDeleteConfirmOpen(false)}
                  className="rounded-xl px-4 py-2 text-[13.5px] font-semibold text-[var(--primary-accent)] hover:bg-[var(--primary-accent)]/10"
                >
                  Huỷ
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleDeleteAccount}
                  className="rounded-xl bg-[var(--status-danger)] px-4 py-2 text-[13.5px] font-semibold text-white hover:opacity-90"
                >
                  Xoá tài khoản
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-5">
      <div className="text-center">
        <h1 className="text-[22px] font-bold">
          {mode === "login" ? "Đăng nhập tài khoản" : "Đăng ký tài khoản mới"}
        </h1>
        <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
          Tài khoản đầu tiên đăng ký trên hệ thống sẽ có quyền Quản trị (Admin)
          để phân quyền RBAC.
        </p>
      </div>

      {error && <ErrorBanner message={error} />}

      <div className="paper-card p-6 space-y-4">
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-[var(--surface-sunken)] p-1">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`rounded-lg py-2 text-[13.5px] font-semibold transition-colors ${
              mode === "login"
                ? "bg-[var(--surface-elevated)] text-[var(--primary-accent)] shadow-xs"
                : "text-[var(--text-secondary)]"
            }`}
          >
            Đăng nhập
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setError(null);
            }}
            className={`rounded-lg py-2 text-[13.5px] font-semibold transition-colors ${
              mode === "register"
                ? "bg-[var(--surface-elevated)] text-[var(--primary-accent)] shadow-xs"
                : "text-[var(--text-secondary)]"
            }`}
          >
            Đăng ký
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === "register" && (
            <div>
              <label
                htmlFor="auth-name"
                className="mb-1 block text-[13px] font-semibold text-[var(--text-secondary)]"
              >
                Tên hiển thị
              </label>
              <input
                id="auth-name"
                type="text"
                required
                minLength={2}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Nguyễn Văn A"
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-[14px]"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-1 block text-[13px] font-semibold text-[var(--text-secondary)]"
            >
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-[14px]"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1 block text-[13px] font-semibold text-[var(--text-secondary)]"
            >
              Mật khẩu
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Tối thiểu 6 ký tự"
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-[14px]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary-accent)] text-[14.5px] font-semibold text-white hover:bg-[var(--primary-pressed)] disabled:opacity-60"
          >
            {mode === "login" ? (
              <LogIn className="h-4 w-4" aria-hidden="true" />
            ) : (
              <UserPlus className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {submitting
                ? "Đang xử lý..."
                : mode === "login"
                ? "Đăng nhập"
                : "Tạo tài khoản"}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}
