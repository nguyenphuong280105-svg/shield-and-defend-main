"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import JSZip from "jszip";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Download,
  EyeOff,
  FileArchive,
  FlaskConical,
  Image as ImageIcon,
  ImagePlus,
  Lightbulb,
  Loader2,
  Sparkles,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { formatPercent } from "@/lib/formatters";
import { cacheSessionImage, useAppStore } from "@/lib/store";
import type { ShieldMethod, ShieldResult } from "@/lib/types";
import { BeforeAfterSlider } from "@/components/shield/BeforeAfterSlider";
import { HashIdCard, StatusBadge } from "@/components/ui/Primitives";

const EPSILON_PRESETS = [
  { label: "Thấp", value: 0.01 },
  { label: "Nhẹ", value: 0.02 },
  { label: "Cân bằng", value: 0.03 },
  { label: "Cao", value: 0.05 },
] as const;

const METHOD_OPTIONS: Array<{
  value: ShieldMethod;
  label: string;
  description: string;
}> = [
  { value: "FGSM", label: "FGSM", description: "Baseline 1 bước gradient" },
  { value: "PGD", label: "PGD", description: "Baseline 10 bước lặp" },
  { value: "PGD_EOT", label: "PGD + EoT", description: "Trung bình gradient qua biến đổi" },
  {
    value: "PGD_EOT_ENSEMBLE",
    label: "PGD + EoT + Ensemble",
    description: "Hai checkpoint FaceNet có sẵn",
  },
];

interface BatchItem {
  id: string;
  name: string;
  file: File;
  previewUrl: string;
  status: "pending" | "processing" | "done" | "error";
  result?: ShieldResult;
  error?: string;
}

async function normalizeUploadFile(file: File): Promise<{
  uploadFile: File;
  previewUrl: string;
}> {
  const previewUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Không đọc được tệp ảnh."));
    reader.readAsDataURL(file);
  });

  if (file.type === "image/png" || file.type === "image/jpeg") {
    return { uploadFile: file, previewUrl };
  }

  const convertedBlob = await new Promise<Blob>((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => {
      const maxDim = 1920;
      const scale = img.width > maxDim ? maxDim / img.width : 1;
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Trình duyệt không hỗ trợ canvas 2D."));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error("Không thể chuyển đổi ảnh sang PNG."));
        },
        "image/png",
        0.95
      );
    };
    img.onerror = () =>
      reject(new Error("Định dạng ảnh không thể giải mã trên trình duyệt này."));
    img.src = previewUrl;
  });

  const normalizedFile = new File(
    [convertedBlob],
    file.name.replace(/\.[^.]+$/, "") + ".png",
    { type: "image/png" }
  );
  return { uploadFile: normalizedFile, previewUrl };
}

