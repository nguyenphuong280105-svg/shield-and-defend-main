"use client";

import React from "react";
import {
  Activity,
  ArrowLeft,
  CheckCheck,
  CheckCircle2,
  Hash,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Video,
  VideoOff,
  Waves,
} from "lucide-react";
import {
  estimateBpm,
  formatDateTime,
  formatPercent,
  formatSpacedCode,
} from "@/lib/formatters";
import { getCachedSessionImage } from "@/lib/store";
import type { ShieldResult, VerificationResult } from "@/lib/types";
import {
  HashIdCard,
  ScoreBar,
  SealStamp,
  StatusBadge,
} from "@/components/ui/Primitives";

function scoreColor(val: number): string {
  if (val >= 0.7) return "#2C7A52";
  if (val >= 0.5) return "#8A5A12";
  return "#A8261C";
}

export function VerificationResultView({
  verification,
  shield,
  onBack,
}: {
  verification?: VerificationResult;
  shield?: ShieldResult;
  onBack: () => void;
}) {
  const timestamp =
    verification?.createdAt ?? shield?.createdAt ?? new Date().toISOString();

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {/* Header */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Quay lại"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-[#1D2930] transition-colors hover:bg-[#E6DDCD]/60"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <div>
          <h1 className="text-[19px] font-bold text-[#1D2930]">
            Kết quả phân tích
          </h1>
          <p className="text-[12.5px] text-[#5F6A71]">
            {formatDateTime(timestamp)}
          </p>
        </div>
      </div>

      {verification ? (
        <VerificationBody result={verification} onBack={onBack} />
      ) : shield ? (
        <ShieldBody result={shield} onBack={onBack} />
      ) : null}
    </div>
  );
}

