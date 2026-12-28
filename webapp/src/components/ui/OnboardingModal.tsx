"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  History,
  ScanFace,
  Sparkles,
  X,
} from "lucide-react";

const STEPS = [
  {
    icon: Sparkles,
    color: "var(--primary-accent)",
    title: "1. Bảo vệ ảnh chân dung (Shield)",
    body: "Tải lên một hoặc nhiều ảnh chân dung, chọn thuật toán FGSM hoặc PGD và mức nhiễu ε. Hệ thống đo PSNR, SSIM và tỷ lệ đánh lừa trên mô hình kiểm chứng độc lập, cho phép phóng to, xem bản đồ nhiễu và tải ZIP.",
  },
  {
    icon: ScanFace,
    color: "var(--secondary-accent)",
    title: "2. Xác thực thực thể sống (Defend eKYC)",
    body: "Đồng ý thu dữ liệu phiên, giữ mặt trong khung oval đủ sáng 10–30 giây và đọc to mã thử thách. Hệ thống đo nhịp sống rPPG (POS/CHROM) và đồng bộ khẩu hình – giọng đọc.",
  },
  {
    icon: History,
    color: "var(--status-success)",
    title: "3. Nhật ký Hash-chain & Báo cáo PDF",
    body: "Mọi phiên được nối chuỗi SHA-256 chỉ đọc phía máy chủ. Bạn có thể xuất báo cáo PDF, lọc CSV hoặc kiểm tra tính toàn vẹn của mã hash trên trang /verify công khai.",
  },
];

export function OnboardingModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (!open) return;
    setStep(0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const current = STEPS[step];
  const Icon = current.icon;
  const isLast = step === STEPS.length - 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1317]/65 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-[11.5px] font-bold uppercase tracking-wider text-[var(--primary-accent)]">
              Hướng dẫn lần đầu ({step + 1}/{STEPS.length})
            </span>
            <h2
              id="onboarding-title"
              className="mt-1 text-[19px] font-bold text-[var(--text-primary)]"
            >
              Chào mừng đến với Defend &amp; Shield
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hướng dẫn"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-sunken)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-5">
          <div
            className="flex h-11 w-11 items-center justify-center rounded-xl text-white"
            style={{ backgroundColor: current.color }}
          >
            <Icon className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="mt-3.5 text-[16px] font-bold text-[var(--text-primary)]">
            {current.title}
          </h3>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
            {current.body}
          </p>
        </div>

        <div className="mt-5 flex items-center justify-between gap-3">
          <div className="flex gap-1.5">
            {STEPS.map((s, idx) => (
              <button
                key={s.title}
                type="button"
                aria-label={`Bước ${idx + 1}`}
                onClick={() => setStep(idx)}
                className={`h-2 rounded-full transition-all ${
                  idx === step
                    ? "w-6 bg-[var(--primary-accent)]"
                    : "w-2 bg-[var(--border-strong)]"
                }`}
              />
            ))}
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-3.5 py-2 text-[13.5px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-sunken)]"
            >
              Bỏ qua
            </button>
            <button
              type="button"
              onClick={() => {
                if (isLast) onClose();
                else setStep((s) => s + 1);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary-accent)] px-4 py-2 text-[13.5px] font-semibold text-white hover:bg-[var(--primary-pressed)]"
            >
              {isLast ? (
                <>
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>Bắt đầu sử dụng</span>
                </>
              ) : (
                <>
                  <span>Tiếp theo</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