export function ShieldView() {
  const { config, refreshAudit, showToast } = useAppStore();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const [queue, setQueue] = useState<BatchItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [epsilon, setEpsilon] = useState<number>(0.03);
  const [method, setMethod] = useState<ShieldMethod>("FGSM");
  const [processing, setProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [zipping, setZipping] = useState(false);

  const handleFilesSelected = useCallback(
    async (files: FileList | File[]) => {
      setErrorMessage(null);
      const list = Array.from(files);
      const added: BatchItem[] = [];

      for (const file of list) {
        if (!file.type.startsWith("image/")) {
          setErrorMessage(`Bỏ qua "${file.name}": không phải tệp hình ảnh.`);
          continue;
        }
        if (file.size > 15 * 1024 * 1024) {
          setErrorMessage(`Bỏ qua "${file.name}": vượt quá giới hạn 15 MB.`);
          continue;
        }
        try {
          const { uploadFile, previewUrl } = await normalizeUploadFile(file);
          added.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            name: file.name || "portrait.png",
            file: uploadFile,
            previewUrl,
            status: "pending",
          });
        } catch (err) {
          setErrorMessage(
            err instanceof Error ? err.message : `Không đọc được "${file.name}".`
          );
        }
      }

      if (added.length > 0) {
        setQueue((prev) => [...prev, ...added].slice(0, 12));
        setActiveId((prev) => prev ?? added[0].id);
      }
    },
    []
  );

  const handleProtectAll = async () => {
    if (queue.length === 0 || processing) return;
    setProcessing(true);
    setErrorMessage(null);

    let successCount = 0;
    for (const item of queue) {
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id ? { ...q, status: "processing", error: undefined } : q
        )
      );

      try {
        const formData = new FormData();
        formData.append("image", item.file);
        formData.append("epsilon", epsilon.toFixed(2));
        formData.append("method", method);
        formData.append("mockMode", String(config.mockMode));

        const response = await fetch("/api/shield/protect", {
          method: "POST",
          body: formData,
        });
        const data = (await response.json()) as ShieldResult & { error?: string };
        if (!response.ok) {
          throw new Error(data.error || `Lỗi máy chủ (${response.status})`);
        }

        const protectedUrl =
          data.localProtectedUrl || data.protectedImageUrl || item.previewUrl;
        if (data.hashId && protectedUrl.startsWith("data:")) {
          cacheSessionImage(data.hashId, protectedUrl);
        }

        const shieldResult: ShieldResult = {
          ...data,
          localOriginalUrl: item.previewUrl,
          localProtectedUrl: protectedUrl,
        };

        successCount += 1;
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? { ...q, status: "done", result: shieldResult }
              : q
          )
        );
        setActiveId(item.id);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Xử lý Shield thất bại.";
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id ? { ...q, status: "error", error: msg } : q
          )
        );
        setErrorMessage(msg);
      }
    }

    await refreshAudit();
    setProcessing(false);
    if (successCount > 0) {
      showToast(`Đã bảo vệ ${successCount}/${queue.length} ảnh.`, "success");
      setTimeout(() => {
        resultRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
        });
      }, 80);
    }
  };

  const handleDownloadSingle = (item: BatchItem) => {
    const src = item.result?.localProtectedUrl || item.result?.protectedImageUrl;
    if (!src) return;
    const base = item.name.replace(/\.[^.]+$/, "");
    const fileName = `${base}_shield_${item.result?.method ?? method}.png`;
    const link = document.createElement("a");
    link.href = src;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    showToast(`Đã tải ${fileName} về máy.`, "success");
  };

  const handleDownloadZip = async () => {
    const completed = queue.filter((q) => q.status === "done" && q.result);
    if (completed.length === 0 || zipping) return;

    setZipping(true);
    try {
      const zip = new JSZip();
      const manifest: Array<Record<string, unknown>> = [];

      for (let i = 0; i < completed.length; i += 1) {
        const item = completed[i];
        const res = item.result!;
        const dataUrl = res.localProtectedUrl || res.protectedImageUrl;
        const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : "";
        const baseName = item.name.replace(/\.[^.]+$/, "");
        const outName = `${String(i + 1).padStart(2, "0")}_${baseName}_shield.png`;
        if (base64) {
          zip.file(outName, base64, { base64: true });
        }
        manifest.push({
          file: outName,
          originalName: item.name,
          method: res.method ?? method,
          epsilon: res.epsilon,
          psnr: res.psnr,
          ssim: res.ssim,
          evasionScore: res.evasionScore,
          jpegEvasionScore: res.jpegEvasionScore,
          hashId: res.hashId,
          isSimulated: res.isSimulated,
          createdAt: res.createdAt,
        });
      }

      zip.file("manifest.json", JSON.stringify(manifest, null, 2));
      const blob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `defend_shield_batch_${Date.now()}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(
        `Đã đóng gói ZIP gồm ${completed.length} ảnh và manifest.json.`,
        "success"
      );
    } catch {
      showToast("Không thể tạo tệp ZIP.", "danger");
    } finally {
      setZipping(false);
    }
  };

  const handleDownloadCsv = () => {
    const completed = queue.filter((item) => item.status === "done" && item.result);
    if (completed.length === 0) return;

    const headers = [
      "originalName",
      "method",
      "epsilon",
      "psnr",
      "ssim",
      "evasionScore",
      "jpegEvasionScore",
      "resizeEvasionScore",
      "similarityBefore",
      "similarityAfterJpeg",
      "similarityAfterResize",
      "hashId",
      "isSimulated",
      "createdAt",
    ];
    const escapeCsv = (value: unknown) => {
      const text = value == null ? "" : String(value);
      return `"${text.replaceAll('"', '""')}"`;
    };
    const rows = completed.map((item) => {
      const result = item.result!;
      return [
        item.name,
        result.method ?? method,
        result.epsilon,
        result.psnr,
        result.ssim,
        result.evasionScore,
        result.jpegEvasionScore,
        result.resizeEvasionScore,
        result.similarityBefore,
        result.similarityAfterJpeg,
        result.similarityAfterResize,
        result.hashId,
        result.isSimulated,
        result.createdAt,
      ]
        .map(escapeCsv)
        .join(",");
    });
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob(["\uFEFF", csv], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `defend_shield_results_${Date.now()}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast("Đã tải CSV kết quả Shield.", "success");
  };

  const activeItem =
    queue.find((q) => q.id === activeId) ?? queue[0] ?? null;
  const activeResult = activeItem?.result ?? null;
  const doneCount = queue.filter((q) => q.status === "done").length;

  const isRecommended = Math.abs(epsilon - 0.03) < 0.001;
  const epsilonBadgeLabel = isRecommended
    ? "Khuyến nghị"
    : epsilon <= 0.02
    ? "Thấp"
    : epsilon >= 0.045
    ? "Cao"
    : "Trung bình";
  const epsilonTone = isRecommended
    ? "success"
    : epsilon <= 0.02
    ? "info"
    : epsilon >= 0.045
    ? "warning"
    : "success";
  const epsilonEffectLabel =
    epsilon <= 0.02
      ? "Ẩn tốt"
      : epsilon >= 0.045
      ? "Nhiễu mạnh (cùng họ)"
      : "Cân bằng";

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] border border-[var(--primary-accent)]/30 bg-[var(--primary-accent)]/12 text-[var(--primary-accent)]">
            <Sparkles className="h-[22px] w-[22px]" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-[19px] font-bold text-[var(--text-primary)]">
              Shield · Bảo vệ ảnh
            </h1>
            <p className="text-[12.5px] text-[var(--text-secondary)]">
              Xử lý hàng loạt; FGSM, PGD, PGD+EoT, ensemble; heatmap &amp; CSV
            </p>
          </div>
        </div>

        {doneCount > 0 && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 text-[13.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-sunken)]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Tải CSV ({doneCount} ảnh)</span>
            </button>
            <button
              type="button"
              disabled={zipping}
              onClick={handleDownloadZip}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--status-success)] px-4 text-[13.5px] font-semibold text-white hover:opacity-90 disabled:opacity-60"
            >
              <FileArchive className="h-4 w-4" aria-hidden="true" />
              <span>
                {zipping ? "Đang nén ZIP..." : `Tải gói ZIP (${doneCount} ảnh)`}
              </span>
            </button>
          </div>
        )}
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 p-3.5 text-[13px] text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">{errorMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Left column */}
        <div
          className={`space-y-4 ${
            activeResult ? "lg:col-span-6" : "lg:col-span-8 lg:col-start-3"
          }`}
        >
          {/* Step 1: Multi-image picker */}
          <StepCard
            number={1}
            title="Chọn một hoặc nhiều ảnh chân dung"
            subtitle="Hỗ trợ tối đa 12 ảnh mỗi lượt (JPG, PNG, WebP · ≤ 15 MB/ảnh)."
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp,image/*"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void handleFilesSelected(e.target.files);
                }
                e.target.value = "";
              }}
            />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                if (e.dataTransfer.files.length > 0) {
                  void handleFilesSelected(e.dataTransfer.files);
                }
              }}
              className={`rounded-[14px] border-2 border-dashed p-4 transition-colors ${
                dragOver
                  ? "border-[var(--primary-accent)] bg-[var(--primary-accent)]/8"
                  : queue.length > 0
                  ? "border-[var(--primary-accent)]/40"
                  : "border-[var(--border-strong)]"
              }`}
            >
              <div className="flex flex-col items-center py-4 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--primary-accent)]/12 text-[var(--primary-accent)]">
                  <ImagePlus className="h-6 w-6" aria-hidden="true" />
                </div>
                <p className="mt-2.5 text-[14px] font-semibold text-[var(--text-primary)]">
                  Kéo thả nhiều ảnh hoặc bấm chọn từ máy
                </p>
                <div className="mt-3 flex flex-wrap justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-10 items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 text-[13.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-sunken)]"
                  >
                    <ImageIcon className="h-4 w-4" aria-hidden="true" />
                    <span>Chọn ảnh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCameraModalOpen(true)}
                    className="inline-flex h-10 items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 text-[13.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-sunken)]"
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    <span>Chụp ảnh</span>
                  </button>
                </div>
              </div>

              {queue.length > 0 && (
                <div className="mt-3 space-y-2 border-t border-[var(--border-subtle)] pt-3">
                  <div className="flex items-center justify-between text-[12px] text-[var(--text-secondary)]">
                    <span>Hàng đợi ({queue.length} ảnh)</span>
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => {
                        setQueue([]);
                        setActiveId(null);
                      }}
                      className="text-[var(--status-danger)] hover:underline disabled:opacity-50"
                    >
                      Xoá hàng đợi
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {queue.map((item) => {
                      const isActive = item.id === activeItem?.id;
                      return (
                        <div
                          key={item.id}
                          className={`group relative overflow-hidden rounded-xl border p-1.5 transition-all ${
                            isActive
                              ? "border-[var(--primary-accent)] bg-[var(--primary-accent)]/8"
                              : "border-[var(--border-subtle)] bg-[var(--surface-elevated)]"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setActiveId(item.id)}
                            className="w-full text-left"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={item.previewUrl}
                              alt={item.name}
                              className="h-20 w-full rounded-lg object-cover"
                            />
                            <div className="mt-1.5 flex items-center justify-between gap-1 px-0.5">
                              <span className="truncate text-[11px] font-medium text-[var(--text-primary)]">
                                {item.name}
                              </span>
                              {item.status === "done" && (
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--status-success)]" />
                              )}
                              {item.status === "processing" && (
                                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--primary-accent)]" />
                              )}
                            </div>
                          </button>
                          {!processing && (
                            <button
                              type="button"
                              aria-label={`Xoá ${item.name}`}
                              onClick={() =>
                                setQueue((prev) =>
                                  prev.filter((q) => q.id !== item.id)
                                )
                              }
                              className="absolute top-2 right-2 rounded-full bg-black/60 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </StepCard>

          {/* Step 2 */}
          <StepCard
            number={2}
            title="Thuật toán & Mức nhiễu (ε)"
            subtitle="Chọn baseline FGSM/PGD hoặc PGD+EoT; ensemble dùng hai checkpoint InceptionResnetV1 có sẵn."
          >
            <div className="space-y-3.5">
              <div
                className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                role="radiogroup"
                aria-label="Thuật toán tạo nhiễu"
              >
                {METHOD_OPTIONS.map((option) => {
                  const active = method === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-label={option.label}
                      aria-checked={active}
                      onClick={() => setMethod(option.value)}
                      className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                        active
                          ? "border-[var(--primary-accent)] bg-[var(--primary-accent)]/12"
                          : "border-[var(--border-subtle)] bg-[var(--surface-sunken)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <div
                        className={`font-mono-code text-[13.5px] font-bold ${
                          active
                            ? "text-[var(--primary-accent)]"
                            : "text-[var(--text-primary)]"
                        }`}
                      >
                        {option.label}
                      </div>
                      <div className="text-[11.5px] text-[var(--text-secondary)]">
                        {option.description}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono-code text-[18px] font-bold text-[var(--primary-accent)]">
                  ε = {epsilon.toFixed(2)}
                </span>
                <StatusBadge label={epsilonBadgeLabel} tone={epsilonTone} />
                <span className="ml-auto text-[12.5px] text-[var(--text-secondary)]">
                  {epsilonEffectLabel}
                </span>
              </div>

              <div>
                <label htmlFor="epsilon-slider" className="sr-only">
                  Mức nhiễu đối nghịch epsilon
                </label>
                <input
                  id="epsilon-slider"
                  type="range"
                  min={0.01}
                  max={0.05}
                  step={0.01}
                  value={epsilon}
                  onChange={(e) => setEpsilon(parseFloat(e.target.value))}
                  className="epsilon-slider"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {EPSILON_PRESETS.map((preset) => {
                  const selected = Math.abs(epsilon - preset.value) < 0.001;
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => setEpsilon(preset.value)}
                      className={`rounded-xl border py-2.5 text-center transition-colors ${
                        selected
                          ? "border-[var(--primary-accent)]/55 bg-[var(--primary-accent)]/14"
                          : "border-[var(--border-subtle)] bg-[var(--surface-sunken)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <div
                        className={`text-[13px] font-semibold ${
                          selected
                            ? "text-[var(--primary-accent)]"
                            : "text-[var(--text-secondary)]"
                        }`}
                      >
                        {preset.label}
                      </div>
                      <div className="font-mono-code mt-0.5 text-[12.5px] text-[var(--text-primary)]">
                        {preset.value.toFixed(2)}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-3">
                <Lightbulb
                  className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[var(--status-warning)]"
                  aria-hidden="true"
                />
                <p className="text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                  ε càng cao thì ảnh càng khó bị AI nhận diện nhưng có thể xuất
                  hiện nhiễu nhẹ. Mức 0.03 cân bằng tốt giữa PSNR/SSIM và khả
                  năng đánh lừa.
                </p>
              </div>
            </div>
          </StepCard>

          {/* Step 3 */}
          <StepCard
            number={3}
            title="Kích hoạt & đo lường"
            subtitle="Xử lý toàn bộ hàng đợi ảnh và đo độ bền sau nén JPEG Q=85."
          >
            <button
              type="button"
              disabled={queue.length === 0 || processing}
              onClick={handleProtectAll}
              className="flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary-accent)] px-5 text-[15px] font-semibold text-white transition-colors hover:bg-[var(--primary-pressed)] disabled:cursor-not-allowed disabled:bg-[var(--border-subtle)] disabled:text-[var(--text-muted)]"
            >
              {processing ? (
                <>
                  <Loader2 className="h-[18px] w-[18px] animate-spin" aria-hidden="true" />
                  <span>Đang tối ưu nhiễu {method}...</span>
                </>
              ) : (
                <>
                  <Zap className="h-5 w-5" aria-hidden="true" />
                  <span>
                    Kích hoạt Shield ({method})
                    {queue.length > 1 ? ` · ${queue.length} ảnh` : ""}
                  </span>
                </>
              )}
            </button>
            {queue.length === 0 && (
              <p className="mt-2 text-[12.5px] font-medium text-[var(--status-warning)]">
                Vui lòng chọn ít nhất một ảnh trước khi kích hoạt Shield.
              </p>
            )}
          </StepCard>
        </div>

        {/* Right column: Active Item Comparison Result */}
        {activeResult && activeItem && (
          <div ref={resultRef} className="lg:col-span-6">
            <div className="paper-card border-[var(--primary-accent)]/25 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="truncate text-[15px] font-bold text-[var(--text-primary)]">
                  So sánh: {activeItem.name}
                </h2>
                {activeResult.isSimulated ? (
                  <StatusBadge
                    label="MÔ PHỎNG"
                    tone="warning"
                    icon={<FlaskConical className="h-3.5 w-3.5" />}
                  />
                ) : activeResult.evasionScore != null ? (
                  <StatusBadge
                    label={`Đánh lừa ${(activeResult.evasionScore * 100).toFixed(
                      0
                    )}%`}
                    tone={
                      activeResult.evasionScore >= 0.7 ? "success" : "warning"
                    }
                    icon={<EyeOff className="h-3.5 w-3.5" />}
                  />
                ) : (
                  <StatusBadge label="Đã xử lý" tone="info" />
                )}
              </div>

              <div className="mt-3 rounded-[16px] bg-[#12171A] p-2">
                <div className="mx-auto max-w-[440px]">
                  {activeItem.previewUrl && activeResult.localProtectedUrl ? (
                    <BeforeAfterSlider
                      beforeSrc={activeItem.previewUrl}
                      afterSrc={activeResult.localProtectedUrl}
                      overlayLabel={`${activeResult.method ?? method} ε=${activeResult.epsilon.toFixed(2)}`}
                    />
                  ) : (
                    <div className="flex aspect-[4/5] items-center justify-center text-[13px] text-[#A9B4B8]">
                      Ảnh đã được bảo vệ trên máy chủ.
                    </div>
                  )}
                </div>
              </div>

              <p className="mt-2 text-[12.5px] text-[var(--text-muted)]">
                Kéo thanh trượt (hoặc ← / →), chọn mức phóng to 1x/2x/4x hoặc
                bật <strong>Bản đồ nhiễu</strong> để kiểm tra vùng nhiễu pixel.
              </p>

              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <ResultStat
                  label="Đánh lừa (Gốc)"
                  value={
                    activeResult.evasionScore != null
                      ? formatPercent(activeResult.evasionScore)
                      : "Chưa đo"
                  }
                  color={
                    activeResult.evasionScore != null
                      ? "var(--status-success)"
                      : "var(--text-muted)"
                  }
                />
                <ResultStat
                  label="Sau nén JPEG"
                  value={
                    activeResult.jpegEvasionScore != null
                      ? formatPercent(activeResult.jpegEvasionScore)
                      : "Chưa đo"
                  }
                  color={
                    activeResult.jpegEvasionScore != null
                      ? "var(--primary-accent)"
                      : "var(--text-muted)"
                  }
                />
                <ResultStat
                  label="PSNR"
                  value={
                    activeResult.psnr != null
                      ? `${activeResult.psnr.toFixed(1)} dB`
                      : "Chưa đo"
                  }
                  color="var(--primary-accent)"
                />
                <ResultStat
                  label="SSIM"
                  value={
                    activeResult.ssim != null
                      ? activeResult.ssim.toFixed(3)
                      : "Chưa đo"
                  }
                  color={
                    activeResult.ssim != null
                      ? "var(--secondary-accent)"
                      : "var(--text-muted)"
                  }
                />
              </div>

              <div className="mt-3">
                <HashIdCard hashId={activeResult.hashId} />
              </div>

              {activeResult.isSimulated && (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-[var(--status-warning)]/35 bg-[var(--status-warning)]/10 p-3 text-[12px] text-[var(--status-warning)]">
                  <FlaskConical
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    {activeResult.note ||
                      "Kết quả mô phỏng (không chạy mô hình AI thật)."}
                  </span>
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => handleDownloadSingle(activeItem)}
                  className="flex h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--status-success)] px-4 text-[14px] font-semibold text-white hover:opacity-90"
                >
                  <Download className="h-[18px] w-[18px]" aria-hidden="true" />
                  <span>Lưu ảnh này</span>
                </button>
                {doneCount > 1 && (
                  <button
                    type="button"
                    disabled={zipping}
                    onClick={handleDownloadZip}
                    className="flex h-[48px] items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 text-[14px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-sunken)]"
                  >
                    <FileArchive className="h-[18px] w-[18px]" />
                    <span>Tải ZIP ({doneCount})</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <WebcamCaptureModal
        open={cameraModalOpen}
        onClose={() => setCameraModalOpen(false)}
        onCapture={(file) => {
          setCameraModalOpen(false);
          void handleFilesSelected([file]);
        }}
      />
    </div>
  );
}

function StepCard({
  number,
  title,
  subtitle,
  children,
}: {
  number: number;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <section className="paper-card p-5">
      <div className="flex items-start gap-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--primary-accent)]/35 bg-[var(--primary-accent)]/12 text-[13px] font-bold text-[var(--primary-accent)]">
          {number}
        </span>
        <div>
          <h2 className="text-[15.5px] font-bold text-[var(--text-primary)]">
            {title}
          </h2>
          <p className="mt-0.5 text-[12.5px] leading-snug text-[var(--text-secondary)]">
            {subtitle}
          </p>
        </div>
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function ResultStat({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color: string;
}) {
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-2.5">
      <div className="truncate text-[11px] text-[var(--text-muted)]">
        {label}
      </div>
      <div
        className="font-mono-code mt-1 text-[13px] font-bold"
        style={{ color }}
      >
        {value}
      </div>
    </div>
  );
}

function WebcamCaptureModal({
  open,
  onClose,
  onCapture,
}: {
  open: boolean;
  onClose: () => void;
  onCapture: (file: File) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setError(null);
    setReady(false);

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Trình duyệt không hỗ trợ truy cập camera.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setReady(true);
        }
      } catch {
        setError(
          "Không thể mở camera (chưa cấp quyền hoặc không tìm thấy thiết bị)."
        );
      }
    }

    void start();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);

    return () => {
      active = false;
      window.removeEventListener("keydown", onKey);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [open, onClose]);

  if (!open) return null;

  const handleSnap = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (blob) {
        onCapture(
          new File([blob], `camera_${Date.now()}.png`, { type: "image/png" })
        );
      }
    }, "image/png");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1317]/65 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="webcam-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 id="webcam-modal-title" className="text-[17px] font-bold text-[var(--text-primary)]">
            Chụp ảnh chân dung
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng camera"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-sunken)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 overflow-hidden rounded-xl bg-[#12171A] aspect-[4/3] flex items-center justify-center">
          {error ? (
            <p className="px-5 text-center text-[13px] text-[#E0736A]">{error}</p>
          ) : (
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="h-full w-full -scale-x-100 object-cover"
            />
          )}
        </div>

        <div className="mt-4 flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 h-11 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[14px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-sunken)]"
          >
            Huỷ
          </button>
          <button
            type="button"
            disabled={!ready || Boolean(error)}
            onClick={handleSnap}
            className="flex-1 h-11 rounded-xl bg-[var(--primary-accent)] text-[14px] font-semibold text-white hover:bg-[var(--primary-pressed)] disabled:bg-[var(--border-subtle)] disabled:text-[var(--text-muted)]"
          >
            Chụp ảnh
          </button>
        </div>
      </div>
    </div>
  );
}