function VerificationBody({
  result,
  onBack,
}: {
  result: VerificationResult;
  onBack: () => void;
}) {
  const pass = result.verdict === "PASS";
  const toneColor = pass ? "#2C7A52" : "#A8261C";

  return (
    <div className="space-y-4">
      {/* Verdict Banner */}
      <div
        className="rounded-2xl border p-5"
        style={{
          borderColor: `${toneColor}55`,
          background: `linear-gradient(135deg, ${toneColor}1E 0%, #FFFCF5 100%)`,
        }}
      >
        <div className="flex items-center gap-3.5">
          <div
            className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full border"
            style={{
              backgroundColor: `${toneColor}26`,
              borderColor: `${toneColor}66`,
              color: toneColor,
            }}
          >
            {pass ? (
              <ShieldCheck className="h-7 w-7" aria-hidden="true" />
            ) : (
              <ShieldAlert className="h-7 w-7" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h2
              className="text-[17.5px] font-extrabold tracking-tight"
              style={{ color: toneColor }}
            >
              {pass ? "XÁC THỰC HỢP LỆ" : "CẢNH BÁO GIẢ MẠO"}
            </h2>
            <p
              className="font-mono-code mt-0.5 text-[12.5px] font-bold"
              style={{ color: toneColor }}
            >
              {pass ? "Kết quả: hợp lệ" : "Kết quả: nghi giả mạo"}
            </p>
          </div>
          {pass && <SealStamp label="ĐÃ XÁC THỰC" size={84} />}
        </div>
        <p className="mt-3.5 text-[13.5px] leading-relaxed text-[#4A5860]">
          {result.reason ||
            (pass
              ? "Không phát hiện dấu hiệu giả mạo."
              : "Phát hiện dấu hiệu giả mạo trong phiên eKYC.")}
        </p>
      </div>

      {/* Challenge Code */}
      <div className="paper-card flex items-center justify-between gap-4 px-4 py-3.5">
        <div className="flex items-center gap-2 text-[13.5px] text-[#4A5860]">
          <Hash className="h-4 w-4 text-[#9A5B3F]" aria-hidden="true" />
          <span>Mã thử thách</span>
        </div>
        <span className="font-mono-code text-[17px] font-bold tracking-[0.22em] text-[#1D2930]">
          {result.challengeCode ? formatSpacedCode(result.challengeCode) : "--"}
        </span>
      </div>

      {/* Multi-layer Analysis */}
      <div className="pt-2">
        <h3 className="text-[16.5px] font-bold text-[#1D2930]">
          Phân tích đa lớp
        </h3>
        <p className="text-[12.5px] text-[#5F6A71]">
          Kết quả từ các mô hình phòng chống Deepfake
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        {/* rPPG Layer */}
        <div className="paper-card p-5 space-y-3.5">
          <div className="flex items-center gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              style={{
                backgroundColor: `${scoreColor(result.rppgScore)}1E`,
                color: scoreColor(result.rppgScore),
              }}
            >
              <Activity className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-bold text-[#1D2930]">
                Sinh trắc học vi mạch
              </div>
              <div className="text-[12.5px] text-[#5F6A71]">
                rPPG · Nhịp sống qua da
              </div>
            </div>
            <StatusBadge
              label={result.rppgScore >= 0.7 ? "Thật" : "Giả mạo"}
              tone={result.rppgScore >= 0.7 ? "success" : "danger"}
              compact
            />
          </div>

          <ScoreBar
            label="Điểm tín hiệu sống"
            value={result.rppgScore}
            toneColor={scoreColor(result.rppgScore)}
          />

          <div className="space-y-1.5 text-[12.5px]">
            <div className="flex justify-between">
              <span className="text-[#5F6A71]">Nhịp ước tính</span>
              <span className="font-mono-code text-[#4A5860]">
                {estimateBpm(result.rppgScore)} BPM
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5F6A71]">Biên độ màu da</span>
              <span className="font-mono-code text-[#4A5860]">
                Đang phân tích vi mạch
              </span>
            </div>
          </div>
        </div>

        {/* A/V Sync Layer */}
        <div className="paper-card p-5 space-y-3.5">
          <div className="flex items-center gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              style={{
                backgroundColor: `${scoreColor(result.avSyncScore)}1E`,
                color: scoreColor(result.avSyncScore),
              }}
            >
              <Waves className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-bold text-[#1D2930]">
                Đồng bộ âm thanh – khẩu hình
              </div>
              <div className="text-[12.5px] text-[#5F6A71]">
                Khớp giọng đọc với chuyển động môi
              </div>
            </div>
            <StatusBadge
              label={result.avSyncScore >= 0.7 ? "Khớp" : "Lệch"}
              tone={result.avSyncScore >= 0.7 ? "success" : "danger"}
              compact
            />
          </div>

          <ScoreBar
            label="Điểm khớp khẩu hình"
            value={result.avSyncScore}
            toneColor={scoreColor(result.avSyncScore)}
          />

          <div className="flex justify-between text-[12.5px]">
            <span className="text-[#5F6A71]">Mã đọc thử thách</span>
            <span className="font-mono-code text-[#4A5860]">
              {result.challengeCode
                ? formatSpacedCode(result.challengeCode)
                : "--"}
            </span>
          </div>
        </div>
      </div>

      {/* Virtual Cam Check */}
      <div className="paper-card flex items-start gap-3 p-5">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
            result.isVirtualCam
              ? "bg-[#A8261C]/12 text-[#A8261C]"
              : "bg-[#2C7A52]/12 text-[#2C7A52]"
          }`}
        >
          {result.isVirtualCam ? (
            <VideoOff className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Video className="h-5 w-5" aria-hidden="true" />
          )}
        </div>
        <div>
          <div className="text-[15.5px] font-bold text-[#1D2930]">
            Kiểm tra thiết bị
          </div>
          <div className="text-[12.5px] text-[#5F6A71]">Chống camera ảo</div>
          <div className="mt-2">
            <StatusBadge
              label={result.isVirtualCam ? "Camera ảo" : "Camera gốc"}
              tone={result.isVirtualCam ? "danger" : "success"}
              icon={
                result.isVirtualCam ? (
                  <ShieldAlert className="h-3.5 w-3.5" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )
              }
            />
          </div>
        </div>
      </div>

      <HashIdCard hashId={result.hashId} />

      <button
        type="button"
        onClick={onBack}
        className="flex h-[50px] w-full items-center justify-center gap-2 rounded-xl border border-[#CFC3AE] bg-white px-5 text-[14.5px] font-semibold text-[#1D2930] transition-colors hover:bg-[#F0E9DC]"
      >
        <CheckCheck className="h-[18px] w-[18px]" aria-hidden="true" />
        <span>Hoàn tất</span>
      </button>
    </div>
  );
}

function ShieldBody({
  result,
  onBack,
}: {
  result: ShieldResult;
  onBack: () => void;
}) {
  const preview =
    result.localProtectedUrl ||
    result.localOriginalUrl ||
    getCachedSessionImage(result.hashId);

  return (
    <div className="space-y-4">
      <div
        className="rounded-2xl border p-5"
        style={{
          borderColor: "#2C7A5255",
          background: "linear-gradient(135deg, #2C7A521E 0%, #FFFCF5 100%)",
        }}
      >
        <div className="flex items-center gap-3.5">
          <div className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full border border-[#2C7A52]/40 bg-[#2C7A52]/16 text-[#2C7A52]">
            <Shield className="h-7 w-7" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-[17.5px] font-extrabold tracking-tight text-[#2C7A52]">
              ẢNH ĐÃ ĐƯỢC BẢO VỆ
            </h2>
            <p className="font-mono-code mt-0.5 text-[12.5px] font-bold text-[#2C7A52]">
              Kết quả: đã niêm phong
            </p>
          </div>
          <SealStamp label="ĐÃ NIÊM PHONG" size={84} />
        </div>
        <p className="mt-3.5 text-[13.5px] leading-relaxed text-[#4A5860]">
          Nhiễu đối nghịch FGSM đã được chèn thành công và không làm thay đổi
          cảm nhận thị giác của con người.
        </p>
      </div>

      {preview && (
        <div className="relative mx-auto max-w-[380px] overflow-hidden rounded-[14px] bg-[#12171A] aspect-[4/5]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={preview}
            alt="Ảnh đã được bảo vệ"
            className="h-full w-full object-cover"
          />
          <span className="font-mono-code absolute bottom-3 left-3 rounded-full border border-[#175A6B]/40 bg-[#F6F1E7]/90 px-2.5 py-1 text-[11.5px] font-semibold text-[#175A6B]">
            FGSM ε={result.epsilon.toFixed(2)}
          </span>
        </div>
      )}

      <div>
        <h3 className="text-[16.5px] font-bold text-[#1D2930]">
          Hiệu quả bảo vệ
        </h3>
        <p className="text-[12.5px] text-[#5F6A71]">
          Thông số từ mô hình chống nhận diện
        </p>
      </div>

      <div className="paper-card space-y-4 p-5">
        <ScoreBar
          label="Khả năng chống nhận diện AI"
          value={result.evasionScore}
          toneColor="#2C7A52"
        />
        <div className="h-px bg-[#E6DDCD]" />
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-[#E6DDCD] bg-[#F0E9DC] p-2.5">
            <div className="text-[11.5px] text-[#5F6A71]">PSNR</div>
            <div className="font-mono-code mt-1 text-[13.5px] font-bold text-[#175A6B]">
              {result.psnr.toFixed(1)} dB
            </div>
          </div>
          <div className="rounded-xl border border-[#E6DDCD] bg-[#F0E9DC] p-2.5">
            <div className="text-[11.5px] text-[#5F6A71]">Epsilon (ε)</div>
            <div className="font-mono-code mt-1 text-[13.5px] font-bold text-[#9A5B3F]">
              {result.epsilon.toFixed(2)}
            </div>
          </div>
          <div className="rounded-xl border border-[#E6DDCD] bg-[#F0E9DC] p-2.5">
            <div className="text-[11.5px] text-[#5F6A71]">Chống AI</div>
            <div className="font-mono-code mt-1 text-[13.5px] font-bold text-[#2C7A52]">
              {formatPercent(result.evasionScore)}
            </div>
          </div>
        </div>
      </div>

      <HashIdCard hashId={result.hashId} />

      <button
        type="button"
        onClick={onBack}
        className="flex h-[50px] w-full items-center justify-center gap-2 rounded-xl border border-[#CFC3AE] bg-white px-5 text-[14.5px] font-semibold text-[#1D2930] transition-colors hover:bg-[#F0E9DC]"
      >
        <CheckCheck className="h-[18px] w-[18px]" aria-hidden="true" />
        <span>Hoàn tất</span>
      </button>
    </div>
  );
}
