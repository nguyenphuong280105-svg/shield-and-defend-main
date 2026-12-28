"use client";

import React, { useState } from "react";
import { AlertCircle, Check, Copy, Link2, ShieldCheck } from "lucide-react";
import { formatPercent } from "@/lib/formatters";
import { useAppStore } from "@/lib/store";

export type StatusTone = "success" | "danger" | "warning" | "info" | "neutral";

const TONE_STYLES: Record<StatusTone, string> = {
  success:
    "bg-[#2C7A52]/12 text-[var(--status-success)] border-[#2C7A52]/40",
  danger:
    "bg-[#A8261C]/12 text-[var(--status-danger)] border-[#A8261C]/40",
  warning:
    "bg-[#8A5A12]/12 text-[var(--status-warning)] border-[#8A5A12]/40",
  info: "bg-[#175A6B]/12 text-[var(--primary-accent)] border-[#175A6B]/40",
  neutral:
    "bg-[#4A5860]/12 text-[var(--text-secondary)] border-[#4A5860]/35",
};

const DOT_STYLES: Record<StatusTone, string> = {
  success: "bg-[var(--status-success)]",
  danger: "bg-[var(--status-danger)]",
  warning: "bg-[var(--status-warning)]",
  info: "bg-[var(--primary-accent)]",
  neutral: "bg-[var(--text-secondary)]",
};

export function AppCard({
  children,
  className = "",
  variant = "default",
}: {
  children: React.ReactNode;
  className?: string;
  variant?: "default" | "hero";
}) {
  return (
    <div
      className={`${
        variant === "hero" ? "hero-paper-card" : "paper-card"
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function AppButton({
  children,
  variant = "primary",
  size = "md",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "outline" | "danger" | "ghost";
  size?: "sm" | "md" | "lg";
}) {
  const variantCls =
    variant === "primary"
      ? "bg-[var(--primary-accent)] text-white hover:bg-[var(--primary-pressed)] disabled:bg-[var(--border-subtle)] disabled:text-[var(--text-muted)]"
      : variant === "secondary"
      ? "bg-[var(--secondary-accent)] text-white hover:opacity-90 disabled:opacity-50"
      : variant === "danger"
      ? "bg-[var(--status-danger)] text-white hover:opacity-90 disabled:opacity-50"
      : variant === "outline"
      ? "border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--text-primary)] hover:bg-[var(--surface-sunken)] disabled:opacity-50"
      : "text-[var(--primary-accent)] hover:bg-[var(--primary-accent)]/10 disabled:opacity-50";

  const sizeCls =
    size === "sm"
      ? "h-9 px-3 text-[13px] rounded-lg"
      : size === "lg"
      ? "h-[52px] px-5 text-[15px] rounded-xl"
      : "h-11 px-4 text-[14px] rounded-xl";

  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-2 font-semibold transition-colors disabled:cursor-not-allowed ${variantCls} ${sizeCls} ${className}`}
    >
      {children}
    </button>
  );
}

