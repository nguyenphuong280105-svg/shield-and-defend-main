"use client";

import React, { useEffect, useRef, useState } from "react";

export type NormalizedLandmark = { x: number; y: number; z: number };

export interface FaceActionsDone {
  turn_left: boolean;
  turn_right: boolean;
  blink: boolean;
}

export interface FaceTelemetry {
  faceCount: number;
  position: "ok" | "center";
  distance: "ok" | "closer" | "farther";
  stability: "ok" | "hold_still";
  yaw: number;
  ear: number;
  actionsDone: FaceActionsDone;
}

interface FaceMeshOverlayProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  active: boolean;
  visible: boolean;
  resetKey?: number;
  onFaceCountChange?: (count: number) => void;
  onTelemetryChange?: (telemetry: FaceTelemetry) => void;
  onMeshStatusChange?: (
    status: "loading" | "ready" | "error",
    errorMessage?: string
  ) => void;
}

type Connection = { start: number; end: number };

const MESH_STROKE_COLOR = "#5FBFA8";

// Standard MediaPipe FaceMesh eye landmark indices for EAR calculation
const LEFT_EYE_EAR_IDX = [33, 160, 158, 133, 153, 144] as const;
const RIGHT_EYE_EAR_IDX = [362, 385, 387, 263, 373, 380] as const;

