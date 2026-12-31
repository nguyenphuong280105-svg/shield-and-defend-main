"use client";

import React from "react";
import {
  Activity,
  ArrowLeft,
  CheckCheck,
  FileDown,
  FlaskConical,
  Hash,
  HelpCircle,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Video,
  VideoOff,
  Waves,
} from "lucide-react";
import { exportSessionPdfReport } from "@/lib/pdf-report";
import {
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
          className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-primary)] transition-colors hover:bg-[#E6DDCD]/60"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <div>
          <h1 className="text-[19px] font-bold text-[var(--text-primary)]">
            Kết quả phân tích
          </h1>
          <p className="text-[12.5px] text-[var(--text-muted)]">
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
  const fake = result.verdict === "FAKE";
  const inconclusive = result.verdict === "INCONCLUSIVE";

  const toneColor = pass
    ? "#2C7A52"
    : fake
    ? "#A8261C"
    : inconclusive
    ? "#8A5A12"
    : "#A8261C";

  const title = pass
    ? "XÁC THỰC HỢP LỆ"
    : fake
    ? "CẢNH BÁO GIẢ MẠO"
    : inconclusive
    ? "CHƯA KẾT LUẬN ĐƯỢC"
    : "KHÔNG XÁC THỰC ĐƯỢC";

  const subtitle = pass
    ? "Kết quả: hợp lệ"
    : fake
    ? "Kết quả: nghi giả mạo"
    : inconclusive
    ? "Tín hiệu chưa đủ kết luận"
    : "Lỗi máy chủ hoặc thiết bị";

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
            ) : inconclusive ? (
              <HelpCircle className="h-7 w-7" aria-hidden="true" />
            ) : (
              <ShieldAlert className="h-7 w-7" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                className="text-[17.5px] font-extrabold tracking-tight"
                style={{ color: toneColor }}
              >
                {title}
              </h2>
              {result.isSimulated && (
                <StatusBadge
                  label="MÔ PHỎNG"
                  tone="warning"
                  icon={<FlaskConical className="h-3.5 w-3.5" />}
                />
              )}
            </div>
            <p
              className="font-mono-code mt-0.5 text-[12.5px] font-bold"
              style={{ color: toneColor }}
            >
              {subtitle}
            </p>
          </div>
          {pass && !result.isSimulated && (
            <SealStamp label="ĐÃ XÁC THỰC" size={84} />
          )}
        </div>
        <p className="mt-3.5 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
          {result.reason || subtitle}
        </p>
      </div>

      {/* Challenge Code */}
      <div className="paper-card flex items-center justify-between gap-4 px-4 py-3.5">
        <div className="flex items-center gap-2 text-[13.5px] text-[var(--text-secondary)]">
          <Hash className="h-4 w-4 text-[#9A5B3F]" aria-hidden="true" />
          <span>Mã thử thách</span>
        </div>
        <span className="font-mono-code text-[17px] font-bold tracking-[0.22em] text-[var(--text-primary)]">
          {result.challengeCode ? formatSpacedCode(result.challengeCode) : "--"}
        </span>
      </div>

      {/* Multi-layer Analysis */}
      <div className="pt-2">
        <h3 className="text-[16.5px] font-bold text-[var(--text-primary)]">
          Phân tích đa lớp
        </h3>
        <p className="text-[12.5px] text-[var(--text-muted)]">
          Chỉ hiển thị số liệu đo thực tế từ video/âm thanh
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        {/* rPPG Layer */}
        <div className="paper-card p-5 space-y-3.5">
          <div className="flex items-center gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              style={{
                backgroundColor:
                  result.rppgScore != null
                    ? `${scoreColor(result.rppgScore)}1E`
                    : "#4A58601E",
                color:
                  result.rppgScore != null
                    ? scoreColor(result.rppgScore)
                    : "#5F6A71",
              }}
            >
              <Activity className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-bold text-[var(--text-primary)]">
                Sinh trắc học vi mạch
              </div>
              <div className="text-[12.5px] text-[var(--text-muted)]">
                rPPG · {result.rppgMethod || "POS / CHROM"}
              </div>
            </div>
            <StatusBadge
              label={
                result.rppgScore == null
                  ? "Chưa đo"
                  : result.rppgScore >= 0.65
                  ? "Đạt"
                  : "Thấp"
              }
              tone={
                result.rppgScore == null
                  ? "neutral"
                  : result.rppgScore >= 0.65
                  ? "success"
                  : "danger"
              }
              compact
            />
          </div>

          {result.rppgScore != null ? (
            <ScoreBar
              label="Điểm tín hiệu sống"
              value={result.rppgScore}
              toneColor={scoreColor(result.rppgScore)}
            />
          ) : (
            <div className="rounded-lg bg-[var(--surface-sunken)] px-3 py-2 text-[12.5px] text-[var(--text-muted)]">
              Chưa đo được điểm rPPG.
            </div>
          )}

          <div className="space-y-1.5 text-[12.5px]">
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">Nhịp tim đo thực tế</span>
              <span className="font-mono-code text-[var(--text-secondary)]">
                {result.measuredBpm != null
                  ? `${result.measuredBpm.toFixed(1)} BPM`
                  : "Chưa đo được"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">Tỷ lệ tín hiệu/nhiễu (SNR)</span>
              <span className="font-mono-code text-[var(--text-secondary)]">
                {result.rppgSnrDb != null
                  ? `${result.rppgSnrDb.toFixed(2)} dB`
                  : "Chưa đo được"}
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
                backgroundColor:
                  result.avSyncScore != null
                    ? `${scoreColor(result.avSyncScore)}1E`
                    : "#4A58601E",
                color:
                  result.avSyncScore != null
                    ? scoreColor(result.avSyncScore)
                    : "#5F6A71",
              }}
            >
              <Waves className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-bold text-[var(--text-primary)]">
                Khẩu hình &amp; Giọng đọc
              </div>
              <div className="text-[12.5px] text-[var(--text-muted)]">
                Tương quan mở môi – âm lượng &amp; khớp số
              </div>
            </div>
            <StatusBadge
              label={
                result.avSyncScore == null
                  ? "Chưa đo"
                  : result.avSyncScore >= 0.55
                  ? "Khớp"
                  : "Lệch"
              }
              tone={
                result.avSyncScore == null
                  ? "neutral"
                  : result.avSyncScore >= 0.55
                  ? "success"
                  : "danger"
              }
              compact
            />
          </div>

          {result.avSyncScore != null ? (
            <ScoreBar
              label="Điểm đồng bộ A/V"
              value={result.avSyncScore}
              toneColor={scoreColor(result.avSyncScore)}
            />
          ) : (
            <div className="rounded-lg bg-[var(--surface-sunken)] px-3 py-2 text-[12.5px] text-[var(--text-muted)]">
              Chưa đo được điểm đồng bộ khẩu hình.
            </div>
          )}

          <div className="space-y-1.5 text-[12.5px]">
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">Đọc đúng dãy số</span>
              <span className="font-mono-code text-[var(--text-secondary)]">
                {result.spokenDigitsMatch === true
                  ? "Khớp"
                  : result.spokenDigitsMatch === false
                  ? "Không khớp"
                  : "Chưa kiểm tra"}
              </span>
            </div>
            {result.recognizedTranscript && (
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-muted)]">Nhận dạng giọng nói</span>
                <span className="font-mono-code line-clamp-2 text-right text-[var(--text-secondary)]">
                  {result.recognizedTranscript}
                </span>
              </div>
            )}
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
          <div className="text-[15.5px] font-bold text-[var(--text-primary)]">
            Kiểm tra thiết bị
          </div>
          <div className="text-[12.5px] text-[var(--text-muted)]">Phát hiện camera ảo</div>
          <div className="mt-2">
            <StatusBadge
              label={result.isVirtualCam ? "Nghi camera ảo" : "Chưa hỗ trợ"}
              tone={result.isVirtualCam ? "danger" : "info"}
              icon={
                result.isVirtualCam ? (
                  <ShieldAlert className="h-3.5 w-3.5" />
                ) : (
                  <Video className="h-3.5 w-3.5" />
                )
              }
            />
          </div>
        </div>
      </div>

      {result.hashId && <HashIdCard hashId={result.hashId} />}

      {/* Explainability Breakdown (no internal numeric thresholds exposed) */}
      <div className="paper-card p-4 space-y-2.5">
        <div className="text-[13.5px] font-bold text-[var(--text-primary)]">
          Chi tiết các lớp kiểm tra
        </div>
        {result.layers && Object.keys(result.layers).length > 0 ? (
          <ul className="space-y-1.5 text-[12.5px] text-[var(--text-secondary)]">
            {[
              ["quality", "Chất lượng đầu vào"],
              ["anti_spoof", "Chống ảnh in & màn hình"],
              ["deepfake", "Phát hiện ảnh tổng hợp AI (tùy chọn)"],
              ["challenge", "Thử thách ngẫu nhiên"],
              ["identity", "Đồng nhất danh tính"],
              ["rppg", "Nhịp sống (tín hiệu phụ)"],
              ["lip_sync", "Khẩu hình & giọng đọc (tín hiệu phụ)"],
            ].map(([key, title]) => {
              const info = result.layers?.[key];
              if (!info || info.status === "disabled") return null;
              const badgeLabel =
                info.status === "pass"
                  ? "Đạt"
                  : info.status === "fail"
                  ? "Không đạt"
                  : info.status === "disabled"
                  ? "Đang tắt"
                  : "Cần kiểm tra lại";
              const tone =
                info.status === "pass"
                  ? "success"
                  : info.status === "fail"
                  ? "danger"
                  : "warning";
              return (
                <li
                  key={key}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-1.5 last:border-b-0 last:pb-0"
                >
                  <div>
                    <strong className="text-[var(--text-primary)]">{title}:</strong>{" "}
                    <span>{info.label}</span>
                  </div>
                  <StatusBadge label={badgeLabel} tone={tone} compact />
                </li>
              );
            })}
          </ul>
        ) : (
          <ul className="space-y-1.5 text-[12.5px] text-[var(--text-secondary)]">
            <li>
              • <strong>Kết luận:</strong>{" "}
              {result.reason || "Chưa có chi tiết cho phiên này."}
            </li>
            <li>
              • <strong>Thiết bị camera:</strong>{" "}
              {result.isVirtualCam
                ? "Cảnh báo phát hiện tên thiết bị thuộc nhóm camera ảo."
                : "Chưa hỗ trợ phát hiện camera ảo đáng tin cậy (chỉ kiểm tra từ khóa tên thiết bị)."}
            </li>
          </ul>
        )}
      </div>

      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          onClick={() => exportSessionPdfReport({ verification: result })}
          className="flex h-[50px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--primary-accent)] px-5 text-[14.5px] font-semibold text-white transition-colors hover:bg-[var(--primary-pressed)]"
        >
          <FileDown className="h-[18px] w-[18px]" aria-hidden="true" />
          <span>Xuất báo cáo PDF</span>
        </button>
        <button
          type="button"
          onClick={onBack}
          className="flex h-[50px] flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-5 text-[14.5px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-sunken)]"
        >
          <CheckCheck className="h-[18px] w-[18px]" aria-hidden="true" />
          <span>Hoàn tất</span>
        </button>
      </div>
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
          borderColor: result.isSimulated ? "#8A5A1255" : "#2C7A5255",
          background: result.isSimulated
            ? "linear-gradient(135deg, #8A5A121E 0%, #FFFCF5 100%)"
            : "linear-gradient(135deg, #2C7A521E 0%, #FFFCF5 100%)",
        }}
      >
        <div className="flex items-center gap-3.5">
          <div
            className={`flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full border ${
              result.isSimulated
                ? "border-[#8A5A12]/40 bg-[#8A5A12]/16 text-[#8A5A12]"
                : "border-[#2C7A52]/40 bg-[#2C7A52]/16 text-[#2C7A52]"
            }`}
          >
            <Shield className="h-7 w-7" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                className={`text-[17.5px] font-extrabold tracking-tight ${
                  result.isSimulated ? "text-[#8A5A12]" : "text-[#2C7A52]"
                }`}
              >
                {result.isSimulated
                  ? "ẢNH THỬ NGHIỆM (MÔ PHỎNG)"
                  : "ẢNH ĐÃ ĐƯỢC BẢO VỆ"}
              </h2>
              {result.isSimulated && (
                <StatusBadge label="MÔ PHỎNG" tone="warning" compact />
              )}
            </div>
            <p
              className={`font-mono-code mt-0.5 text-[12.5px] font-bold ${
                result.isSimulated ? "text-[#8A5A12]" : "text-[#2C7A52]"
              }`}
            >
              {result.method ?? "FGSM"} · ε={result.epsilon.toFixed(2)}
            </p>
          </div>
          {!result.isSimulated && <SealStamp label="ĐÃ NIÊM PHONG" size={84} />}
        </div>
        <p className="mt-3.5 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
          {result.note ||
            "Nhiễu đối nghịch đã được tối ưu và đo đạc trên mô hình kiểm chứng."}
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
            {result.method ?? "FGSM"} ε={result.epsilon.toFixed(2)}
          </span>
        </div>
      )}

      <div className="paper-card space-y-4 p-5">
        {result.evasionScore != null ? (
          <ScoreBar
            label="Tỷ lệ đánh lừa mô hình kiểm chứng"
            value={result.evasionScore}
            toneColor="#2C7A52"
          />
        ) : (
          <div className="rounded-lg bg-[var(--surface-sunken)] px-3 py-2 text-[12.5px] text-[var(--text-muted)]">
            Chưa đo được tỷ lệ đánh lừa (chế độ mô phỏng).
          </div>
        )}
        <div className="h-px bg-[#E6DDCD]" />
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-2.5">
            <div className="text-[11px] text-[var(--text-muted)]">PSNR</div>
            <div className="font-mono-code mt-1 text-[13px] font-bold text-[#175A6B]">
              {result.psnr != null ? `${result.psnr.toFixed(1)} dB` : "Chưa đo"}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-2.5">
            <div className="text-[11px] text-[var(--text-muted)]">SSIM</div>
            <div className="font-mono-code mt-1 text-[13px] font-bold text-[#9A5B3F]">
              {result.ssim != null ? result.ssim.toFixed(3) : "Chưa đo"}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-2.5">
            <div className="text-[11px] text-[var(--text-muted)]">Đánh lừa</div>
            <div className="font-mono-code mt-1 text-[13px] font-bold text-[#2C7A52]">
              {result.evasionScore != null
                ? formatPercent(result.evasionScore)
                : "Chưa đo"}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-2.5">
            <div className="text-[11px] text-[var(--text-muted)]">Sau nén JPEG</div>
            <div className="font-mono-code mt-1 text-[13px] font-bold text-[#175A6B]">
              {result.jpegEvasionScore != null
                ? formatPercent(result.jpegEvasionScore)
                : "Chưa đo"}
            </div>
          </div>
        </div>
      </div>

      {result.hashId && <HashIdCard hashId={result.hashId} />}

      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          onClick={() => exportSessionPdfReport({ shield: result })}
          className="flex h-[50px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--primary-accent)] px-5 text-[14.5px] font-semibold text-white transition-colors hover:bg-[var(--primary-pressed)]"
        >
          <FileDown className="h-[18px] w-[18px]" aria-hidden="true" />
          <span>Xuất báo cáo PDF</span>
        </button>
        <button
          type="button"
          onClick={onBack}
          className="flex h-[50px] flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-5 text-[14.5px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-sunken)]"
        >
          <CheckCheck className="h-[18px] w-[18px]" aria-hidden="true" />
          <span>Hoàn tất</span>
        </button>
      </div>
    </div>
  );
}