export function StatusBadge({
  label,
  tone = "neutral",
  icon,
  compact = false,
}: {
  label: string;
  tone?: StatusTone;
  icon?: React.ReactNode;
  compact?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold whitespace-nowrap ${
        TONE_STYLES[tone]
      } ${compact ? "px-2.5 py-1 text-[11.5px]" : "px-3 py-1 text-[12.5px]"}`}
    >
      {icon ? (
        <span className="shrink-0 flex items-center">{icon}</span>
      ) : (
        <span
          className={`h-1.5 w-1.5 rounded-full shrink-0 ${DOT_STYLES[tone]}`}
          aria-hidden="true"
        />
      )}
      <span>{label}</span>
    </span>
  );
}

export function ScoreBar({
  label,
  value,
  toneColor = "var(--primary-accent)",
  showPercent = true,
}: {
  label: string;
  value: number;
  toneColor?: string;
  showPercent?: boolean;
}) {
  const clamped = Math.min(1, Math.max(0, value));
  const pct = clamped * 100;
  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-[13.5px] font-medium text-[var(--text-secondary)]">
          {label}
        </span>
        {showPercent && (
          <span
            className="font-mono-code text-[13px] font-bold"
            style={{ color: toneColor }}
          >
            {formatPercent(clamped)}
          </span>
        )}
      </div>
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]"
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{ width: `${pct}%`, backgroundColor: toneColor }}
        />
      </div>
    </div>
  );
}

export function HashIdCard({
  hashId,
  label = "Mã kiểm toán",
}: {
  hashId: string;
  label?: string;
}) {
  const { showToast } = useAppStore();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(hashId);
      setCopied(true);
      showToast("Đã sao chép Hash-chain ID.", "success");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast("Không thể sao chép vào clipboard.", "warning");
    }
  };

  return (
    <div className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-4 py-3.5">
      <Link2
        className="h-[18px] w-[18px] shrink-0 text-[var(--primary-accent)]"
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <div className="text-[12px] font-semibold tracking-wide text-[var(--text-muted)]">
          {label}
        </div>
        <div className="font-mono-code mt-1 break-all text-[12px] leading-snug text-[var(--text-primary)]">
          {hashId}
        </div>
      </div>
      <button
        type="button"
        onClick={handleCopy}
        title="Sao chép"
        aria-label="Sao chép mã kiểm toán"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--border-subtle)]/70 hover:text-[var(--text-primary)]"
      >
        {copied ? (
          <Check className="h-[18px] w-[18px] text-[var(--status-success)]" />
        ) : (
          <Copy className="h-[18px] w-[18px]" />
        )}
      </button>
    </div>
  );
}

export function SealStamp({
  label,
  sublabel = "DEFEND & SHIELD",
  size = 86,
}: {
  label: string;
  sublabel?: string;
  size?: number;
}) {
  return (
    <div
      className="animate-seal-stamp shrink-0 rounded-full border-[3px] border-[var(--seal-red)] bg-[var(--seal-red)]/6 p-1 select-none"
      style={{ width: size, height: size }}
      aria-label={label}
    >
      <div className="flex h-full w-full flex-col items-center justify-center rounded-full border border-[var(--seal-red)]/70 px-1.5 text-center">
        <ShieldCheck
          className="text-[var(--seal-red)]"
          style={{ width: size * 0.2, height: size * 0.2 }}
          aria-hidden="true"
        />
        <span
          className="mt-0.5 font-bold uppercase leading-[1.15] tracking-wide text-[var(--seal-red)]"
          style={{ fontSize: size * 0.11 }}
        >
          {label}
        </span>
        <span
          className="mt-0.5 font-semibold uppercase tracking-widest text-[var(--seal-red)]/85"
          style={{ fontSize: size * 0.068 }}
        >
          {sublabel}
        </span>
      </div>
    </div>
  );
}

export function SectionTitle({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex items-end justify-between gap-4">
      <div>
        <h2 className="text-[17px] font-bold text-[var(--text-primary)]">
          {title}
        </h2>
        <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
          {subtitle}
        </p>
      </div>
      {right}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="paper-card flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-[var(--text-muted)]">
        {icon}
      </div>
      <p className="mt-3.5 text-[15px] font-semibold text-[var(--text-secondary)]">
        {title}
      </p>
      <p className="mt-1 max-w-md text-[12.5px] text-[var(--text-muted)]">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 p-3.5 text-[13px] text-[var(--status-danger)]"
    >
      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">{message}</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg border border-[var(--status-danger)]/40 px-3 py-1 text-[12px] font-semibold hover:bg-[var(--status-danger)]/15"
        >
          Thử lại
        </button>
      )}
    </div>
  );
}

export function LoadingSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="paper-card space-y-3 p-4" aria-busy="true">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="h-14 animate-pulse rounded-xl bg-[var(--border-subtle)]/55"
        />
      ))}
    </div>
  );
}
