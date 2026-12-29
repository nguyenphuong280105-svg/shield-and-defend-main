"use client";

import React, { useEffect, useRef, useState } from "react";

interface FaceMeshOverlayProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  active: boolean;
  visible: boolean;
  onFaceCountChange?: (count: number) => void;
  onMeshStatusChange?: (status: "loading" | "ready" | "error") => void;
}

type Connection = { start: number; end: number };

export function FaceMeshOverlay({
  videoRef,
  active,
  visible,
  onFaceCountChange,
  onMeshStatusChange,
}: FaceMeshOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!active) {
      setReady(false);
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let landmarker: {
      detectForVideo: (
        video: HTMLVideoElement,
        timestampMs: number
      ) => { faceLandmarks?: Array<Array<{ x: number; y: number; z: number }>> };
      close: () => void;
    } | null = null;
    let tesselation: Connection[] = [];
    let contours: Connection[] = [];
    let lips: Connection[] = [];
    let lastVideoTime = -1;

    async function init() {
      onMeshStatusChange?.("loading");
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
        tesselation = vision.FaceLandmarker.FACE_LANDMARKS_TESSELATION;
        contours = [
          ...vision.FaceLandmarker.FACE_LANDMARKS_FACE_OVAL,
          ...vision.FaceLandmarker.FACE_LANDMARKS_LEFT_EYE,
          ...vision.FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE,
          ...vision.FaceLandmarker.FACE_LANDMARKS_LEFT_EYEBROW,
          ...vision.FaceLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW,
        ];
        lips = vision.FaceLandmarker.FACE_LANDMARKS_LIPS;
        setReady(true);
        onMeshStatusChange?.("ready");

        const renderLoop = () => {
          if (cancelled) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;

          if (
            video &&
            canvas &&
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
              onFaceCountChange?.(faces.length);

              const cw = canvas.clientWidth;
              const ch = canvas.clientHeight;
              const dpr = Math.min(window.devicePixelRatio || 1, 2);
              if (
                canvas.width !== Math.round(cw * dpr) ||
                canvas.height !== Math.round(ch * dpr)
              ) {
                canvas.width = Math.round(cw * dpr);
                canvas.height = Math.round(ch * dpr);
              }

              const ctx = canvas.getContext("2d");
              if (ctx) {
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                ctx.clearRect(0, 0, cw, ch);

                if (visible && faces.length > 0 && cw > 0 && ch > 0) {
                  // Match <video className="-scale-x-100 object-cover"> projection
                  const vw = video.videoWidth;
                  const vh = video.videoHeight;
                  const scale = Math.max(cw / vw, ch / vh);
                  const drawW = vw * scale;
                  const drawH = vh * scale;
                  const offsetX = (cw - drawW) / 2;
                  const offsetY = (ch - drawH) / 2;

                  const mapPoint = (pt: { x: number; y: number }) => ({
                    x: offsetX + (1 - pt.x) * drawW,
                    y: offsetY + pt.y * drawH,
                  });

                  for (const lm of faces) {
                    // 1. Dense face-hugging wireframe tessellation
                    ctx.beginPath();
                    ctx.strokeStyle = "rgba(95, 191, 168, 0.34)";
                    ctx.lineWidth = 0.7;
                    for (const c of tesselation) {
                      const a = lm[c.start];
                      const b = lm[c.end];
                      if (!a || !b) continue;
                      const pa = mapPoint(a);
                      const pb = mapPoint(b);
                      ctx.moveTo(pa.x, pa.y);
                      ctx.lineTo(pb.x, pb.y);
                    }
                    ctx.stroke();

                    // 2. Face oval, eyes & eyebrows contours
                    ctx.beginPath();
                    ctx.strokeStyle = "rgba(95, 191, 168, 0.85)";
                    ctx.lineWidth = 1.3;
                    for (const c of contours) {
                      const a = lm[c.start];
                      const b = lm[c.end];
                      if (!a || !b) continue;
                      const pa = mapPoint(a);
                      const pb = mapPoint(b);
                      ctx.moveTo(pa.x, pa.y);
                      ctx.lineTo(pb.x, pb.y);
                    }
                    ctx.stroke();

                    // 3. Lips contour highlighted for A/V sync feedback
                    ctx.beginPath();
                    ctx.strokeStyle = "rgba(224, 176, 92, 0.92)";
                    ctx.lineWidth = 1.5;
                    for (const c of lips) {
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
                }
              }
            }
          }
          rafId = requestAnimationFrame(renderLoop);
        };

        rafId = requestAnimationFrame(renderLoop);
      } catch {
        if (!cancelled) {
          onMeshStatusChange?.("error");
        }
      }
    }

    void init();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (landmarker) {
        try {
          landmarker.close();
        } catch {
          // ignore
        }
      }
    };
  }, [active, visible, videoRef, onFaceCountChange, onMeshStatusChange]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-label="Lưới 3D ôm sát khuôn mặt"
      data-mesh-ready={ready ? "true" : "false"}
      className={`pointer-events-none absolute inset-0 h-full w-full ${
        visible ? "opacity-100" : "opacity-0"
      }`}
    />
  );
}
