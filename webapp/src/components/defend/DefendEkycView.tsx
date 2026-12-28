"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  FlaskConical,
  Lightbulb,
  Loader2,
  Lock,
  Mic,
  RefreshCw,
  ScanFace,
  ShieldCheck,
  Video,
  VideoOff,
  Volume2,
} from "lucide-react";
import { generateChallengeCode } from "@/lib/challenge";
import { formatSpacedCode } from "@/lib/formatters";
import { useAppStore } from "@/lib/store";
import type { VerificationResult } from "@/lib/types";
import { detectVirtualCameraLabel } from "@/lib/validation";
import {
  getPhaseMeta,
  ScannerOverlay,
  type ScannerPhase,
} from "@/components/defend/ScannerOverlay";
import { StatusBadge } from "@/components/ui/Primitives";

type FlowState = "idle" | "initializing" | "recording" | "analyzing";

const RECORD_DURATION_MS = 5000;

export function DefendEkycView({
  isActive,
  onResult,
}: {
  isActive: boolean;
  onResult: (result: VerificationResult) => void;
}) {
  const { config, addVerification, showToast } = useAppStore();

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sessionTokenRef = useRef(0);
  const recorderRef = useRef<MediaRecorder | null>(null);

  const [flow, setFlow] = useState<FlowState>("idle");
  const [phase, setPhase] = useState<ScannerPhase>("idle");
  const [challenge, setChallenge] = useState<string>(() =>
    generateChallengeCode()
  );
  const [status, setStatus] = useState("Camera sẽ khởi động khi bạn bắt đầu.");
  const [progress, setProgress] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(5);
  const [cameraReady, setCameraReady] = useState(false);
  const [simulated, setSimulated] = useState(false);
  const [isVirtualCam, setIsVirtualCam] = useState(false);
  const [permissionDialogOpen, setPermissionDialogOpen] = useState(false);

  const busy = flow !== "idle";
  const phaseMeta = getPhaseMeta(phase);

  const stopMedia = useCallback(() => {
    if (
      recorderRef.current &&
      recorderRef.current.state !== "inactive"
    ) {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const cancelActiveSession = useCallback(() => {
    sessionTokenRef.current += 1;
    stopMedia();
    setFlow("idle");
    setPhase("idle");
    setStatus("Camera sẽ khởi động khi bạn bắt đầu.");
    setProgress(0);
    setSecondsLeft(5);
    setCameraReady(false);
    setSimulated(false);
    setIsVirtualCam(false);
  }, [stopMedia]);

  useEffect(() => {
    if (!isActive) {
      cancelActiveSession();
    }
  }, [isActive, cancelActiveSession]);

  useEffect(() => {
    return () => {
      sessionTokenRef.current += 1;
      stopMedia();
    };
  }, [stopMedia]);

  const runCountdown = useCallback(
    async (options: { isSimulated: boolean; virtualCamDetected: boolean }) => {
      const token = ++sessionTokenRef.current;
      const useSim = options.isSimulated;

      setFlow("recording");
      setPhase("scanning");
      setProgress(0);
      setSecondsLeft(5);
      setSimulated(useSim);
      setStatus(
        useSim
          ? "Đang mô phỏng ghi video + âm thanh trong 5 giây..."
          : "Đang quay video và ghi âm micro..."
      );

      let recordedChunks: Blob[] = [];
      let recorderDonePromise: Promise<Blob | null> | null = null;

      if (!useSim && streamRef.current && typeof MediaRecorder !== "undefined") {
        try {
          const recorder = new MediaRecorder(streamRef.current);
          recorderRef.current = recorder;
          recorderDonePromise = new Promise<Blob | null>((resolve) => {
            recorder.ondataavailable = (ev) => {
              if (ev.data && ev.data.size > 0) {
                recordedChunks.push(ev.data);
              }
            };
            recorder.onstop = () => {
              if (recordedChunks.length === 0) {
                resolve(null);
              } else {
                resolve(
                  new Blob(recordedChunks, {
                    type: recorder.mimeType || "video/webm",
                  })
                );
              }
            };
            recorder.onerror = () => resolve(null);
          });
          recorder.start(250);
        } catch {
          recordedChunks = [];
          recorderDonePromise = null;
          setSimulated(true);
          setStatus("Không ghi được video. Đang mô phỏng phiên eKYC...");
        }
      }

      const startedAt = Date.now();
      while (sessionTokenRef.current === token) {
        await new Promise((r) => setTimeout(r, 100));
        if (sessionTokenRef.current !== token) return;
        const elapsed = Date.now() - startedAt;
        const ratio = Math.min(1, Math.max(0, elapsed / RECORD_DURATION_MS));
        const left = Math.min(
          5,
          Math.max(0, Math.ceil((RECORD_DURATION_MS - elapsed) / 1000))
        );
        setProgress(ratio);
        setSecondsLeft(left);
        if (elapsed >= RECORD_DURATION_MS) break;
      }

      if (sessionTokenRef.current !== token) return;

      let recordedBlob: Blob | null = null;
      if (
        recorderRef.current &&
        recorderRef.current.state !== "inactive" &&
        recorderDonePromise
      ) {
        try {
          recorderRef.current.stop();
          recordedBlob = await recorderDonePromise;
        } catch {
          recordedBlob = null;
        }
      }

      if (sessionTokenRef.current !== token) return;

      setFlow("analyzing");
      setPhase("scanning");
      setProgress(1);
      setStatus("Đang phân tích rPPG, A/V Sync và nguồn camera...");

      try {
        const formData = new FormData();
        formData.append("challenge_code", challenge);
        formData.append(
          "device_info",
          typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 180) : "Web"
        );
        formData.append("mockMode", String(config.mockMode));
        formData.append(
          "is_virtual_cam_hint",
          String(options.virtualCamDetected)
        );
        if (!config.mockMode) {
          formData.append("backendUrl", config.baseUrl);
        }
        if (recordedBlob && recordedBlob.size > 0) {
          formData.append(
            "video",
            new File([recordedBlob], `ekyc_${Date.now()}.webm`, {
              type: recordedBlob.type || "video/webm",
            })
          );
        }

        const res = await fetch("/api/defend/verify", {
          method: "POST",
          body: formData,
        });
        const data = (await res.json()) as VerificationResult & {
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || `Lỗi máy chủ (${res.status})`);
        }

        if (sessionTokenRef.current !== token) return;

        addVerification(data);
        setFlow("idle");
        setPhase("ready");
        setProgress(1);
        setStatus(
          data.verdict === "PASS"
            ? "Xác thực hoàn tất. Kết quả hợp lệ."
            : "Xác thực hoàn tất. Phát hiện dấu hiệu giả mạo."
        );
        onResult(data);
      } catch (err) {
        if (sessionTokenRef.current !== token) return;
        const msg =
          err instanceof Error ? err.message : "Phân tích eKYC thất bại.";
        setFlow("idle");
        setPhase("warning");
        setStatus("Phân tích thất bại. Vui lòng thử lại.");
        showToast(`Phân tích eKYC thất bại: ${msg}`, "danger");
      }
    },
    [addVerification, challenge, config.baseUrl, config.mockMode, onResult, showToast]
  );

  const prepareAndStart = async () => {
    setFlow("initializing");
    setPhase("scanning");
    setStatus("Đang khởi động camera và kiểm tra quyền...");
    setProgress(0);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setSimulated(true);
      setCameraReady(false);
      showToast(
        "Trình duyệt không hỗ trợ camera. Chuyển sang chế độ mô phỏng.",
        "warning"
      );
      await runCountdown({ isSimulated: true, virtualCamDetected: false });
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
          audio: true,
        });
      } catch (firstErr) {
        const errName = firstErr instanceof DOMException ? firstErr.name : "";
        if (
          errName === "NotAllowedError" ||
          errName === "PermissionDeniedError" ||
          errName === "SecurityError"
        ) {
          throw firstErr;
        }
        // Retry with video only if mic is unavailable
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" },
          audio: false,
        });
      }

      streamRef.current = stream;
      const videoTrack = stream.getVideoTracks()[0];
      const virtualDetected = videoTrack
        ? detectVirtualCameraLabel(videoTrack.label)
        : false;
      setIsVirtualCam(virtualDetected);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setCameraReady(true);
      setSimulated(false);
      setPhase("ready");
      setStatus("Camera sẵn sàng. Bắt đầu ghi 5 giây.");
      setFlow("idle");

      await runCountdown({
        isSimulated: false,
        virtualCamDetected: virtualDetected,
      });
    } catch (err) {
      const errName = err instanceof DOMException ? err.name : "";
      if (
        errName === "NotAllowedError" ||
        errName === "PermissionDeniedError"
      ) {
        setFlow("idle");
        setPhase("warning");
        setStatus("Cần quyền camera để thực hiện xác thực eKYC.");
        setPermissionDialogOpen(true);
        return;
      }

      setSimulated(true);
      setCameraReady(false);
      showToast(
        "Không thể truy cập camera. Chuyển sang chế độ mô phỏng để tiếp tục.",
        "warning"
      );
      await runCountdown({ isSimulated: true, virtualCamDetected: false });
    }
  };

  const handlePrimaryAction = () => {
    if (busy) return;
    if (cameraReady && streamRef.current) {
      void runCountdown({
        isSimulated: false,
        virtualCamDetected: isVirtualCam,
      });
      return;
    }
    void prepareAndStart();
  };

  let buttonLabel = "Bắt đầu xác thực";
  if (flow === "initializing") buttonLabel = "Đang khởi động camera...";
  else if (flow === "recording") buttonLabel = `Đang ghi · còn ${secondsLeft}s`;
  else if (flow === "analyzing") buttonLabel = "Đang phân tích đa lớp...";
  else if (cameraReady) buttonLabel = "Ghi phiên eKYC mới";

  const hardwareActive = cameraReady && !simulated;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] border border-[#9A5B3F]/30 bg-[#9A5B3F]/12 text-[#9A5B3F]">
            <ScanFace className="h-[22px] w-[22px]" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-[19px] font-bold text-[#1D2930]">
              Xác thực danh tính
            </h1>
            <p className="text-[12.5px] text-[#4A5860]">
              eKYC · Kiểm tra người thật
            </p>
          </div>
        </div>
        <StatusBadge
          label="Trực tiếp"
          tone="danger"
          icon={<span className="h-2 w-2 rounded-full bg-[#A8261C]" />}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Left: Challenge + Viewfinder */}
        <div className="space-y-4 lg:col-span-6">
          {/* Challenge Banner */}
          <div className="paper-card p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] bg-[#9A5B3F]/15 text-[#9A5B3F]">
                <Volume2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] text-[#4A5860]">
                  Vui lòng nhìn thẳng và đọc to dãy số:
                </p>
                <div
                  className="font-mono-code mt-1 text-[28px] font-bold tracking-[0.2em] text-[#1D2930] sm:text-[30px]"
                  aria-live="polite"
                >
                  {formatSpacedCode(challenge)}
                </div>
                <p className="mt-1 text-[12px] text-[#5F6A71]">
                  Hệ thống đối chiếu khẩu hình với sóng âm trong 4–5 giây.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setChallenge(generateChallengeCode())}
                title="Tạo mã mới"
                aria-label="Tạo mã thử thách mới"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#9A5B3F] transition-colors hover:bg-[#9A5B3F]/12 disabled:text-[#5F6A71] disabled:hover:bg-transparent"
              >
                <RefreshCw className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Oval Scanner Viewfinder */}
          <div className="paper-card p-4 sm:p-5">
            <ScannerOverlay phase={phase} progress={progress}>
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className={`h-full w-full -scale-x-100 object-cover ${
                  cameraReady ? "block" : "hidden"
                }`}
              />

              {!cameraReady && (
                <div
                  className="flex h-full w-full flex-col items-center justify-center px-6 text-center"
                  style={{
                    background:
                      "radial-gradient(circle at 50% 38%, #1D2529 0%, #12171A 90%)",
                  }}
                >
                  <div className="flex h-20 w-20 items-center justify-center rounded-full border border-[#5FBFA8]/40 bg-[#1D2529]/85 text-[#5FBFA8]">
                    {simulated ? (
                      <FlaskConical className="h-9 w-9" aria-hidden="true" />
                    ) : (
                      <ScanFace className="h-9 w-9" aria-hidden="true" />
                    )}
                  </div>
                  <p className="mt-3.5 text-[13.5px] font-semibold text-[#A9B4B8]">
                    {simulated
                      ? "Chế độ mô phỏng camera"
                      : "Camera chưa hoạt động"}
                  </p>
                  <p
                    className="mt-1 text-[12.5px] font-semibold"
                    style={{ color: phaseMeta.stageColor }}
                  >
                    {phaseMeta.label}
                  </p>
                </div>
              )}

              {flow === "recording" && (
                <div className="absolute top-4 inset-x-0 flex justify-center">
                  <span className="font-mono-code inline-flex items-center gap-1.5 rounded-full bg-[#E0736A]/92 px-3 py-1 text-[11px] font-bold text-white shadow">
                    <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
                    REC {secondsLeft}s
                  </span>
                </div>
              )}
            </ScannerOverlay>
          </div>
        </div>

        {/* Right: Telemetry, Controls & Guidance */}
        <div className="space-y-4 lg:col-span-6">
          {/* Telemetry Pills */}
          <div className="flex flex-wrap gap-2">
            <TelemetryPill
              icon={<Activity className="h-3.5 w-3.5" />}
              label={
                flow === "recording" ? "rPPG: Đang đo..." : "rPPG: Chờ tín hiệu"
              }
              color={flow === "recording" ? "#175A6B" : "#4A5860"}
            />
            <TelemetryPill
              icon={<Mic className="h-3.5 w-3.5" />}
              label={
                flow === "recording" ? "Đồng bộ A/V: Đang ghi" : "Đồng bộ A/V: Chờ"
              }
              color={flow === "recording" ? "#175A6B" : "#4A5860"}
            />
            <TelemetryPill
              icon={
                hardwareActive ? (
                  <Video className="h-3.5 w-3.5" />
                ) : (
                  <VideoOff className="h-3.5 w-3.5" />
                )
              }
              label={
                hardwareActive
                  ? "Camera: Phần cứng gốc"
                  : simulated
                  ? "Camera: Mô phỏng"
                  : "Camera: Chưa kết nối"
              }
              color={
                hardwareActive ? "#2C7A52" : simulated ? "#8A5A12" : "#4A5860"
              }
            />
          </div>

          {/* Status & Action Controls */}
          <div className="paper-card space-y-3.5 p-4">
            <div
              className="flex items-center gap-2.5 rounded-xl border px-3.5 py-3"
              style={{ borderColor: `${phaseMeta.lightColor}4D` }}
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: phaseMeta.lightColor }}
                aria-hidden="true"
              />
              <span className="flex-1 text-[13px] leading-snug text-[#1D2930]">
                {status}
              </span>
              {(flow === "recording" || flow === "analyzing") && (
                <span
                  className="font-mono-code text-[14px] font-bold"
                  style={{ color: phaseMeta.lightColor }}
                >
                  {flow === "recording" ? `${secondsLeft}s` : "···"}
                </span>
              )}
            </div>

            {(flow === "recording" || flow === "analyzing") && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E6DDCD]">
                <div
                  className="h-full rounded-full transition-all duration-100"
                  style={{
                    width: `${progress * 100}%`,
                    backgroundColor: phaseMeta.lightColor,
                  }}
                />
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handlePrimaryAction}
              className="flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#175A6B] px-5 text-[15px] font-semibold text-white transition-colors hover:bg-[#104652] disabled:cursor-not-allowed disabled:bg-[#175A6B]/80"
            >
              {busy ? (
                <Loader2 className="h-[18px] w-[18px] animate-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              )}
              <span>{buttonLabel}</span>
            </button>
          </div>

          {/* Guidance Card */}
          <div className="paper-card p-4">
            <div className="flex items-center gap-2 text-[14px] font-semibold text-[#1D2930]">
              <Lightbulb className="h-4 w-4 text-[#8A5A12]" aria-hidden="true" />
              <span>Điều kiện xác thực tốt nhất</span>
            </div>
            <ul className="mt-2.5 space-y-1.5 text-[13px] leading-relaxed text-[#4A5860]">
              <li>• Giữ khuôn mặt trong khung oval, nhìn thẳng vào camera.</li>
              <li>
                • Đảm bảo ánh sáng đều, tránh ngược sáng và không đeo khẩu trang.
              </li>
              <li>
                • Đọc to dãy số, không che miệng để đồng bộ khẩu hình chính xác.
              </li>
            </ul>
            <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#F0E9DC] px-3 py-2.5 text-[12px] text-[#4A5860]">
              <Lock className="h-4 w-4 shrink-0 text-[#175A6B]" aria-hidden="true" />
              <span>
                Video &amp; âm thanh chỉ dùng để đối chiếu, không lưu vĩnh viễn.
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Camera Permission Denied Modal */}
      {permissionDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12171A]/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="permission-dialog-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E6DDCD] bg-[#FFFCF5] p-6 shadow-2xl">
            <h2
              id="permission-dialog-title"
              className="text-[18px] font-bold text-[#1D2930]"
            >
              Cần quyền camera &amp; micro
            </h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-[#4A5860]">
              Trình duyệt chưa cho phép truy cập Camera/Microphone để quay video
              liveness và đồng bộ khẩu hình – âm thanh. Hãy cấp quyền trên thanh
              địa chỉ hoặc chạy ở chế độ mô phỏng.
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPermissionDialogOpen(false)}
                className="rounded-xl px-4 py-2.5 text-[14px] font-semibold text-[#175A6B] hover:bg-[#175A6B]/10"
              >
                Để sau
              </button>
              <button
                type="button"
                onClick={() => {
                  setPermissionDialogOpen(false);
                  void runCountdown({
                    isSimulated: true,
                    virtualCamDetected: false,
                  });
                }}
                className="rounded-xl border border-[#CFC3AE] bg-white px-4 py-2.5 text-[14px] font-semibold text-[#1D2930] hover:bg-[#F0E9DC]"
              >
                Dùng mô phỏng
              </button>
              <button
                type="button"
                onClick={() => {
                  setPermissionDialogOpen(false);
                  void prepareAndStart();
                }}
                className="rounded-xl bg-[#175A6B] px-4 py-2.5 text-[14px] font-semibold text-white hover:bg-[#104652]"
              >
                Thử lại
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TelemetryPill({
  icon,
  label,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  color: string;
}) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-[#E6DDCD] bg-[#FFFCF5] px-3 py-1.5 text-[12px] font-semibold"
      style={{ color }}
    >
      {icon}
      <span>{label}</span>
    </span>
  );
}
