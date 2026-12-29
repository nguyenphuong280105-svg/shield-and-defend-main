"use client";

import React from "react";

export type ScannerPhase = "idle" | "ready" | "scanning" | "warning";

export function getPhaseMeta(phase: ScannerPhase): {
  stageColor: string;
  lightColor: string;
  label: string;
} {
  switch (phase) {
    case "idle":
      return {
        stageColor: "#5FBFA8",
        lightColor: "#175A6B",
        label: "Sẵn sàng",
      };
    case "ready":
      return {
        stageColor: "#5FBFA8",
        lightColor: "#2C7A52",
        label: "Đã căn chỉnh",
      };
    case "scanning":
      return {
        stageColor: "#5FBFA8",
        lightColor: "#175A6B",
        label: "Đang quét",
      };
    case "warning":
      return {
        stageColor: "#E0B05C",
        lightColor: "#8A5A12",
        label: "Cần điều chỉnh",
      };
  }
}

export function ScannerOverlay({
  phase,
  progress,
  children,
}: {
  phase: ScannerPhase;
  progress: number;
  children: React.ReactNode;
}) {
  const { stageColor } = getPhaseMeta(phase);
  const clamped = Math.min(1, Math.max(0, progress));

  // Circle geometry in viewBox 0..200
  const r = 93;
  const circumference = 2 * Math.PI * r;
  const progressOffset = circumference * (1 - clamped);

  return (
    <div className="relative aspect-square w-full max-w-[380px] mx-auto">
      <div className="face-guide-frame absolute inset-2 overflow-hidden rounded-full bg-[#12171A]">
        {children}
      </div>

      <svg
        viewBox="0 0 200 200"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        {/* Subtle outer halo */}
        <circle
          cx="100"
          cy="100"
          r={r}
          fill="none"
          stroke={stageColor}
          strokeOpacity="0.08"
          strokeWidth="6"
        />

        {/* Dashed scanner ring */}
        <circle
          cx="100"
          cy="100"
          r={r}
          fill="none"
          stroke={stageColor}
          strokeOpacity="0.38"
          strokeWidth="1.4"
          strokeDasharray="6 5"
          strokeLinecap="round"
        />

        {/* Progress arc */}
        {clamped > 0 && (
          <circle
            cx="100"
            cy="100"
            r={r}
            fill="none"
            stroke={stageColor}
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={progressOffset}
            transform="rotate(-90 100 100)"
            className="transition-[stroke-dashoffset] duration-100"
          />
        )}

        {/* Rotating sweep arc */}
        <g
          className={
            phase === "scanning" ? "origin-center animate-spin" : "origin-center"
          }
          style={{ animationDuration: "4s" }}
        >
          <path
            d="M 100 7 A 93 93 0 0 1 178 49"
            fill="none"
            stroke={stageColor}
            strokeOpacity="0.85"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </g>

        {/* 4 cardinal alignment ticks */}
        <line
          x1="100"
          y1="7"
          x2="100"
          y2="16"
          stroke={stageColor}
          strokeOpacity="0.65"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <line
          x1="100"
          y1="193"
          x2="100"
          y2="184"
          stroke={stageColor}
          strokeOpacity="0.65"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <line
          x1="7"
          y1="100"
          x2="16"
          y2="100"
          stroke={stageColor}
          strokeOpacity="0.65"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <line
          x1="193"
          y1="100"
          x2="184"
          y2="100"
          stroke={stageColor}
          strokeOpacity="0.65"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