function dist2d(a: NormalizedLandmark, b: NormalizedLandmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function eyeAspectRatio(
  lm: NormalizedLandmark[],
  idx: readonly [number, number, number, number, number, number]
): number | null {
  const p1 = lm[idx[0]];
  const p2 = lm[idx[1]];
  const p3 = lm[idx[2]];
  const p4 = lm[idx[3]];
  const p5 = lm[idx[4]];
  const p6 = lm[idx[5]];
  if (!p1 || !p2 || !p3 || !p4 || !p5 || !p6) return null;
  const horiz = dist2d(p1, p4);
  if (horiz < 1e-6) return null;
  return (dist2d(p2, p6) + dist2d(p3, p5)) / (2 * horiz);
}

export function computeFaceMetrics(
  lm: NormalizedLandmark[],
  prevNose: { x: number; y: number } | null
): {
  position: "ok" | "center";
  distance: "ok" | "closer" | "farther";
  stability: "ok" | "hold_still";
  yaw: number;
  ear: number;
  nose: { x: number; y: number };
} {
  const nosePt = lm[1] ?? { x: 0.5, y: 0.5, z: 0 };
  const leftCheek = lm[234];
  const rightCheek = lm[454];

  const faceW =
    leftCheek && rightCheek
      ? Math.abs(rightCheek.x - leftCheek.x)
      : 0.35;
  const cheekMidX =
    leftCheek && rightCheek ? (leftCheek.x + rightCheek.x) / 2 : 0.5;

  // Mirrored preview: rendered x = 1 - raw x.
  // When user turns to their left, raw nose.x increases > cheekMidX,
  // so yaw = (cheekMidX - nose.x) / faceW is NEGATIVE.
  // When user turns to their right, yaw is POSITIVE.
  const yaw = faceW > 1e-4 ? (cheekMidX - nosePt.x) / faceW : 0;

  // Position relative to frame center
  const offsetX = Math.abs(nosePt.x - 0.5);
  const offsetY = Math.abs(nosePt.y - 0.5);
  const position: "ok" | "center" =
    offsetX > 0.16 || offsetY > 0.18 ? "center" : "ok";

  // Distance estimated from face width ratio
  let distance: "ok" | "closer" | "farther" = "ok";
  if (faceW < 0.24) distance = "closer";
  else if (faceW > 0.68) distance = "farther";

  // Stability from frame-to-frame nose tip displacement
  const movement = prevNose
    ? Math.hypot(nosePt.x - prevNose.x, nosePt.y - prevNose.y)
    : 0;
  const stability: "ok" | "hold_still" =
    movement > 0.025 ? "hold_still" : "ok";

  const earL = eyeAspectRatio(lm, LEFT_EYE_EAR_IDX);
  const earR = eyeAspectRatio(lm, RIGHT_EYE_EAR_IDX);
  const ear =
    earL !== null && earR !== null
      ? (earL + earR) / 2
      : earL ?? earR ?? 0.3;

  return {
    position,
    distance,
    stability,
    yaw,
    ear,
    nose: { x: nosePt.x, y: nosePt.y },
  };
}

export function FaceMeshOverlay({
  videoRef,
  active,
  visible,
  resetKey = 0,
  onFaceCountChange,
  onTelemetryChange,
  onMeshStatusChange,
}: FaceMeshOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [ready, setReady] = useState(false);

  const visibleRef = useRef(visible);
  visibleRef.current = visible;

  const onFaceCountRef = useRef(onFaceCountChange);
  onFaceCountRef.current = onFaceCountChange;

  const onTelemetryRef = useRef(onTelemetryChange);
  onTelemetryRef.current = onTelemetryChange;

  const onMeshStatusRef = useRef(onMeshStatusChange);
  onMeshStatusRef.current = onMeshStatusChange;

  // Per-session tracking state (reset when resetKey changes)
  const actionsDoneRef = useRef<FaceActionsDone>({
    turn_left: false,
    turn_right: false,
    blink: false,
  });
  const earBaselineRef = useRef<number | null>(null);
  const blinkDipRef = useRef(false);
  const prevNoseRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    actionsDoneRef.current = {
      turn_left: false,
      turn_right: false,
      blink: false,
    };
    earBaselineRef.current = null;
    blinkDipRef.current = false;
    prevNoseRef.current = null;
  }, [resetKey]);

  useEffect(() => {
    if (!active) {
      setReady(false);
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let resizeObserver: ResizeObserver | null = null;
    let landmarker: {
      detectForVideo: (
        video: HTMLVideoElement,
        timestampMs: number
      ) => { faceLandmarks?: Array<Array<NormalizedLandmark>> };
      close: () => void;
    } | null = null;
    let allConnections: Connection[] = [];
    let tesselationCount = 0;
    let lastVideoTime = -1;
    let lastFaces: Array<Array<NormalizedLandmark>> = [];
    let lastEmitMs = 0;

    const drawFaces = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!canvas) return;

      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      if (cw <= 0 || ch <= 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(cw * dpr);
      const targetH = Math.round(ch * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      if (
        !visibleRef.current ||
        lastFaces.length === 0 ||
        !video ||
        video.videoWidth <= 0 ||
        video.videoHeight <= 0
      ) {
        return;
      }

      // Match <video className="-scale-x-100 object-cover"> projection
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const scale = Math.max(cw / vw, ch / vh);
      const drawW = vw * scale;
      const drawH = vh * scale;
      const offsetX = (cw - drawW) / 2;
      const offsetY = (ch - drawH) / 2;

      const mapPoint = (pt: NormalizedLandmark) => ({
        x: offsetX + (1 - pt.x) * drawW,
        y: offsetY + pt.y * drawH,
      });

      // Single-color thin wireframe, no glow, no shadowBlur
      ctx.shadowBlur = 0;
      ctx.strokeStyle = MESH_STROKE_COLOR;

      for (const lm of lastFaces) {
        // Tessellation (ultra-thin)
        ctx.beginPath();
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 0.65;
        for (let i = 0; i < tesselationCount; i++) {
          const c = allConnections[i];
          const a = lm[c.start];
          const b = lm[c.end];
          if (!a || !b) continue;
          const pa = mapPoint(a);
          const pb = mapPoint(b);
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
        }
        ctx.stroke();

        // Contours: face oval, eyes, eyebrows, lips (same single color)
        ctx.beginPath();
        ctx.globalAlpha = 0.92;
        ctx.lineWidth = 1.0;
        for (let i = tesselationCount; i < allConnections.length; i++) {
          const c = allConnections[i];
          const a = lm[c.start];
          const b = lm[c.end];
          if (!a || !b) continue;
          const pa = mapPoint(a);
          const pb = mapPoint(b);
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    };

    const canvasEl = canvasRef.current;
    if (canvasEl && typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        drawFaces();
      });
      resizeObserver.observe(canvasEl);
    }

    async function init() {
      onMeshStatusRef.current?.("loading");
      try {
        const vision = await import("@mediapipe/tasks-vision");
        if (cancelled) return;

        const filesetResolver = await vision.FilesetResolver.forVisionTasks(
          "/mediapipe/wasm"
        );
        if (cancelled) return;

        const instance = await vision.FaceLandmarker.createFromOptions(
          filesetResolver,
          {
            baseOptions: {
              modelAssetPath: "/mediapipe/face_landmarker.task",
              delegate: "CPU",
            },
            runningMode: "VIDEO",
            numFaces: 3,
            outputFaceBlendshapes: false,
            outputFacialTransformationMatrixes: false,
          }
        );

        if (cancelled) {
          instance.close();
          return;
        }

        landmarker = instance;
        const tess = vision.FaceLandmarker.FACE_LANDMARKS_TESSELATION;
        const contours = [
          ...vision.FaceLandmarker.FACE_LANDMARKS_FACE_OVAL,
          ...vision.FaceLandmarker.FACE_LANDMARKS_LEFT_EYE,
          ...vision.FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE,
          ...vision.FaceLandmarker.FACE_LANDMARKS_LEFT_EYEBROW,
          ...vision.FaceLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW,
          ...vision.FaceLandmarker.FACE_LANDMARKS_LIPS,
        ];
        tesselationCount = tess.length;
        allConnections = [...tess, ...contours];

        setReady(true);
        onMeshStatusRef.current?.("ready");

        const renderLoop = () => {
          if (cancelled) return;
          const video = videoRef.current;

          if (
            video &&
            landmarker &&
            video.readyState >= 2 &&
            video.videoWidth > 0 &&
            video.videoHeight > 0
          ) {
            if (video.currentTime !== lastVideoTime) {
              lastVideoTime = video.currentTime;
              const nowMs = performance.now();
              const res = landmarker.detectForVideo(video, nowMs);
              const faces = res.faceLandmarks ?? [];
              lastFaces = faces;
              onFaceCountRef.current?.(faces.length);

              if (faces.length === 1) {
                const metrics = computeFaceMetrics(
                  faces[0],
                  prevNoseRef.current
                );
                prevNoseRef.current = metrics.nose;

                // Track EAR baseline (open eyes) and blink transition
                if (earBaselineRef.current === null) {
                  earBaselineRef.current = metrics.ear;
                } else if (metrics.ear > earBaselineRef.current * 0.88) {
                  earBaselineRef.current =
                    earBaselineRef.current * 0.92 + metrics.ear * 0.08;
                }

                const blinkThresh = (earBaselineRef.current ?? 0.3) * 0.78;
                if (metrics.ear < blinkThresh) {
                  blinkDipRef.current = true;
                } else if (blinkDipRef.current && metrics.ear >= blinkThresh) {
                  actionsDoneRef.current.blink = true;
                  blinkDipRef.current = false;
                }

                // Track head turns (mirrored natural direction)
                if (metrics.yaw < -0.14) {
                  actionsDoneRef.current.turn_left = true;
                } else if (metrics.yaw > 0.14) {
                  actionsDoneRef.current.turn_right = true;
                }

                if (nowMs - lastEmitMs > 120) {
                  lastEmitMs = nowMs;
                  onTelemetryRef.current?.({
                    faceCount: 1,
                    position: metrics.position,
                    distance: metrics.distance,
                    stability: metrics.stability,
                    yaw: metrics.yaw,
                    ear: metrics.ear,
                    actionsDone: { ...actionsDoneRef.current },
                  });
                }
              } else {
                prevNoseRef.current = null;
                if (nowMs - lastEmitMs > 120) {
                  lastEmitMs = nowMs;
                  onTelemetryRef.current?.({
                    faceCount: faces.length,
                    position: "center",
                    distance: "ok",
                    stability: "ok",
                    yaw: 0,
                    ear: 0,
                    actionsDone: { ...actionsDoneRef.current },
                  });
                }
              }

              drawFaces();
            }
          }
          rafId = requestAnimationFrame(renderLoop);
        };

        rafId = requestAnimationFrame(renderLoop);
      } catch (err) {
        if (!cancelled) {
          const detail =
            err instanceof Error && err.message
              ? err.message
              : "Không thể nạp tệp mô hình hoặc WASM.";
          onMeshStatusRef.current?.(
            "error",
            `Không tải được mô hình MediaPipe Face Landmarker (${detail}). Hệ thống không giả vờ quét lưới.`
          );
        }
      }
    }

    void init();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (resizeObserver) resizeObserver.disconnect();
      if (landmarker) {
        try {
          landmarker.close();
        } catch {
          // ignore
        }
      }
    };
  }, [active, videoRef]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-label="Lưới điểm mốc khuôn mặt"
      data-mesh-ready={ready ? "true" : "false"}
      className={`pointer-events-none absolute inset-0 h-full w-full ${
        visible ? "opacity-100" : "opacity-0"
      }`}
    />
  );
}
