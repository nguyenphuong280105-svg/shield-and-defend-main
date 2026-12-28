import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  ALLOWED_VIDEO_MIME,
  defendMetaSchema,
  MAX_VIDEO_BYTES,
  validateBackendUrl,
} from "@/lib/validation";

const REQUEST_TIMEOUT_MS = 30_000;

export async function POST(request: NextRequest) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Yêu cầu phải gửi ở dạng multipart/form-data." },
      { status: 400 }
    );
  }

  const videoEntry = formData.get("video");
  let videoFile: File | null = null;
  if (videoEntry instanceof File && videoEntry.size > 0) {
    if (videoEntry.size > MAX_VIDEO_BYTES) {
      return NextResponse.json(
        { error: "Video vượt quá giới hạn 50 MB." },
        { status: 413 }
      );
    }
    const baseMime = videoEntry.type.split(";")[0]?.trim().toLowerCase();
    if (baseMime && !ALLOWED_VIDEO_MIME.has(baseMime)) {
      return NextResponse.json(
        { error: "Định dạng video không được hỗ trợ." },
        { status: 415 }
      );
    }
    videoFile = videoEntry;
  }

  const parsedMeta = defendMetaSchema.safeParse({
    challengeCode: formData.get("challenge_code")?.toString() ?? "",
    deviceInfo: formData.get("device_info")?.toString() || "Web Browser",
    mockMode: formData.get("mockMode") !== "false",
    backendUrl: formData.get("backendUrl")?.toString() || undefined,
    isVirtualCamHint: formData.get("is_virtual_cam_hint") === "true",
  });

  if (!parsedMeta.success) {
    return NextResponse.json(
      {
        error:
          parsedMeta.error.issues[0]?.message ??
          "Tham số xác thực eKYC không hợp lệ.",
      },
      { status: 400 }
    );
  }

  const { challengeCode, deviceInfo, mockMode, backendUrl, isVirtualCamHint } =
    parsedMeta.data;
  const resolvedBackend =
    backendUrl?.trim() || process.env.FASTAPI_BASE_URL?.trim();

  if (!mockMode && videoFile && resolvedBackend) {
    const urlCheck = validateBackendUrl(resolvedBackend);
    if (!urlCheck.valid || !urlCheck.normalized) {
      return NextResponse.json(
        { error: urlCheck.error ?? "URL máy chủ API không hợp lệ." },
        { status: 400 }
      );
    }

    try {
      const forwardForm = new FormData();
      forwardForm.append("challenge_code", challengeCode);
      forwardForm.append("device_info", deviceInfo);
      forwardForm.append("video", videoFile, videoFile.name || "ekyc.webm");

      const upstream = await fetch(`${urlCheck.normalized}/api/defend/verify`, {
        method: "POST",
        body: forwardForm,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (upstream.ok) {
        const payload = (await upstream.json()) as Record<string, unknown>;
        const verdictRaw = String(payload.verdict ?? "FAKE").toUpperCase();
        return NextResponse.json({
          verdict: verdictRaw === "PASS" ? "PASS" : "FAKE",
          rppgScore: Number(payload.rppg_score ?? 0),
          avSyncScore: Number(payload.av_sync_score ?? 0),
          isVirtualCam: Boolean(payload.is_virtual_cam),
          hashId: String(payload.hash_id ?? ""),
          reason: String(payload.reason ?? ""),
          challengeCode,
          createdAt: String(payload.created_at ?? new Date().toISOString()),
          usedMock: false,
        });
      }
    } catch {
      // Fallback gracefully to mock verification, matching Flutter ApiService.
    }
  }

  await new Promise((resolve) => setTimeout(resolve, 750));

  const now = new Date();
  const createdAt = now.toISOString();
  const digest = crypto
    .createHash("sha256")
    .update(`${challengeCode}|${createdAt}`)
    .digest("hex");

  const randomFake = isVirtualCamHint || Math.random() < 0.12;
  if (randomFake) {
    const virtualCam = Boolean(isVirtualCamHint) || Math.random() < 0.5;
    return NextResponse.json({
      verdict: "FAKE",
      rppgScore: 0.32 + Math.random() * 0.28,
      avSyncScore: 0.38 + Math.random() * 0.25,
      isVirtualCam: virtualCam,
      hashId: `0x${digest}`,
      reason: virtualCam
        ? "Phát hiện nguồn camera ảo."
        : "Tín hiệu rPPG và đồng bộ khẩu hình không khớp.",
      challengeCode,
      createdAt,
      usedMock: true,
    });
  }

  return NextResponse.json({
    verdict: "PASS",
    rppgScore: 0.88 + Math.random() * 0.09,
    avSyncScore: 0.9 + Math.random() * 0.08,
    isVirtualCam: false,
    hashId: `0x${digest}`,
    reason: "Sinh trắc học vi mạch và đồng bộ A/V hợp lệ.",
    challengeCode,
    createdAt,
    usedMock: true,
  });
}
