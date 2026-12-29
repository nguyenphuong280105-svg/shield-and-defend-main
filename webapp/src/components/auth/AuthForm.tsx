"use client";

import React, { useState } from "react";
import { Eye, EyeOff, KeyRound, LogIn, UserPlus } from "lucide-react";
import { useAppStore } from "@/lib/store";
import type { AuthUser } from "@/lib/types";
import { ErrorBanner } from "@/components/ui/Primitives";

export type AuthMode = "login" | "register" | "forgot";

export function AuthForm({
  initialMode = "login",
  redirectOnSuccess = true,
}: {
  initialMode?: AuthMode;
  redirectOnSuccess?: boolean;
}) {
  const { refreshUser, showToast } = useAppStore();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setInfoMessage(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setSubmitting(true);

    try {
      if (mode === "forgot") {
        const res = await fetch("/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        });
        const data = (await res.json()) as {
          message?: string;
          error?: string;
        };
        if (!res.ok) {
          setError(data.error || "Không thể xử lý yêu cầu.");
          return;
        }
        setInfoMessage(
          data.message ||
            "Nếu email tồn tại, yêu cầu đặt lại mật khẩu đã được ghi nhận."
        );
        return;
      }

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
      const data = (await res.json()) as {
        user?: AuthUser;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Thao tác tài khoản thất bại.");
        return;
      }

      await refreshUser();
      setPassword("");
      showToast(
        mode === "login"
          ? "Đăng nhập thành công."
          : "Đăng ký tài khoản khách thành công.",
        "success"
      );

      if (redirectOnSuccess && data.user && typeof window !== "undefined") {
        window.location.assign(data.user.role === "admin" ? "/admin" : "/app");
      }
    } catch {
      setError("Không thể kết nối máy chủ xác thực.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md space-y-5">
      <div className="text-center">
        <h1 className="text-[22px] font-bold">
          {mode === "login"
            ? "Đăng nhập tài khoản"
            : mode === "register"
            ? "Đăng ký tài khoản khách"
            : "Quên mật khẩu"}
        </h1>
        <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
          {mode === "login"
            ? "Đăng nhập chung cho tài khoản khách và quản trị viên."
            : mode === "register"
            ? "Tài khoản mới mặc định có vai trò Khách để bảo vệ ảnh và lưu lịch sử cá nhân."
            : "Nhập email để gửi yêu cầu đặt lại mật khẩu."}
        </p>
      </div>

      {error && <ErrorBanner message={error} />}

      {infoMessage && (
        <div
          role="status"
          className="border border-[var(--primary-accent)] bg-[var(--surface-card)] px-4 py-3 text-[13px] text-[var(--text-primary)]"
        >
          {infoMessage}
        </div>
      )}

      <div className="paper-card p-6 space-y-4">
        <div className="grid grid-cols-2 border border-[var(--border-subtle)] bg-[var(--surface-sunken)]">
          <button
            type="button"
            onClick={() => switchMode("login")}
            className={`py-2 text-[13.5px] font-semibold transition-colors ${
              mode === "login"
                ? "bg-[var(--surface-elevated)] text-[var(--primary-accent)]"
                : "text-[var(--text-secondary)]"
            }`}
          >
            Đăng nhập
          </button>
          <button
            type="button"
            onClick={() => switchMode("register")}
            className={`border-l border-[var(--border-subtle)] py-2 text-[13.5px] font-semibold transition-colors ${
              mode === "register"
                ? "bg-[var(--surface-elevated)] text-[var(--primary-accent)]"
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
                className="w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-[14px] text-[var(--text-primary)]"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-1 block text-[13px] font-semibold text-[var(--text-secondary)]"
            >
              {mode === "login" ? "Email hoặc tên đăng nhập" : "Email"}
            </label>
            <input
              id="auth-email"
              type={mode === "login" ? "text" : "email"}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={mode === "login" ? "admin hoặc ban@example.com" : "ban@example.com"}
              className="w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-[14px] text-[var(--text-primary)]"
            />
          </div>

          {mode !== "forgot" && (
            <div>
              <label
                htmlFor="auth-password"
                className="mb-1 block text-[13px] font-semibold text-[var(--text-secondary)]"
              >
                Mật khẩu
              </label>
              <div className="relative flex items-center">
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  className="w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2.5 pr-11 text-[14px] text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  className="absolute right-0 flex h-full w-10 items-center justify-center border-l border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          )}

          {mode === "login" && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => switchMode("forgot")}
                className="text-[12.5px] font-semibold text-[var(--primary-accent)] hover:underline"
              >
                Quên mật khẩu?
              </button>
            </div>
          )}

          {mode === "forgot" && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => switchMode("login")}
                className="text-[12.5px] font-semibold text-[var(--primary-accent)] hover:underline"
              >
                Quay lại đăng nhập
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex h-11 w-full items-center justify-center gap-2 bg-[var(--primary-accent)] text-[14.5px] font-semibold text-white transition-colors hover:bg-[var(--primary-pressed)] disabled:opacity-60"
          >
            {mode === "login" ? (
              <LogIn className="h-4 w-4" aria-hidden="true" />
            ) : mode === "register" ? (
              <UserPlus className="h-4 w-4" aria-hidden="true" />
            ) : (
              <KeyRound className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {submitting
                ? "Đang xử lý..."
                : mode === "login"
                ? "Đăng nhập"
                : mode === "register"
                ? "Tạo tài khoản khách"
                : "Gửi yêu cầu đặt lại"}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}
