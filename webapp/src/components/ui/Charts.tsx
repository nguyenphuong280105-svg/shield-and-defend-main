"use client";

import React from "react";
import type { AuditLogItem } from "@/lib/types";

interface DailyBucket {
  dateKey: string;
  label: string;
  shieldCount: number;
  passCount: number;
  fakeCount: number;
  inconclusiveCount: number;
}

export function buildDailyBuckets(
  items: AuditLogItem[],
  days = 7,
  now = new Date()
): DailyBucket[] {
  const buckets: DailyBucket[] = [];
  const map = new Map<string, DailyBucket>();

  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const key = `${yyyy}-${mm}-${dd}`;
    const b: DailyBucket = {
      dateKey: key,
      label: `${dd}/${mm}`,
      shieldCount: 0,
      passCount: 0,
      fakeCount: 0,
      inconclusiveCount: 0,
    };
    buckets.push(b);
    map.set(key, b);
  }

  for (const item of items) {
    const d = new Date(item.timestamp);
    if (Number.isNaN(d.getTime())) continue;
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const bucket = map.get(`${yyyy}-${mm}-${dd}`);
    if (!bucket) continue;

    if (item.type === "shield") {
      bucket.shieldCount += 1;
    } else if (item.status === "pass") {
      bucket.passCount += 1;
    } else if (item.status === "fake" || item.status === "failed") {
      bucket.fakeCount += 1;
    } else {
      bucket.inconclusiveCount += 1;
    }
  }

  return buckets;
}

