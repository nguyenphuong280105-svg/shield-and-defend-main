"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Flame, GripVertical, ZoomIn, ZoomOut } from "lucide-react";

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
  const [zoom, setZoom] = useState<1 | 2 | 4>(1);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [heatmapUrl, setHeatmapUrl] = useState<string | null>(null);

  // Compute real pixel perturbation heatmap: |after - before| * 14
  useEffect(() => {
    if (!showHeatmap) return;
    let cancelled = false;

    async function computeHeatmap() {
      const loadImg = (src: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const im = new window.Image();
          im.crossOrigin = "anonymous";
          im.onload = () => resolve(im);
          im.onerror = reject;
          im.src = src;
        });

      try {
        const [imgA, imgB] = await Promise.all([
          loadImg(beforeSrc),
          loadImg(afterSrc),
        ]);
        if (cancelled) return;
        const w = Math.min(512, imgB.naturalWidth || 256);
        const h = Math.min(
          640,
          Math.max(1, Math.round(((imgB.naturalHeight || 256) * w) / (imgB.naturalWidth || 256)))
        );

        const cA = document.createElement("canvas");
        const cB = document.createElement("canvas");
        const cOut = document.createElement("canvas");
        cA.width = cB.width = cOut.width = w;
        cA.height = cB.height = cOut.height = h;

        const ctxA = cA.getContext("2d");
        const ctxB = cB.getContext("2d");
        const ctxOut = cOut.getContext("2d");
        if (!ctxA || !ctxB || !ctxOut) return;

        ctxA.drawImage(imgA, 0, 0, w, h);
        ctxB.drawImage(imgB, 0, 0, w, h);

        const dA = ctxA.getImageData(0, 0, w, h).data;
        const dB = ctxB.getImageData(0, 0, w, h).data;
        const out = ctxOut.createImageData(w, h);

        for (let i = 0; i < dA.length; i += 4) {
          const diff =
            (Math.abs(dB[i] - dA[i]) +
              Math.abs(dB[i + 1] - dA[i + 1]) +
              Math.abs(dB[i + 2] - dA[i + 2])) /
            3;
          const v = Math.min(255, Math.round(diff * 14));
          // Heat palette: dark navy -> cyan -> yellow -> red
          out.data[i] = v > 128 ? 255 : Math.round(v * 0.4);
          out.data[i + 1] = v > 180 ? Math.max(0, 255 - (v - 180) * 3) : v;
          out.data[i + 2] = v < 90 ? 120 + v : Math.max(0, 210 - v);
          out.data[i + 3] = 255;
        }
        ctxOut.putImageData(out, 0, 0);
        if (!cancelled) {
          setHeatmapUrl(cOut.toDataURL("image/png"));
        }
      } catch {
        if (!cancelled) setHeatmapUrl(null);
      }
    }

    void computeHeatmap();
    return () => {
      cancelled = true;
    };
  }, [showHeatmap, beforeSrc, afterSrc]);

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
  const displayedAfterSrc =
    showHeatmap && heatmapUrl ? heatmapUrl : afterSrc;

  return (
    <div className="space-y-2">
      {/* Zoom & Noise Heatmap Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="inline-flex items-center gap-1 rounded-lg border border-[#2A3338] bg-[#1D2529] p-1 text-[11.5px] text-[#ECF1F2]">
          <button
            type="button"
            onClick={() => setZoom((z) => (z === 4 ? 2 : 1))}
            aria-label="Thu nhỏ"
            className="rounded p-1 hover:bg-white/10"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          {([1, 2, 4] as const).map((z) => (
            <button
              key={z}
              type="button"
              onClick={() => setZoom(z)}
              className={`rounded px-2 py-0.5 font-mono-code font-bold ${
                zoom === z
                  ? "bg-[#5FBFA8] text-[#12171A]"
                  : "text-[#A9B4B8] hover:text-white"
              }`}
            >
              {z}x
            </button>
          ))}
          <button
            type="button"
            onClick={() => setZoom((z) => (z === 1 ? 2 : 4))}
            aria-label="Phóng to"
            className="rounded p-1 hover:bg-white/10"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          aria-pressed={showHeatmap}
          onClick={() => setShowHeatmap((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11.5px] font-semibold transition-colors ${
            showHeatmap
              ? "border-[#E0B05C] bg-[#E0B05C]/20 text-[#E0B05C]"
              : "border-[#2A3338] bg-[#1D2529] text-[#A9B4B8] hover:text-white"
          }`}
        >
          <Flame className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{showHeatmap ? "Đang hiện bản đồ nhiễu" : "Bản đồ nhiễu"}</span>
        </button>
      </div>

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
        {/* After / Heatmap layer */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={displayedAfterSrc}
          alt={showHeatmap ? "Bản đồ nhiễu pixel" : "Ảnh đã được Shield bảo vệ"}
          draggable={false}
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-150"
          style={{ transform: `scale(${zoom})`, transformOrigin: "center center" }}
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
            className="h-full w-full object-cover transition-transform duration-150"
            style={{ transform: `scale(${zoom})`, transformOrigin: "center center" }}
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
          {showHeatmap ? "Bản đồ nhiễu (×14)" : afterLabel}
        </span>

        {overlayLabel && (
          <span className="font-mono-code pointer-events-none absolute right-2.5 bottom-2.5 rounded-full border border-[#5FBFA8]/50 bg-[#12171A]/90 px-2.5 py-1 text-[11px] text-[#5FBFA8]">
            {overlayLabel}
          </span>
        )}
      </div>
    </div>
  );
}
