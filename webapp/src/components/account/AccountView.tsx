"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Eraser,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
} from "lucide-react";
import { formatDateTime } from "@/lib/formatters";
import { useAppStore } from "@/lib/store";
import { AuthForm } from "@/components/auth/AuthForm";
import { ErrorBanner, StatusBadge } from "@/components/ui/Primitives";

export function AccountView() {
  const { user, refreshUser, deletePrivacyData, showToast } = useAppStore();
  const [submitting, setSubmitting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSaving, setPwSaving] = useState(false);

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

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwSaving(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setPwError(data.error || "Không thể đổi mật khẩu.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      showToast(data.message || "Đã đổi mật khẩu thành công.", "success");
    } catch {
      setPwError("Không thể kết nối máy chủ.");
    } finally {
      setPwSaving(false);
    }
  };

  if (!user) {
    return <AuthForm initialMode="login" redirectOnSuccess />;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center border border-[var(--primary-accent)]/30 bg-[var(--primary-accent)]/12 text-[var(--primary-accent)]">
          <UserCheck className="h-[22px] w-[22px]" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-[19px] font-bold">Hồ sơ &amp; Quyền riêng tư</h1>
          <p className="text-[12.5px] text-[var(--text-secondary)]">
            Quản lý tài khoản, đổi mật khẩu và xoá dữ liệu cá nhân
          </p>
        </div>
      </div>

      {/* Profile Info */}
      <div className="paper-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[18px] font-bold">{user.displayName}</div>
            <div className="text-[13.5px] text-[var(--text-secondary)]">
              {user.email}
            </div>
          </div>
          <StatusBadge
            label={user.role === "admin" ? "Quản trị viên (Admin)" : "Khách"}
            tone={user.role === "admin" ? "info" : "success"}
          />
        </div>

        <div className="text-[12.5px] text-[var(--text-muted)]">
          Ngày tạo: {formatDateTime(user.createdAt)}
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          {user.role === "admin" && (
            <Link
              href="/admin"
              className="inline-flex h-11 items-center gap-2 bg-[var(--primary-accent)] px-4 text-[13.5px] font-semibold text-white hover:bg-[var(--primary-pressed)]"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Mở trang Quản trị (/admin)</span>
            </Link>
          )}

          <button
            type="button"
            onClick={async () => {
              const res = await deletePrivacyData();
              showToast(res.message, res.ok ? "success" : "danger");
            }}
            className="inline-flex h-11 items-center gap-2 border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 text-[13.5px] font-semibold hover:bg-[var(--surface-sunken)]"
          >
            <Eraser className="h-4 w-4" aria-hidden="true" />
            <span>Xoá dữ liệu ảnh/video tạm</span>
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex h-11 items-center gap-2 border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 text-[13.5px] font-semibold hover:bg-[var(--surface-sunken)]"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Đăng xuất</span>
          </button>

          <button
            type="button"
            onClick={() => setDeleteConfirmOpen(true)}
            className="inline-flex h-11 items-center gap-2 bg-[var(--status-danger)] px-4 text-[13.5px] font-semibold text-white hover:opacity-90"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Xoá tài khoản</span>
          </button>
        </div>
      </div>

      {/* Change Password */}
      <div className="paper-card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[var(--primary-accent)]" aria-hidden="true" />
            <h2 className="text-[16px] font-bold">Đổi mật khẩu</h2>
          </div>
          <button
            type="button"
            onClick={() => setShowPw((v) => !v)}
            className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--primary-accent)]"
          >
            {showPw ? (
              <>
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ẩn mật khẩu</span>
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Hiện mật khẩu</span>
              </>
            )}
          </button>
        </div>

        {pwError && <ErrorBanner message={pwError} />}

        <form onSubmit={handleChangePassword} className="space-y-3">
          <div>
            <label
              htmlFor="pw-current"
              className="mb-1 block text-[12.5px] font-semibold text-[var(--text-secondary)]"
            >
              Mật khẩu hiện tại
            </label>
            <input
              id="pw-current"
              type={showPw ? "text" : "password"}
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2 text-[14px] text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label
              htmlFor="pw-new"
              className="mb-1 block text-[12.5px] font-semibold text-[var(--text-secondary)]"
            >
              Mật khẩu mới (tối thiểu 6 ký tự)
            </label>
            <input
              id="pw-new"
              type={showPw ? "text" : "password"}
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2 text-[14px] text-[var(--text-primary)]"
            />
          </div>
          <button
            type="submit"
            disabled={pwSaving}
            className="inline-flex h-10 items-center gap-2 bg-[var(--primary-accent)] px-4 text-[13.5px] font-semibold text-white hover:bg-[var(--primary-pressed)] disabled:opacity-60"
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            <span>{pwSaving ? "Đang cập nhật..." : "Lưu mật khẩu mới"}</span>
          </button>
        </form>
      </div>

      {deleteConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1317]/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
        >
          <div className="w-full max-w-sm border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6">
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
                className="border border-[var(--border-strong)] px-4 py-2 text-[13.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-sunken)]"
              >
                Huỷ
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleDeleteAccount}
                className="bg-[var(--status-danger)] px-4 py-2 text-[13.5px] font-semibold text-white hover:opacity-90"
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
