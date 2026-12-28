"use client";

import React, { useEffect, useState } from "react";
import { Save, Server, X } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { validateBackendUrl } from "@/lib/validation";

export function BackendConfigModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { config, updateConfig, showToast } = useAppStore();
  const [baseUrl, setBaseUrl] = useState(config.baseUrl);
  const [mockMode, setMockMode] = useState(config.mockMode);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setBaseUrl(config.baseUrl);
      setMockMode(config.mockMode);
      setError(null);
    }
  }, [open, config]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = baseUrl.trim();
    if (!mockMode) {
      const check = validateBackendUrl(trimmed);
      if (!check.valid) {
        setError(
          check.error ?? "URL không hợp lệ. Ví dụ: http://192.168.1.20:8000"
        );
        return;
      }
    }

    setSaving(true);
    await updateConfig({ baseUrl: trimmed || config.baseUrl, mockMode });
    setSaving(false);
    showToast("Đã cập nhật cấu hình kết nối.", "success");
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#12171A]/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="backend-config-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-t-[20px] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-2xl sm:rounded-[20px]">
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[var(--border-subtle)] sm:hidden" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="backend-config-title"
              className="text-[18px] font-bold text-[var(--text-primary)]"
            >
              Cấu hình máy chủ FastAPI
            </h2>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
              Nhập địa chỉ backend FastAPI (ví dụ{" "}
              <code className="font-mono-code text-[12px] text-[var(--primary-accent)]">
                http://127.0.0.1:8000
              </code>{" "}
              hoặc IP LAN{" "}
              <code className="font-mono-code text-[12px] text-[var(--primary-accent)]">
                http://192.168.1.20:8000
              </code>
              ). Yêu cầu kiểm tra được thực hiện qua máy chủ web.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cấu hình"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-sunken)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} noValidate className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="fastapi-base-url"
              className="mb-1.5 block text-[13px] font-semibold text-[#4A5860]"
            >
              Base URL
            </label>
            <div className="relative">
              <Server
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#5F6A71]"
                aria-hidden="true"
              />
              <input
                id="fastapi-base-url"
                type="text"
                inputMode="url"
                autoComplete="url"
                value={baseUrl}
                disabled={mockMode || saving}
                onChange={(e) => {
                  setBaseUrl(e.target.value);
                  setError(null);
                }}
                placeholder="http://localhost:8000"
                className="w-full rounded-xl border border-[#CFC3AE] bg-white py-3 pr-4 pl-10 text-[14px] text-[#1D2930] placeholder:text-[#5F6A71] disabled:cursor-not-allowed disabled:bg-[#F0E9DC] disabled:text-[#5F6A71]"
              />
            </div>
            {error && (
              <p className="mt-1.5 text-[12.5px] font-medium text-[#A8261C]" role="alert">
                {error}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between gap-4 rounded-xl border border-[#E6DDCD] bg-[#F0E9DC]/55 px-4 py-3">
            <div>
              <label
                htmlFor="mock-mode-toggle"
                className="block text-[14.5px] font-semibold text-[#1D2930]"
              >
                Chế độ mô phỏng
              </label>
              <p className="text-[12.5px] text-[#4A5860]">
                Trả về dữ liệu mẫu khi chưa có backend.
              </p>
            </div>
            <button
              id="mock-mode-toggle"
              type="button"
              role="switch"
              aria-checked={mockMode}
              onClick={() => {
                setMockMode((v) => !v);
                setError(null);
              }}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                mockMode
                  ? "border-[#175A6B] bg-[#175A6B]"
                  : "border-[#CFC3AE] bg-[#E6DDCD]"
              }`}
            >
              <span
                className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  mockMode ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="flex h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#175A6B] px-5 text-[15px] font-semibold text-white transition-colors hover:bg-[#104652] disabled:opacity-60"
          >
            <Save className="h-[18px] w-[18px]" aria-hidden="true" />
            <span>{saving ? "Đang lưu..." : "Lưu cấu hình"}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