export function ActivityTimelineChart({ items }: { items: AuditLogItem[] }) {
  const buckets = buildDailyBuckets(items, 7);
  const maxVal = Math.max(
    1,
    ...buckets.map(
      (b) => b.shieldCount + b.passCount + b.fakeCount + b.inconclusiveCount
    )
  );

  const chartW = 560;
  const chartH = 190;
  const padL = 28;
  const padR = 12;
  const padT = 14;
  const padB = 28;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;
  const groupW = innerW / buckets.length;
  const barW = Math.min(24, groupW * 0.42);

  return (
    <div className="space-y-3">
      <svg
        viewBox={`0 0 ${chartW} ${chartH}`}
        className="w-full h-48 overflow-visible"
        role="img"
        aria-label="Biểu đồ số ảnh bảo vệ và kết quả xác thực 7 ngày qua"
      >
        {[0, 0.5, 1].map((ratio) => {
          const y = padT + innerH * (1 - ratio);
          const val = Math.round(maxVal * ratio);
          return (
            <g key={ratio}>
              <line
                x1={padL}
                y1={y}
                x2={chartW - padR}
                y2={y}
                stroke="var(--border-subtle)"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 6}
                y={y + 3}
                textAnchor="end"
                fontSize="10"
                fill="var(--text-muted)"
              >
                {val}
              </text>
            </g>
          );
        })}

        {buckets.map((b, idx) => {
          const cx = padL + groupW * idx + groupW / 2;
          const shieldH = (b.shieldCount / maxVal) * innerH;
          const passH = (b.passCount / maxVal) * innerH;
          const fakeH = (b.fakeCount / maxVal) * innerH;
          const incH = (b.inconclusiveCount / maxVal) * innerH;

          return (
            <g key={b.dateKey}>
              {/* Shield bar (left) */}
              {b.shieldCount > 0 && (
                <rect
                  x={cx - barW - 2}
                  y={padT + innerH - shieldH}
                  width={barW}
                  height={Math.max(3, shieldH)}
                  rx={4}
                  fill="var(--primary-accent)"
                >
                  <title>{`${b.label}: ${b.shieldCount} ảnh Shield`}</title>
                </rect>
              )}

              {/* eKYC stacked bar (right) */}
              {b.passCount > 0 && (
                <rect
                  x={cx + 2}
                  y={padT + innerH - passH}
                  width={barW}
                  height={Math.max(3, passH)}
                  rx={4}
                  fill="var(--status-success)"
                >
                  <title>{`${b.label}: ${b.passCount} eKYC hợp lệ`}</title>
                </rect>
              )}
              {b.inconclusiveCount > 0 && (
                <rect
                  x={cx + 2}
                  y={padT + innerH - passH - incH}
                  width={barW}
                  height={Math.max(3, incH)}
                  rx={4}
                  fill="var(--status-warning)"
                >
                  <title>{`${b.label}: ${b.inconclusiveCount} chưa kết luận`}</title>
                </rect>
              )}
              {b.fakeCount > 0 && (
                <rect
                  x={cx + 2}
                  y={padT + innerH - passH - incH - fakeH}
                  width={barW}
                  height={Math.max(3, fakeH)}
                  rx={4}
                  fill="var(--status-danger)"
                >
                  <title>{`${b.label}: ${b.fakeCount} giả mạo / lỗi`}</title>
                </rect>
              )}

              <text
                x={cx}
                y={chartH - 6}
                textAnchor="middle"
                fontSize="10.5"
                fill="var(--text-muted)"
              >
                {b.label}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="flex flex-wrap gap-4 text-[12px] text-[var(--text-secondary)]">
        <LegendDot color="var(--primary-accent)" label="Ảnh đã bảo vệ (Shield)" />
        <LegendDot color="var(--status-success)" label="eKYC Hợp lệ" />
        <LegendDot color="var(--status-warning)" label="Chưa kết luận" />
        <LegendDot color="var(--status-danger)" label="Giả mạo / Lỗi" />
      </div>
    </div>
  );
}

export function VerdictDistributionChart({ items }: { items: AuditLogItem[] }) {
  const shield = items.filter((i) => i.type === "shield").length;
  const pass = items.filter((i) => i.type === "ekyc" && i.status === "pass").length;
  const warn = items.filter(
    (i) => i.type === "ekyc" && i.status === "inconclusive"
  ).length;
  const danger = items.filter(
    (i) => i.type === "ekyc" && (i.status === "fake" || i.status === "failed")
  ).length;

  const total = shield + pass + warn + danger;
  const segments = [
    { label: "Bảo vệ ảnh (Shield)", count: shield, color: "var(--primary-accent)" },
    { label: "eKYC Hợp lệ", count: pass, color: "var(--status-success)" },
    { label: "Chưa kết luận", count: warn, color: "var(--status-warning)" },
    { label: "Giả mạo / Lỗi", count: danger, color: "var(--status-danger)" },
  ];

  const r = 46;
  const c = 2 * Math.PI * r;
  let acc = 0;

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <div className="relative h-32 w-32 shrink-0">
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
          <circle
            cx="60"
            cy="60"
            r={r}
            fill="none"
            stroke="var(--border-subtle)"
            strokeWidth="12"
          />
          {total > 0 &&
            segments.map((seg) => {
              if (seg.count === 0) return null;
              const dash = (seg.count / total) * c;
              const offset = -acc;
              acc += dash;
              return (
                <circle
                  key={seg.label}
                  cx="60"
                  cy="60"
                  r={r}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="12"
                  strokeDasharray={`${dash} ${c - dash}`}
                  strokeDashoffset={offset}
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono-code text-[20px] font-bold text-[var(--text-primary)]">
            {total}
          </span>
          <span className="text-[11px] text-[var(--text-muted)]">phiên</span>
        </div>
      </div>

      <div className="w-full flex-1 space-y-2">
        {segments.map((seg) => {
          const pct = total > 0 ? ((seg.count / total) * 100).toFixed(1) : "0.0";
          return (
            <div key={seg.label} className="flex items-center justify-between gap-2 text-[12.5px]">
              <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span>{seg.label}</span>
              </div>
              <span className="font-mono-code font-bold text-[var(--text-primary)]">
                {seg.count} ({pct}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className="h-2.5 w-2.5 rounded-full shrink-0"
        style={{ backgroundColor: color }}
      />
      <span>{label}</span>
    </span>
  );
}
