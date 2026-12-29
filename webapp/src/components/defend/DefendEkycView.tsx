"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  CheckSquare,
  FlaskConical,
  Lightbulb,
  Loader2,
  Lock,
  Mic,
  RefreshCw,
  ScanFace,
  ShieldCheck,
  Square,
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
import {
  FaceMeshOverlay,
  type FaceTelemetry,
} from "@/components/defend/FaceMeshOverlay";
import { StatusBadge } from "@/components/ui/Primitives";

type FlowState = "idle" | "initializing" | "recording" | "analyzing";

const DURATION_OPTIONS = [10, 15, 20, 30] as const;

export function DefendEkycView({
  isActive,
  onResult,
}: {
  isActive: boolean;
  onResult: (result: VerificationResult) => void;
}) {
  const { config, refreshAudit, showToast } = useAppStore();

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sessionTokenRef = useRef(0);
  const recorderRef = useRef<MediaRecorder | null>(null);

  const [flow, setFlow] = useState<FlowState>("idle");
  const [phase, setPhase] = useState<ScannerPhase>("idle");
  const [challenge, setChallenge] = useState<string>(() =>
    generateChallengeCode()
  );
  const challengeIdRef = useRef<string | null>(null);
  const [challengeActions, setChallengeActions] = useState<
    Array<{ id: string; label: string }>
  >([
    { id: "turn_left", label: "Quay nhẹ đầu sang trái" },
    { id: "blink", label: "Chớp mắt 1–2 lần" },
    { id: "speak_digits", label: "Đọc to dãy số hiển thị" },
  ]);
  const [durationSec, setDurationSec] = useState<number>(10);
  const [consentGiven, setConsentGiven] = useState(false);
  const [saveVideoConsent, setSaveVideoConsent] = useState(false);
  const [devLogEnabled, setDevLogEnabled] = useState(false);
  const [devLabel, setDevLabel] = useState("");
  const [devLabelOptions, setDevLabelOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);
  const [status, setStatus] = useState("Camera sẽ khởi động khi bạn bắt đầu.");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(10);
  const [cameraReady, setCameraReady] = useState(false);
  const [isVirtualCam, setIsVirtualCam] = useState(false);
  const [showFaceMesh, setShowFaceMesh] = useState(true);
  const [meshStatus, setMeshStatus] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  const [meshError, setMeshError] = useState<string | null>(null);
  const [meshResetKey, setMeshResetKey] = useState(0);
  const [telemetry, setTelemetry] = useState<FaceTelemetry>({
    faceCount: 0,
    position: "center",
    distance: "ok",
    stability: "ok",
    yaw: 0,
    ear: 0,
    actionsDone: {
      turn_left: false,
      turn_right: false,
      blink: false,
    },
  });
  const meshFaceCountRef = useRef<number | null>(null);
  const [liveWarnings, setLiveWarnings] = useState<{
    brightness: "ok" | "low" | "high";
    faceCount: number | null;
  }>({ brightness: "ok", faceCount: null });

  const busy = flow !== "idle";
  const phaseMeta = getPhaseMeta(phase);

  useEffect(() => {
    let active = true;
    fetch("/api/defend/dev-config", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.enabled) return;
        setDevLogEnabled(true);
        if (Array.isArray(data.labels)) {
          setDevLabelOptions(data.labels);
        }
      })
      .catch(() => {
        // Ignore; dev selector stays hidden
      });
    return () => {
      active = false;
    };
  }, []);

  // Real-time low-light & multi-person warning while camera is streaming
  useEffect(() => {
    if (!cameraReady || !videoRef.current) {
      setLiveWarnings({ brightness: "ok", faceCount: null });
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    const FaceDetectorCtor = (
      window as unknown as {
        FaceDetector?: new (opts?: { maxDetectedFaces?: number }) => {
          detect: (src: HTMLVideoElement) => Promise<Array<unknown>>;
        };
      }
    ).FaceDetector;
    const detector = FaceDetectorCtor
      ? new FaceDetectorCtor({ maxDetectedFaces: 4 })
      : null;

    const timer = setInterval(async () => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth === 0 || !ctx) {
        return;
      }

      ctx.drawImage(video, 0, 0, 64, 64);
      const data = ctx.getImageData(0, 0, 64, 64).data;
      let sum = 0;
      const n = 64 * 64;
      for (let i = 0; i < data.length; i += 4) {
        sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      }
      const meanLuma = sum / n;
      const brightness =
        meanLuma < 55 ? "low" : meanLuma > 225 ? "high" : "ok";

      let faceCount: number | null = meshFaceCountRef.current;
      if (faceCount === null && detector) {
        try {
          const faces = await detector.detect(video);
          faceCount = faces.length;
        } catch {
          faceCount = null;
        }
      }
      setLiveWarnings({ brightness, faceCount });
    }, 350);

    return () => clearInterval(timer);
  }, [cameraReady]);

  const handleMeshFaceCount = useCallback((count: number) => {
    meshFaceCountRef.current = count;
  }, []);

  const handleMeshTelemetry = useCallback((next: FaceTelemetry) => {
    setTelemetry(next);
  }, []);

  const handleMeshStatus = useCallback(
    (nextStatus: "loading" | "ready" | "error", errorMessage?: string) => {
      setMeshStatus(nextStatus);
      if (nextStatus === "error") {
        setMeshError(
          errorMessage ||
            "Không tải được mô hình MediaPipe Face Landmarker. Hệ thống không giả vờ quét lưới."
        );
      } else {
        setMeshError(null);
      }
    },
    []
  );

  const stopMedia = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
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
    setSecondsLeft(durationSec);
    setCameraReady(false);
    setIsVirtualCam(false);
  }, [durationSec, stopMedia]);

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

  const runRecordingAndVerify = useCallback(
    async (options: {
      virtualCamDetected: boolean;
      simOnly: boolean;
      challengeOverride?: string;
    }) => {
      const token = ++sessionTokenRef.current;
      const totalMs = durationSec * 1000;

      setErrorBanner(null);
      setMeshResetKey((k) => k + 1);
      setTelemetry((prev) => ({
        ...prev,
        actionsDone: { turn_left: false, turn_right: false, blink: false },
      }));
      setFlow("recording");
      setPhase("scanning");
      setProgress(0);
      setSecondsLeft(durationSec);
      setStatus(
        options.simOnly
          ? `Đang chạy phiên mô phỏng ${durationSec} giây...`
          : `Đang quay video & ghi âm micro (${durationSec} giây)...`
      );

      const recordedChunks: Blob[] = [];
      let recorderDonePromise: Promise<Blob | null> | null = null;

      if (!options.simOnly) {
        if (!streamRef.current || typeof MediaRecorder === "undefined") {
          setFlow("idle");
          setPhase("warning");
          const msg =
            "Không xác thực được: trình duyệt không hỗ trợ ghi hình MediaRecorder.";
          setStatus(msg);
          setErrorBanner(msg);
          return;
        }

        try {
          const preferredMime = MediaRecorder.isTypeSupported(
            "video/webm;codecs=vp8,opus"
          )
            ? "video/webm;codecs=vp8,opus"
            : MediaRecorder.isTypeSupported("video/webm")
            ? "video/webm"
            : MediaRecorder.isTypeSupported("video/mp4")
            ? "video/mp4"
            : "";

          const recorder = preferredMime
            ? new MediaRecorder(streamRef.current, { mimeType: preferredMime })
            : new MediaRecorder(streamRef.current);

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
          setFlow("idle");
          setPhase("warning");
          const msg =
            "Không xác thực được: không thể khởi tạo bộ ghi video/âm thanh.";
          setStatus(msg);
          setErrorBanner(msg);
          return;
        }
      }

      const startedAt = Date.now();
      while (sessionTokenRef.current === token) {
        await new Promise((r) => setTimeout(r, 150));
        if (sessionTokenRef.current !== token) return;
        const elapsed = Date.now() - startedAt;
        const ratio = Math.min(1, Math.max(0, elapsed / totalMs));
        const left = Math.min(
          durationSec,
          Math.max(0, Math.ceil((totalMs - elapsed) / 1000))
        );
        setProgress(ratio);
        setSecondsLeft(left);
        if (elapsed >= totalMs) break;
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

      if (!options.simOnly && (!recordedBlob || recordedBlob.size === 0)) {
        setFlow("idle");
        setPhase("warning");
        const msg =
          "Không xác thực được: không thu được dữ liệu video từ camera.";
        setStatus(msg);
        setErrorBanner(msg);
        return;
      }

      setFlow("analyzing");
      setPhase("scanning");
      setProgress(1);
      setStatus("Đang phân tích rPPG (POS/CHROM), khẩu hình & giọng đọc...");

      try {
        const formData = new FormData();
        formData.append("challenge_code", options.challengeOverride ?? challenge);
        if (challengeIdRef.current) {
          formData.append("challenge_id", challengeIdRef.current);
        }
        formData.append("consent_given", String(consentGiven));
        formData.append("save_video_consent", String(saveVideoConsent));
        if (devLogEnabled && devLabel) {
          formData.append("dev_label", devLabel);
        }
        formData.append("duration_sec", String(durationSec));
        formData.append(
          "device_info",
          typeof navigator !== "undefined"
            ? navigator.userAgent.slice(0, 180)
            : "Web"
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
          const ext = recordedBlob.type.includes("mp4") ? "mp4" : "webm";
          formData.append(
            "video",
            new File([recordedBlob], `ekyc_${Date.now()}.${ext}`, {
              type: recordedBlob.type || "video/webm",
            })
          );
        }

        const usedCode = options.challengeOverride ?? challenge;
        // Clear one-time challengeId immediately so a repeat recording can never reuse it
        challengeIdRef.current = null;

        const res = await fetch("/api/defend/verify", {
          method: "POST",
          body: formData,
        });

        let data: (VerificationResult & { error?: string }) | null = null;
        try {
          data = (await res.json()) as VerificationResult & { error?: string };
        } catch {
          data = null;
        }

        await refreshAudit();

        if (!res.ok) {
          setFlow("idle");
          setPhase("warning");
          const fallbackMsg =
            res.status === 429
              ? "Tạm thời bị giới hạn yêu cầu hoặc xác thực. Vui lòng chờ ít phút rồi thử lại."
              : res.status === 400
              ? "Mã thử thách đã hết hạn hoặc yêu cầu không hợp lệ (lỗi kỹ thuật). Vui lòng thử lại."
              : `Không xác thực được vì lý do kỹ thuật (HTTP ${res.status}).`;
          const msg = data?.reason || data?.error || fallbackMsg;
          setStatus(msg);
          setErrorBanner(msg);
          showToast(msg, "danger");
          onResult({
            verdict: "UNVERIFIED",
            rppgScore: null,
            measuredBpm: null,
            avSyncScore: null,
            isVirtualCam: Boolean(options.virtualCamDetected),
            hashId: data?.hashId ?? "",
            reason: msg,
            challengeCode: usedCode,
            createdAt: data?.createdAt ?? new Date().toISOString(),
            isSimulated: false,
          });
          return;
        }

        if (!data || !data.verdict) {
          const msg =
            "Không xác thực được: phản hồi từ máy chủ không đầy đủ (lỗi kỹ thuật).";
          setFlow("idle");
          setPhase("warning");
          setStatus(msg);
          setErrorBanner(msg);
          showToast(msg, "danger");
          onResult({
            verdict: "UNVERIFIED",
            rppgScore: null,
            measuredBpm: null,
            avSyncScore: null,
            isVirtualCam: Boolean(options.virtualCamDetected),
            hashId: "",
            reason: msg,
            challengeCode: usedCode,
            createdAt: new Date().toISOString(),
            isSimulated: false,
          });
          return;
        }

        if (sessionTokenRef.current !== token) return;

        setFlow("idle");
        setPhase(data.verdict === "PASS" ? "ready" : "warning");
        setProgress(1);
        setStatus(data.reason || "Phân tích hoàn tất.");
        onResult(data);
      } catch {
        if (sessionTokenRef.current !== token) return;
        const msg =
          "Không xác thực được vì lý do kỹ thuật: không thể kết nối tới máy chủ phân tích.";
        setFlow("idle");
        setPhase("warning");
        setStatus(msg);
        setErrorBanner(msg);
        showToast(msg, "danger");
        onResult({
          verdict: "UNVERIFIED",
          rppgScore: null,
          measuredBpm: null,
          avSyncScore: null,
          isVirtualCam: Boolean(options.virtualCamDetected),
          hashId: "",
          reason: msg,
          challengeCode: options.challengeOverride ?? challenge,
          createdAt: new Date().toISOString(),
          isSimulated: false,
        });
      }
    },
    [
      challenge,
      config.baseUrl,
      config.mockMode,
      consentGiven,
      saveVideoConsent,
      devLogEnabled,
      devLabel,
      durationSec,
      onResult,
      refreshAudit,
      showToast,
    ]
  );

  const fetchFreshChallenge = useCallback(async (): Promise<string> => {
    let issuedCode = challenge;
    try {
      const chRes = await fetch(
        `/api/defend/challenge?backendUrl=${encodeURIComponent(config.baseUrl)}`,
        { cache: "no-store" }
      );
      if (chRes.ok) {
        const chData = (await chRes.json()) as {
          challenge_id?: string;
          challenge_code?: string;
          actions?: Array<{ id: string; label: string }>;
        };
        if (chData.challenge_id && chData.challenge_code) {
          challengeIdRef.current = chData.challenge_id;
          issuedCode = chData.challenge_code;
          setChallenge(issuedCode);
          if (Array.isArray(chData.actions) && chData.actions.length > 0) {
            setChallengeActions(chData.actions);
          }
        }
      }
    } catch {
      // If challenge endpoint is unreachable, verify call will fail honestly with 503
    }
    return issuedCode;
  }, [challenge, config.baseUrl]);

  const prepareAndStart = async () => {
    if (!consentGiven) {
      setErrorBanner(
        "Vui lòng đánh dấu đồng ý thu khuôn mặt và giọng nói trước khi bắt đầu."
      );
      return;
    }

    setErrorBanner(null);
    setFlow("initializing");
    setPhase("scanning");
    setStatus("Đang khởi động camera, micro và kiểm tra quyền...");
    setProgress(0);

    if (config.mockMode) {
      await runRecordingAndVerify({
        virtualCamDetected: false,
        simOnly: true,
      });
      return;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setFlow("idle");
      setPhase("warning");
      const msg =
        "Không xác thực được: trình duyệt không hỗ trợ truy cập camera/micro (cần HTTPS hoặc localhost).";
      setStatus(msg);
      setErrorBanner(msg);
      return;
    }

    try {
      const issuedCode = await fetchFreshChallenge();

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30 },
        },
        audio: true,
      });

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
      setPhase("ready");
      setFlow("idle");

      await runRecordingAndVerify({
        virtualCamDetected: virtualDetected,
        simOnly: false,
        challengeOverride: issuedCode,
      });
    } catch (err) {
      setFlow("idle");
      setPhase("warning");
      const errName = err instanceof DOMException ? err.name : "";
      const msg =
        errName === "NotAllowedError" || errName === "PermissionDeniedError"
          ? "Không xác thực được: bạn chưa cấp quyền Camera và Microphone."
          : "Không xác thực được: không tìm thấy camera hoặc microphone khả dụng.";
      setStatus(msg);
      setErrorBanner(msg);
    }
  };

  const handlePrimaryAction = () => {
    if (busy) return;
    if (!consentGiven) {
      setErrorBanner(
        "Vui lòng đánh dấu đồng ý thu khuôn mặt và giọng nói trước khi bắt đầu."
      );
      return;
    }
    if (!config.mockMode && cameraReady && streamRef.current) {
      void (async () => {
        const issuedCode = await fetchFreshChallenge();
        await runRecordingAndVerify({
          virtualCamDetected: isVirtualCam,
          simOnly: false,
          challengeOverride: issuedCode,
        });
      })();
      return;
    }
    void prepareAndStart();
  };

  let buttonLabel = "Bắt đầu xác thực";
  if (flow === "initializing") buttonLabel = "Đang khởi động camera...";
  else if (flow === "recording") buttonLabel = `Đang ghi · còn ${secondsLeft}s`;
  else if (flow === "analyzing") buttonLabel = "Đang phân tích AI...";
  else if (cameraReady) buttonLabel = `Ghi phiên eKYC mới (${durationSec}s)`;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] border border-[#9A5B3F]/30 bg-[#9A5B3F]/12 text-[#9A5B3F]">
            <ScanFace className="h-[22px] w-[22px]" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-[19px] font-bold text-[var(--text-primary)]">
              Xác thực danh tính
            </h1>
            <p className="text-[12.5px] text-[var(--text-secondary)]">
              eKYC · rPPG (POS/CHROM) + Đồng bộ khẩu hình &amp; đọc số
            </p>
          </div>
        </div>
        <StatusBadge
          label={config.mockMode ? "Chế độ mô phỏng" : "Trực tiếp"}
          tone={config.mockMode ? "warning" : "danger"}
          icon={
            config.mockMode ? (
              <FlaskConical className="h-3.5 w-3.5" />
            ) : (
              <span className="h-2 w-2 rounded-full bg-[#A8261C]" />
            )
          }
        />
      </div>

      {errorBanner && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-[#A8261C]/40 bg-[#A8261C]/10 p-3.5 text-[13px] text-[#A8261C]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">{errorBanner}</span>
        </div>
      )}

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
                <p className="text-[13.5px] text-[var(--text-secondary)]">
                  Thực hiện lần lượt các yêu cầu ngẫu nhiên sau:
                </p>
                <ol className="mt-1.5 space-y-1.5 text-[12.5px] font-semibold text-[var(--text-primary)]">
                  {challengeActions.map((act, idx) => {
                    const isClientTrackable =
                      act.id === "turn_left" ||
                      act.id === "turn_right" ||
                      act.id === "blink";
                    const done =
                      isClientTrackable &&
                      telemetry.actionsDone[
                        act.id as "turn_left" | "turn_right" | "blink"
                      ];
                    return (
                      <li
                        key={act.id}
                        className="flex items-center justify-between gap-2 border border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-2.5 py-1.5"
                      >
                        <span className="flex items-center gap-2">
                          {isClientTrackable ? (
                            done ? (
                              <CheckSquare
                                className="h-4 w-4 shrink-0 text-[#2C7A52]"
                                aria-hidden="true"
                              />
                            ) : (
                              <Square
                                className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
                                aria-hidden="true"
                              />
                            )
                          ) : (
                            <Mic
                              className="h-4 w-4 shrink-0 text-[#175A6B]"
                              aria-hidden="true"
                            />
                          )}
                          <span>
                            {idx + 1}. {act.label}
                          </span>
                        </span>
                        <span
                          className={`text-[11px] font-medium ${
                            done
                              ? "text-[#2C7A52]"
                              : "text-[var(--text-secondary)]"
                          }`}
                        >
                          {isClientTrackable
                            ? done
                              ? "Đã ghi nhận"
                              : "Chưa thực hiện"
                            : "Kiểm tra ở máy chủ"}
                        </span>
                      </li>
                    );
                  })}
                </ol>
                <div
                  className="font-mono-code mt-2 text-[28px] font-bold tracking-[0.2em] text-[var(--text-primary)] sm:text-[30px]"
                  aria-live="polite"
                >
                  {formatSpacedCode(challenge)}
                </div>
                <p className="mt-1 text-[11.5px] leading-snug text-[var(--text-muted)]">
                  Phiên dùng một lần ({durationSec} giây quay). Tiến trình bước ở
                  đây chỉ hướng dẫn; máy chủ tự kiểm tra lại độc lập trên video
                  gốc (không có lưới vẽ đè).
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setChallenge(generateChallengeCode())}
                title="Tạo mã mới"
                aria-label="Tạo mã thử thách mới"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#9A5B3F] transition-colors hover:bg-[#9A5B3F]/12 disabled:text-[var(--text-muted)]"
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
              <FaceMeshOverlay
                videoRef={videoRef}
                active={cameraReady}
                visible={showFaceMesh}
                resetKey={meshResetKey}
                onFaceCountChange={handleMeshFaceCount}
                onTelemetryChange={handleMeshTelemetry}
                onMeshStatusChange={handleMeshStatus}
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
                    {config.mockMode ? (
                      <FlaskConical className="h-9 w-9" aria-hidden="true" />
                    ) : (
                      <ScanFace className="h-9 w-9" aria-hidden="true" />
                    )}
                  </div>
                  <p className="mt-3.5 text-[13.5px] font-semibold text-[#A9B4B8]">
                    {config.mockMode
                      ? "Đang bật chế độ mô phỏng"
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

              {/* Face placement & live environment warning */}
              {cameraReady && (
                <div className="pointer-events-none absolute inset-x-4 bottom-4 flex flex-col items-center gap-1.5">
                  {meshStatus === "error" && (
                    <span className="border border-[#A8261C] bg-[#A8261C] px-2.5 py-1 text-center text-[11px] font-semibold text-white">
                      Lỗi tải mô hình lưới khuôn mặt — không thể hướng dẫn trực tiếp
                    </span>
                  )}
                  {liveWarnings.brightness === "low" && (
                    <span className="border border-[#8A5A12] bg-[#8A5A12] px-2.5 py-1 text-[11px] font-semibold text-white">
                      Thiếu sáng — hãy bật thêm đèn
                    </span>
                  )}
                  {liveWarnings.brightness === "high" && (
                    <span className="border border-[#8A5A12] bg-[#8A5A12] px-2.5 py-1 text-[11px] font-semibold text-white">
                      Quá sáng / ngược sáng
                    </span>
                  )}
                  {liveWarnings.faceCount !== null && liveWarnings.faceCount > 1 && (
                    <span className="border border-[#A8261C] bg-[#A8261C] px-2.5 py-1 text-[11px] font-semibold text-white">
                      Cảnh báo: Phát hiện {liveWarnings.faceCount} khuôn mặt!
                    </span>
                  )}
                  {meshStatus === "ready" && telemetry.faceCount === 0 && (
                    <span className="border border-[#8A5A12] bg-[#8A5A12] px-2.5 py-1 text-[11px] font-semibold text-white">
                      Đưa khuôn mặt vào khung
                    </span>
                  )}
                  {meshStatus === "ready" &&
                    telemetry.faceCount === 1 &&
                    telemetry.position === "center" && (
                      <span className="border border-[#8A5A12] bg-[#8A5A12] px-2.5 py-1 text-[11px] font-semibold text-white">
                        Căn chỉnh khuôn mặt vào giữa khung
                      </span>
                    )}
                  {meshStatus === "ready" &&
                    telemetry.faceCount === 1 &&
                    telemetry.distance === "closer" && (
                      <span className="border border-[#8A5A12] bg-[#8A5A12] px-2.5 py-1 text-[11px] font-semibold text-white">
                        Đưa khuôn mặt lại gần hơn
                      </span>
                    )}
                  {meshStatus === "ready" &&
                    telemetry.faceCount === 1 &&
                    telemetry.distance === "farther" && (
                      <span className="border border-[#8A5A12] bg-[#8A5A12] px-2.5 py-1 text-[11px] font-semibold text-white">
                        Đưa khuôn mặt ra xa hơn
                      </span>
                    )}
                  {meshStatus === "ready" &&
                    telemetry.faceCount === 1 &&
                    telemetry.stability === "hold_still" && (
                      <span className="border border-[#8A5A12] bg-[#8A5A12] px-2.5 py-1 text-[11px] font-semibold text-white">
                        Giữ yên khuôn mặt
                      </span>
                    )}
                </div>
              )}
            </ScannerOverlay>
            {meshStatus === "error" && meshError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 border border-[#A8261C] bg-[#A8261C]/10 p-2.5 text-[12px] text-[#A8261C]"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{meshError}</span>
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
              <span className="text-[12px] text-[var(--text-secondary)]">
                Lưới điểm mốc khuôn mặt:{" "}
                <strong
                  className={
                    meshStatus === "error"
                      ? "text-[#A8261C]"
                      : "text-[var(--text-primary)]"
                  }
                >
                  {!cameraReady
                    ? "Chờ camera"
                    : meshStatus === "ready"
                    ? "Đang bám mặt (trình duyệt)"
                    : meshStatus === "loading"
                    ? "Đang tải mô hình..."
                    : "Lỗi tải mô hình"}
                </strong>
              </span>
              <button
                type="button"
                disabled={meshStatus === "error"}
                onClick={() => setShowFaceMesh((v) => !v)}
                aria-pressed={showFaceMesh}
                className="border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1 text-[12px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-sunken)] disabled:opacity-50"
              >
                {showFaceMesh ? "Ẩn lưới khuôn mặt" : "Hiện lưới khuôn mặt"}
              </button>
            </div>
          </div>
        </div>

        {/* Right: Duration, Consent, Telemetry, Controls */}
        <div className="space-y-4 lg:col-span-6">
          {/* Telemetry Pills */}
          <div className="flex flex-wrap gap-2">
            <TelemetryPill
              icon={<Activity className="h-3.5 w-3.5" />}
              label={
                flow === "recording" ? "rPPG: Đang thu..." : "rPPG: POS / CHROM"
              }
              color={flow === "recording" ? "#175A6B" : "#4A5860"}
            />
            <TelemetryPill
              icon={<Mic className="h-3.5 w-3.5" />}
              label={
                flow === "recording" ? "A/V & Giọng đọc: Đang ghi" : "A/V: Chờ"
              }
              color={flow === "recording" ? "#175A6B" : "#4A5860"}
            />
            <TelemetryPill
              icon={
                cameraReady ? (
                  <Video className="h-3.5 w-3.5" />
                ) : (
                  <VideoOff className="h-3.5 w-3.5" />
                )
              }
              label={
                cameraReady
                  ? isVirtualCam
                    ? "Camera: Nghi camera ảo"
                    : "Camera ảo: Chưa hỗ trợ"
                  : "Camera: Chưa kết nối"
              }
              color={
                cameraReady
                  ? isVirtualCam
                    ? "#A8261C"
                    : "#2C7A52"
                  : "#4A5860"
              }
            />
          </div>

          {/* Duration selector (10-30s) */}
          <div className="paper-card p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                Thời lượng ghi rPPG (10–30 giây)
              </span>
              <span className="font-mono-code text-[12px] font-bold text-[#175A6B]">
                {durationSec}s
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {DURATION_OPTIONS.map((sec) => {
                const selected = durationSec === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setDurationSec(sec);
                      setSecondsLeft(sec);
                    }}
                    className={`rounded-xl border py-2 font-mono-code text-[13px] font-semibold transition-colors ${
                      selected
                        ? "border-[#175A6B] bg-[#175A6B]/14 text-[#175A6B]"
                        : "border-[var(--border-subtle)] bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    {sec}s
                  </button>
                );
              })}
            </div>
          </div>

          {/* Privacy Consent & Controls */}
          <div className="paper-card space-y-3.5 p-4">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-sunken)]/70 p-3.5 space-y-2.5">
              <div className="flex items-start gap-2 text-[12px] leading-relaxed text-[var(--text-secondary)]">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#175A6B]" aria-hidden="true" />
                <div>
                  <strong className="text-[var(--text-primary)]">Lưu trữ &amp; Quyền riêng tư:</strong>{" "}
                  Video khuôn mặt và âm thanh chỉ được xử lý tạm thời trong bộ
                  nhớ/phiên trên máy chủ AI và <strong>xoá ngay sau khi có kết quả</strong>{" "}
                  (0 giây lưu trữ dài hạn). Chỉ mã băm kiểm toán (hash-chain) và
                  điểm số ẩn danh được lưu.
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 pt-1">
                <input
                  type="checkbox"
                  checked={consentGiven}
                  disabled={busy}
                  onChange={(e) => {
                    setConsentGiven(e.target.checked);
                    if (e.target.checked) setErrorBanner(null);
                  }}
                  className="mt-0.5 h-4 w-4 rounded border-[var(--border-strong)] text-[#175A6B] focus:ring-[#175A6B]"
                />
                <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                  Tôi đồng ý cho hệ thống thu hình ảnh khuôn mặt và giọng nói để
                  xác thực thực thể sống.
                </span>
              </label>

              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={saveVideoConsent}
                  disabled={busy}
                  onChange={(e) => setSaveVideoConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[var(--border-strong)] text-[#175A6B] focus:ring-[#175A6B]"
                />
                <span className="text-[12px] text-[var(--text-secondary)]">
                  (Tuỳ chọn) Tôi đồng ý lưu tạm video để kiểm định; nếu không chọn,
                  máy chủ tự động xoá video ngay sau khi phân tích.
                </span>
              </label>

              {devLogEnabled && devLabelOptions.length > 0 && (
                <div className="border-t border-[var(--border-subtle)] pt-2.5">
                  <label
                    htmlFor="ekyc-dev-label"
                    className="block text-[11.5px] font-semibold text-[#8A5A12]"
                  >
                    [Chế độ phát triển] Nhãn mẫu ghi log (`dev_label`)
                  </label>
                  <select
                    id="ekyc-dev-label"
                    value={devLabel}
                    disabled={busy}
                    onChange={(e) => setDevLabel(e.target.value)}
                    className="mt-1.5 w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-2 text-[12.5px] font-medium text-[var(--text-primary)]"
                  >
                    {devLabelOptions.map((opt) => (
                      <option key={opt.value || "none"} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                    Điểm từng lớp sẽ ghi vào `backend/.dev_logs/ekyc_scores.jsonl`.
                    Ô chọn này tự ẩn khi tắt chế độ phát triển.
                  </p>
                </div>
              )}
            </div>

            <div
              className="flex items-center gap-2.5 rounded-xl border px-3.5 py-3"
              style={{ borderColor: `${phaseMeta.lightColor}4D` }}
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: phaseMeta.lightColor }}
                aria-hidden="true"
              />
              <span className="flex-1 text-[13px] leading-snug text-[var(--text-primary)]">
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

            {errorBanner && (
              <div
                role="alert"
                className="flex items-start gap-2 border border-[#A8261C] bg-[#A8261C]/10 p-3 text-[12.5px] text-[#A8261C]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{errorBanner}</span>
              </div>
            )}

            <button
              type="button"
              disabled={busy || !consentGiven}
              onClick={handlePrimaryAction}
              className="flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#175A6B] px-5 text-[15px] font-semibold text-white transition-colors hover:bg-[#104652] disabled:cursor-not-allowed disabled:bg-[#E6DDCD] disabled:text-[var(--text-muted)]"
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
            <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--text-primary)]">
              <Lightbulb className="h-4 w-4 text-[#8A5A12]" aria-hidden="true" />
              <span>Điều kiện xác thực tốt nhất</span>
            </div>
            <ul className="mt-2.5 space-y-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
              <li>• Giữ khuôn mặt ổn định trong khung oval, nhìn thẳng camera.</li>
              <li>• Ánh sáng đều, tránh ngược sáng để tín hiệu rPPG rõ nét.</li>
              <li>• Đọc rõ ràng từng chữ số của mã thử thách.</li>
            </ul>
          </div>
        </div>
      </div>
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
      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-1.5 text-[12px] font-semibold"
      style={{ color }}
    >
      {icon}
      <span>{label}</span>
    </span>
  );
}
