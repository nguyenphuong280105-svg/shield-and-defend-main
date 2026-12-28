"use client";

import React, { useState } from "react";
import { Check, Copy, Link2, ShieldCheck } from "lucide-react";
import { formatPercent } from "@/lib/formatters";
import { useAppStore } from "@/lib/store";

export type StatusTone = "success" | "danger" | "warning" | "info" | "neutral";

const TONE_STYLES: Record<StatusTone, string> = {
  success: "bg-[#2C7A52]/12 text-[#2C7A52] border-[#2C7A52]/40",
  danger: "bg-[#A8261C]/12 text-[#A8261C] border-[#A8261C]/40",
  warning: "bg-[#8A5A12]/12 text-[#8A5A12] border-[#8A5A12]/40",
  info: "bg-[#175A6B]/12 text-[#175A6B] border-[#175A6B]/40",
  neutral: "bg-[#4A5860]/12 text-[#4A5860] border-[#4A5860]/35",
};

const DOT_STYLES: Record<StatusTone, string> = {
  success: "bg-[#2C7A52]",
  danger: "bg-[#A8261C]",
  warning: "bg-[#8A5A12]",
  info: "bg-[#175A6B]",
  neutral: "bg-[#4A5860]",
};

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
  toneColor = "#175A6B",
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
        <span className="text-[13.5px] font-medium text-[#4A5860]">{label}</span>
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
        className="h-1.5 w-full overflow-hidden rounded-full bg-[#E6DDCD]"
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
    <div className="flex items-center gap-3 rounded-xl border border-[#E6DDCD] bg-[#F0E9DC] px-4 py-3.5">
      <Link2 className="h-[18px] w-[18px] shrink-0 text-[#175A6B]" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className="text-[12px] font-semibold tracking-wide text-[#5F6A71]">
          {label}
        </div>
        <div className="font-mono-code mt-1 break-all text-[12px] leading-snug text-[#1D2930]">
          {hashId}
        </div>
      </div>
      <button
        type="button"
        onClick={handleCopy}
        title="Sao chép"
        aria-label="Sao chép mã kiểm toán"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#4A5860] transition-colors hover:bg-[#E6DDCD]/70 hover:text-[#1D2930]"
      >
        {copied ? (
          <Check className="h-[18px] w-[18px] text-[#2C7A52]" />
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
      className="animate-seal-stamp shrink-0 rounded-full border-[3px] border-[#B23A2E] bg-[#B23A2E]/6 p-1 select-none"
      style={{ width: size, height: size }}
      aria-label={label}
    >
      <div className="flex h-full w-full flex-col items-center justify-center rounded-full border border-[#B23A2E]/70 px-1.5 text-center">
        <ShieldCheck
          className="text-[#B23A2E]"
          style={{ width: size * 0.2, height: size * 0.2 }}
          aria-hidden="true"
        />
        <span
          className="mt-0.5 font-bold uppercase leading-[1.15] tracking-wide text-[#B23A2E]"
          style={{ fontSize: size * 0.11 }}
        >
          {label}
        </span>
        <span
          className="mt-0.5 font-semibold uppercase tracking-widest text-[#B23A2E]/85"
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
        <h2 className="text-[17px] font-bold text-[#1D2930]">{title}</h2>
        <p className="mt-0.5 text-[12.5px] text-[#5F6A71]">{subtitle}</p>
      </div>
      {right}
    </div>
  );
}
