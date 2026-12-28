"use client";

import React, { useCallback, useRef, useState } from "react";
import { GripVertical } from "lucide-react";

export function BeforeAfterSlider({
  beforeSrc,
  afterSrc,
  beforeLabel = "Gốc",
  afterLabel = "Đã bảo vệ",
  overlayLabel,
  initialFraction = 0.5,
}: {
  beforeSrc: string;
  afterSrc: string;
  beforeLabel?: string;
  afterLabel?: string;
  overlayLabel?: string;
  initialFraction?: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [fraction, setFraction] = useState(() =>
    Math.min(0.96, Math.max(0.04, initialFraction))
  );
  const [dragging, setDragging] = useState(false);

  const updateFromClientX = useCallback((clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = (clientX - rect.left) / rect.width;
    setFraction(Math.min(0.96, Math.max(0.04, ratio)));
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    updateFromClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragging) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      setDragging(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setFraction((f) => Math.max(0.04, Number((f - 0.04).toFixed(2))));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setFraction((f) => Math.min(0.96, Number((f + 0.04).toFixed(2))));
    }
  };

  const pct = Math.round(fraction * 100);

  return (
    <div
      ref={containerRef}
      role="slider"
      tabIndex={0}
      aria-label="Thanh trượt so sánh ảnh gốc và ảnh đã bảo vệ"
      aria-valuemin={4}
      aria-valuemax={96}
      aria-valuenow={pct}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className="relative aspect-[4/5] w-full cursor-ew-resize overflow-hidden rounded-[14px] bg-[#12171A] select-none touch-none"
    >
      {/* After (Protected) layer */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={afterSrc}
        alt="Ảnh đã được Shield bảo vệ"
        draggable={false}
        className="absolute inset-0 h-full w-full object-cover"
      />

      {/* Before (Original) clipped layer */}
      <div
        className="absolute inset-0 overflow-hidden"
        style={{ clipPath: `inset(0 ${100 - fraction * 100}% 0 0)` }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={beforeSrc}
          alt="Ảnh gốc"
          draggable={false}
          className="h-full w-full object-cover"
        />
      </div>

      {/* Divider line */}
      <div
        className="pointer-events-none absolute inset-y-0 w-0.5 bg-white/90"
        style={{ left: `${fraction * 100}%` }}
      />

      {/* Drag handle */}
      <div
        className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
        style={{ left: `${fraction * 100}%` }}
      >
        <div className="flex h-10 w-10 items-center justify-center rounded-full border-[1.5px] border-[#175A6B] bg-[#F6F1E7]/95 text-[#175A6B] shadow-lg">
          <GripVertical className="h-5 w-5" aria-hidden="true" />
        </div>
      </div>

      {/* Labels */}
      <span className="pointer-events-none absolute top-3 left-3 rounded-full border border-[#E6DDCD] bg-[#F6F1E7]/85 px-2.5 py-1 text-[11.5px] font-bold text-[#1D2930]">
        {beforeLabel}
      </span>
      <span className="pointer-events-none absolute top-3 right-3 rounded-full border border-[#E6DDCD] bg-[#F6F1E7]/85 px-2.5 py-1 text-[11.5px] font-bold text-[#175A6B]">
        {afterLabel}
      </span>

      {overlayLabel && (
        <span className="font-mono-code pointer-events-none absolute right-2.5 bottom-2.5 rounded-full border border-[#5FBFA8]/50 bg-[#12171A]/90 px-2.5 py-1 text-[11px] text-[#5FBFA8]">
          {overlayLabel}
        </span>
      )}
    </div>
  );
}
