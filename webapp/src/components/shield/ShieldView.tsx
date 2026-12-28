"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeftRight,
  Camera,
  Download,
  EyeOff,
  FlaskConical,
  Image as ImageIcon,
  ImagePlus,
  Lightbulb,
  Loader2,
  Sparkles,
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
  { label: "Trung bình", value: 0.03 },
  { label: "Cao", value: 0.05 },
] as const;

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

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [originalPreviewUrl, setOriginalPreviewUrl] = useState<string | null>(
    null
  );
  const [epsilon, setEpsilon] = useState<number>(0.03);
  const [method, setMethod] = useState<ShieldMethod>("FGSM");
  const [processing, setProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<ShieldResult | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);

  const handleFileSelected = useCallback(async (file: File) => {
    setErrorMessage(null);
    if (!file.type.startsWith("image/")) {
      setErrorMessage("Vui lòng chọn tệp hình ảnh hợp lệ (JPG, PNG, WebP).");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErrorMessage("Kích thước ảnh tối đa là 15 MB.");
      return;
    }

    try {
      const { uploadFile, previewUrl } = await normalizeUploadFile(file);
      setSelectedFile(uploadFile);
      setOriginalPreviewUrl(previewUrl);
      setResult(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Không thể đọc tệp ảnh.";
      setErrorMessage(msg);
    }
  }, []);

  const handleProtect = async () => {
    if (!selectedFile || !originalPreviewUrl || processing) return;
    setProcessing(true);
    setErrorMessage(null);
    setResult(null);

    try {
      const formData = new FormData();
      formData.append("image", selectedFile);
      formData.append("epsilon", epsilon.toFixed(2));
      formData.append("method", method);
      formData.append("mockMode", String(config.mockMode));
      if (!config.mockMode) {
        formData.append("backendUrl", config.baseUrl);
      }

      const response = await fetch("/api/shield/protect", {
        method: "POST",
        body: formData,
      });

      const data = (await response.json()) as ShieldResult & { error?: string };
      if (!response.ok) {
        throw new Error(data.error || `Lỗi máy chủ (${response.status})`);
      }

      const protectedUrl =
        data.localProtectedUrl || data.protectedImageUrl || originalPreviewUrl;
      if (data.hashId && protectedUrl.startsWith("data:")) {
        cacheSessionImage(data.hashId, protectedUrl);
      }

      const shieldResult: ShieldResult = {
        ...data,
        localOriginalUrl: originalPreviewUrl,
        localProtectedUrl: protectedUrl,
      };

      setResult(shieldResult);
      await refreshAudit();
      showToast(
        shieldResult.isSimulated
          ? "Đã tạo ảnh thử nghiệm ở chế độ mô phỏng."
          : `Ảnh đã được bảo vệ bằng ${shieldResult.method ?? method}.`,
        shieldResult.isSimulated ? "warning" : "success"
      );

      setTimeout(() => {
        resultRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
        });
      }, 80);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Xử lý Shield thất bại.";
      setErrorMessage(msg);
      showToast(msg, "danger");
    } finally {
      setProcessing(false);
    }
  };

  const handleDownloadProtected = () => {
    const src = result?.localProtectedUrl || result?.protectedImageUrl;
    if (!src) {
      showToast("Không tìm thấy tệp ảnh đã bảo vệ để lưu.", "warning");
      return;
    }

    const fileName = `shield_${result?.hashId.slice(2, 10) || "protected"}.png`;
    const link = document.createElement("a");
    link.href = src;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    showToast(`Đã tải ảnh an toàn (${fileName}) về máy.`, "success");
  };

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
      ? "Chống AI mạnh"
      : "Cân bằng";

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] border border-[#175A6B]/30 bg-[#175A6B]/12 text-[#175A6B]">
          <Sparkles className="h-[22px] w-[22px]" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-[19px] font-bold text-[#1D2930]">
            Shield · Bảo vệ ảnh
          </h1>
          <p className="text-[12.5px] text-[#4A5860]">
            Tạo nhiễu đối nghịch FGSM / PGD chống nhận diện khuôn mặt AI
          </p>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-[#A8261C]/40 bg-[#A8261C]/10 p-3.5 text-[13px] text-[#A8261C]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">{errorMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Left column: 3 steps */}
        <div
          className={`space-y-4 ${
            result ? "lg:col-span-6" : "lg:col-span-8 lg:col-start-3"
          }`}
        >
          {/* Step 1 */}
          <StepCard
            number={1}
            title="Chọn ảnh chân dung"
            subtitle="Ảnh chỉ xử lý trong phiên hiện tại, không lưu dài hạn trên máy chủ."
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFileSelected(file);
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
                const file = e.dataTransfer.files?.[0];
                if (file) void handleFileSelected(file);
              }}
              className={`rounded-[14px] border-2 border-dashed transition-colors ${
                dragOver
                  ? "border-[#175A6B] bg-[#175A6B]/8"
                  : originalPreviewUrl
                  ? "border-[#175A6B]/40"
                  : "border-[#CFC3AE]"
              }`}
            >
              {!originalPreviewUrl ? (
                <div className="flex flex-col items-center px-4 py-7 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#175A6B]/12 text-[#175A6B]">
                    <ImagePlus className="h-[26px] w-[26px]" aria-hidden="true" />
                  </div>
                  <p className="mt-3 text-[14px] font-semibold text-[#1D2930]">
                    Kéo thả hoặc chọn ảnh từ thư viện
                  </p>
                  <p className="mt-1 text-[12.5px] text-[#5F6A71]">
                    Hỗ trợ JPG · PNG · WebP (tối đa 15 MB)
                  </p>
                  <div className="mt-4 grid w-full max-w-xs grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex h-11 items-center justify-center gap-2 rounded-xl border border-[#CFC3AE] bg-white px-3 text-[14px] font-semibold text-[#1D2930] transition-colors hover:bg-[#F0E9DC]"
                    >
                      <ImageIcon className="h-4 w-4" aria-hidden="true" />
                      <span>Thư viện</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCameraModalOpen(true)}
                      className="flex h-11 items-center justify-center gap-2 rounded-xl border border-[#CFC3AE] bg-white px-3 text-[14px] font-semibold text-[#1D2930] transition-colors hover:bg-[#F0E9DC]"
                    >
                      <Camera className="h-4 w-4" aria-hidden="true" />
                      <span>Chụp ảnh</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="relative overflow-hidden rounded-[12px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={originalPreviewUrl}
                    alt="Ảnh chân dung gốc đã chọn"
                    className="h-60 w-full object-cover"
                  />
                  <div className="absolute top-2.5 left-2.5">
                    <StatusBadge
                      label="ẢNH GỐC"
                      tone="info"
                      icon={<ImageIcon className="h-3.5 w-3.5" />}
                    />
                  </div>
                  <div className="absolute right-2.5 bottom-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#E6DDCD] bg-[#FFFCF5]/95 px-3 py-1.5 text-[12.5px] font-semibold text-[#1D2930] shadow-sm transition-colors hover:bg-white"
                    >
                      <ArrowLeftRight
                        className="h-3.5 w-3.5 text-[#175A6B]"
                        aria-hidden="true"
                      />
                      <span>Đổi ảnh</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </StepCard>

          {/* Step 2 */}
          <StepCard
            number={2}
            title="Thuật toán & Mức nhiễu (ε)"
            subtitle="Chọn FGSM (1 bước) hoặc PGD (đa bước lặp) để so sánh hiệu quả."
          >
            <div className="space-y-3.5">
              {/* Method selector */}
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Thuật toán tạo nhiễu">
                {(["FGSM", "PGD"] as const).map((m) => {
                  const active = method === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setMethod(m)}
                      className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                        active
                          ? "border-[#175A6B] bg-[#175A6B]/12"
                          : "border-[#E6DDCD] bg-[#F0E9DC] hover:border-[#CFC3AE]"
                      }`}
                    >
                      <div
                        className={`font-mono-code text-[13.5px] font-bold ${
                          active ? "text-[#175A6B]" : "text-[#1D2930]"
                        }`}
                      >
                        {m}
                      </div>
                      <div className="text-[11.5px] text-[#4A5860]">
                        {m === "FGSM"
                          ? "Nhanh (1 bước gradient)"
                          : "Mạnh (PGD 10 bước)"}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono-code text-[18px] font-bold text-[#175A6B]">
                  ε = {epsilon.toFixed(2)}
                </span>
                <StatusBadge label={epsilonBadgeLabel} tone={epsilonTone} />
                <span className="ml-auto text-[12.5px] text-[#4A5860]">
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

              <div className="grid grid-cols-3 gap-2">
                {EPSILON_PRESETS.map((preset) => {
                  const selected = Math.abs(epsilon - preset.value) < 0.001;
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => setEpsilon(preset.value)}
                      className={`rounded-xl border py-2.5 text-center transition-colors ${
                        selected
                          ? "border-[#175A6B]/55 bg-[#175A6B]/14"
                          : "border-[#E6DDCD] bg-[#F0E9DC] hover:border-[#CFC3AE]"
                      }`}
                    >
                      <div
                        className={`text-[13px] font-semibold ${
                          selected ? "text-[#175A6B]" : "text-[#4A5860]"
                        }`}
                      >
                        {preset.label}
                      </div>
                      <div
                        className={`font-mono-code mt-0.5 text-[12.5px] ${
                          selected ? "text-[#1D2930]" : "text-[#5F6A71]"
                        }`}
                      >
                        {preset.value.toFixed(2)}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-[#E6DDCD] bg-[#F0E9DC] p-3">
                <Lightbulb
                  className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[#8A5A12]"
                  aria-hidden="true"
                />
                <p className="text-[12.5px] leading-relaxed text-[#4A5860]">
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
            subtitle="Tạo nhiễu trên mô hình đại diện và đo đánh lừa trên mô hình kiểm chứng độc lập."
          >
            <button
              type="button"
              disabled={!selectedFile || processing}
              onClick={handleProtect}
              className="flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#175A6B] px-5 text-[15px] font-semibold text-white transition-colors hover:bg-[#104652] disabled:cursor-not-allowed disabled:bg-[#E6DDCD] disabled:text-[#5F6A71]"
            >
              {processing ? (
                <>
                  <Loader2 className="h-[18px] w-[18px] animate-spin" aria-hidden="true" />
                  <span>Đang tối ưu nhiễu {method}...</span>
                </>
              ) : (
                <>
                  <Zap className="h-5 w-5" aria-hidden="true" />
                  <span>Kích hoạt Shield ({method})</span>
                </>
              )}
            </button>
            {!selectedFile && (
              <p className="mt-2 text-[12.5px] font-medium text-[#8A5A12]">
                Vui lòng chọn ảnh trước khi kích hoạt Shield.
              </p>
            )}
          </StepCard>
        </div>

        {/* Right column: Comparison Result */}
        {result && (
          <div ref={resultRef} className="lg:col-span-6">
            <div className="paper-card border-[#175A6B]/25 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[15px] font-bold text-[#1D2930]">
                  Kết quả so sánh ({result.method ?? method})
                </h2>
                {result.isSimulated ? (
                  <StatusBadge
                    label="MÔ PHỎNG"
                    tone="warning"
                    icon={<FlaskConical className="h-3.5 w-3.5" />}
                  />
                ) : result.evasionScore != null ? (
                  <StatusBadge
                    label={`Đánh lừa ${(result.evasionScore * 100).toFixed(0)}%`}
                    tone={result.evasionScore >= 0.7 ? "success" : "warning"}
                    icon={<EyeOff className="h-3.5 w-3.5" />}
                  />
                ) : (
                  <StatusBadge label="Đã xử lý" tone="info" />
                )}
              </div>

              <div className="mt-3 rounded-[16px] bg-[#12171A] p-1.5">
                <div className="mx-auto max-w-[440px]">
                  {originalPreviewUrl && result.localProtectedUrl ? (
                    <BeforeAfterSlider
                      beforeSrc={originalPreviewUrl}
                      afterSrc={result.localProtectedUrl}
                      overlayLabel={`${result.method ?? method} ε=${result.epsilon.toFixed(2)}`}
                    />
                  ) : (
                    <div className="flex aspect-[4/5] items-center justify-center text-[13px] text-[#A9B4B8]">
                      Ảnh đã được bảo vệ trên máy chủ.
                    </div>
                  )}
                </div>
              </div>

              <p className="mt-2 text-[12.5px] text-[#5F6A71]">
                Kéo thanh trượt (hoặc dùng phím mũi tên ← / →) để so sánh ảnh gốc
                và ảnh đã chèn nhiễu.
              </p>

              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <ResultStat
                  label="Đánh lừa (Gốc)"
                  value={
                    result.evasionScore != null
                      ? formatPercent(result.evasionScore)
                      : "Chưa đo"
                  }
                  color={result.evasionScore != null ? "#2C7A52" : "#5F6A71"}
                />
                <ResultStat
                  label="Sau nén JPEG"
                  value={
                    result.jpegEvasionScore != null
                      ? formatPercent(result.jpegEvasionScore)
                      : "Chưa đo"
                  }
                  color={result.jpegEvasionScore != null ? "#175A6B" : "#5F6A71"}
                />
                <ResultStat
                  label="PSNR"
                  value={
                    result.psnr != null ? `${result.psnr.toFixed(1)} dB` : "Chưa đo"
                  }
                  color="#175A6B"
                />
                <ResultStat
                  label="SSIM"
                  value={
                    result.ssim != null ? result.ssim.toFixed(3) : "Chưa đo"
                  }
                  color={result.ssim != null ? "#9A5B3F" : "#5F6A71"}
                />
              </div>

              {!result.isSimulated && (result.surrogateModel || result.transferModel) && (
                <div className="mt-3 rounded-xl border border-[#E6DDCD] bg-[#F0E9DC]/70 px-3.5 py-2.5 text-[12px] text-[#4A5860] space-y-1">
                  {result.surrogateModel && (
                    <div>
                      Mô hình tạo nhiễu: <strong className="text-[#1D2930]">{result.surrogateModel}</strong>
                    </div>
                  )}
                  {result.transferModel && (
                    <div>
                      Mô hình kiểm chứng chéo: <strong className="text-[#1D2930]">{result.transferModel}</strong>
                    </div>
                  )}
                  {result.processingMs != null && (
                    <div>
                      Thời gian xử lý: <span className="font-mono-code font-semibold">{result.processingMs} ms</span>
                    </div>
                  )}
                </div>
              )}

              <div className="mt-3">
                <HashIdCard hashId={result.hashId} />
              </div>

              {result.isSimulated && (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#8A5A12]/35 bg-[#8A5A12]/10 p-3 text-[12px] text-[#8A5A12]">
                  <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {result.note ||
                      "Kết quả mô phỏng (không chạy mô hình AI thật). Không có số liệu đánh lừa thực tế."}
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={handleDownloadProtected}
                className="mt-4 flex h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#2C7A52] px-5 text-[15px] font-semibold text-white transition-colors hover:bg-[#236342]"
              >
                <Download className="h-[18px] w-[18px]" aria-hidden="true" />
                <span>Lưu ảnh an toàn về máy</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <WebcamCaptureModal
        open={cameraModalOpen}
        onClose={() => setCameraModalOpen(false)}
        onCapture={(file) => {
          setCameraModalOpen(false);
          void handleFileSelected(file);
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
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#175A6B]/35 bg-[#175A6B]/12 text-[13px] font-bold text-[#175A6B]">
          {number}
        </span>
        <div>
          <h2 className="text-[15.5px] font-bold text-[#1D2930]">{title}</h2>
          <p className="mt-0.5 text-[12.5px] leading-snug text-[#4A5860]">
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
    <div className="rounded-xl border border-[#E6DDCD] bg-[#F0E9DC] p-2.5">
      <div className="truncate text-[11px] text-[#5F6A71]">{label}</div>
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#12171A]/65 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="webcam-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E6DDCD] bg-[#FFFCF5] p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 id="webcam-modal-title" className="text-[17px] font-bold text-[#1D2930]">
            Chụp ảnh chân dung
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng camera"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#4A5860] hover:bg-[#F0E9DC]"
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
            className="flex-1 h-11 rounded-xl border border-[#CFC3AE] bg-white text-[14px] font-semibold text-[#1D2930] hover:bg-[#F0E9DC]"
          >
            Huỷ
          </button>
          <button
            type="button"
            disabled={!ready || Boolean(error)}
            onClick={handleSnap}
            className="flex-1 h-11 rounded-xl bg-[#175A6B] text-[14px] font-semibold text-white hover:bg-[#104652] disabled:bg-[#E6DDCD] disabled:text-[#5F6A71]"
          >
            Chụp ảnh
          </button>
        </div>
      </div>
    </div>
  );
}
