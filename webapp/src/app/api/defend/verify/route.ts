import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { appendServerAudit } from "@/lib/server-audit";
import { logEvent } from "@/lib/logger";
import {
  buildSubjectKey,
  checkEkycCooldown,
  maskIp,
  recordSuspiciousEkycEvent,
} from "@/lib/risk-response";
import type { VerificationResult } from "@/lib/types";
import {
  ALLOWED_VIDEO_MIME,
  defendMetaSchema,
  detectVideoSignature,
  MAX_VIDEO_BYTES,
  validateBackendUrl,
} from "@/lib/validation";

const REQUEST_TIMEOUT_MS = 60_000;
const ALLOWED_DEV_LABELS = new Set([
  "real",
  "phone_photo",
  "printed_photo",
  "replay_video",
  "face_swap",
]);

export async function POST(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const rl = checkRateLimit(`defend:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Quá nhiều yêu cầu xác thực. Vui lòng thử lại sau." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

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
        { error: "Định dạng video không được hỗ trợ (chỉ nhận WebM/MP4)." },
        { status: 415 }
      );
    }
    const videoHead = new Uint8Array(
      await videoEntry.slice(0, 16).arrayBuffer()
    );
    if (!detectVideoSignature(videoHead)) {
      return NextResponse.json(
        { error: "Tệp video không hợp lệ (sai chữ ký nhị phân WebM/MP4)." },
        { status: 415 }
      );
    }
    videoFile = videoEntry;
  }

  const challengeId = formData.get("challenge_id")?.toString()?.trim() || "";
  const saveVideoConsent = formData.get("save_video_consent") === "true";
  const devLogAllowed =
    process.env.NODE_ENV !== "production" ||
    process.env.EKYC_DEV_LOG === "true";
  const rawDevLabel = formData.get("dev_label")?.toString()?.trim() || "";
  const devLabel =
    devLogAllowed && ALLOWED_DEV_LABELS.has(rawDevLabel) ? rawDevLabel : "";

  const parsedMeta = defendMetaSchema.safeParse({
    challengeCode: formData.get("challenge_code")?.toString() ?? "",
    deviceInfo: formData.get("device_info")?.toString() || "Web Browser",
    consentGiven: formData.get("consent_given") === "true",
    durationSec: formData.get("duration_sec")?.toString() || undefined,
    mockMode: formData.get("mockMode") === "true",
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

  const {
    challengeCode,
    deviceInfo,
    durationSec,
    mockMode,
    backendUrl,
    isVirtualCamHint,
  } = parsedMeta.data;

  const sessionUser = verifySessionToken(
    request.cookies.get(SESSION_COOKIE_NAME)?.value
  );
  const ownerId = sessionUser?.id ?? null;
  const ipMasked = maskIp(ip);
  const { subjectKey } = buildSubjectKey(ownerId, ipMasked, deviceInfo);

  // Enforce temporary eKYC cooldown (no details leaked to user)
  const cooldownCheck = checkEkycCooldown(subjectKey);
  if (cooldownCheck.locked) {
    logEvent("warn", "ekyc_cooldown_blocked", { subjectKey, ipMasked });
    return NextResponse.json(
      {
        error:
          "Tính năng xác thực tạm thời chưa khả dụng. Vui lòng thử lại sau ít phút hoặc liên hệ bộ phận hỗ trợ.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(cooldownCheck.retryAfterSec) },
      }
    );
  }

  const resolvedBackend =
    backendUrl?.trim() || process.env.FASTAPI_BASE_URL?.trim();

  if (mockMode) {
    const createdAt = new Date().toISOString();
    const result: VerificationResult = {
      verdict: "INCONCLUSIVE",
      rppgScore: null,
      measuredBpm: null,
      rppgMethod: null,
      rppgSnrDb: null,
      avSyncScore: null,
      spokenDigitsMatch: null,
      recognizedTranscript: null,
      isVirtualCam: Boolean(isVirtualCamHint),
      durationSec: durationSec ?? null,
      hashId: "",
      reason:
        "Chế độ mô phỏng đang bật: không thực hiện xác thực sinh trắc học thật (chưa kết luận được).",
      challengeCode,
      createdAt,
      isSimulated: true,
    };

    const auditEntry = appendServerAudit({
      ownerId,
      type: "ekyc",
      status: "inconclusive",
      title: "[Mô phỏng] Chưa kết luận được",
      subtitle: "Chế độ mô phỏng · Không xác thực sinh trắc học thật",
      timestamp: createdAt,
      verification: result,
      isSimulated: true,
    });

    return NextResponse.json({ ...result, hashId: auditEntry.hashId });
  }

  if (!videoFile) {
    return NextResponse.json(
      { error: "Không xác thực được: thiếu dữ liệu video ghi hình." },
      { status: 400 }
    );
  }

  if (!resolvedBackend) {
    const createdAt = new Date().toISOString();
    const unverified: VerificationResult = {
      verdict: "UNVERIFIED",
      rppgScore: null,
      measuredBpm: null,
      avSyncScore: null,
      isVirtualCam: Boolean(isVirtualCamHint),
      hashId: "",
      reason: "Không xác thực được: chưa cấu hình máy chủ AI FastAPI.",
      challengeCode,
      createdAt,
      isSimulated: false,
    };
    const auditEntry = appendServerAudit({
      ownerId,
      type: "ekyc",
      status: "failed",
      title: "Không xác thực được eKYC",
      subtitle: unverified.reason,
      timestamp: createdAt,
      verification: unverified,
      isSimulated: false,
    });
    return NextResponse.json(
      {
        ...unverified,
        hashId: auditEntry.hashId,
        error: unverified.reason,
      },
      { status: 503 }
    );
  }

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
    if (challengeId) {
      forwardForm.append("challenge_id", challengeId);
    }
    forwardForm.append("save_video_consent", String(saveVideoConsent));
    if (devLabel) {
      forwardForm.append("dev_label", devLabel);
    }
    forwardForm.append("device_info", deviceInfo);
    forwardForm.append("is_virtual_cam_hint", String(Boolean(isVirtualCamHint)));
    if (durationSec != null) {
      forwardForm.append("duration_sec", String(durationSec));
    }
    forwardForm.append(
      "video",
      videoFile,
      videoFile.name || (videoFile.type.includes("mp4") ? "ekyc.mp4" : "ekyc.webm")
    );

    const upstream = await fetch(`${urlCheck.normalized}/api/defend/verify`, {
      method: "POST",
      body: forwardForm,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!upstream.ok) {
      const createdAt = new Date().toISOString();
      let upstreamDetail = "";
      try {
        const errJson = (await upstream.json()) as { detail?: string };
        upstreamDetail = errJson.detail || "";
      } catch {
        // ignore
      }
      const reason =
        upstreamDetail ||
        `Không xác thực được: máy chủ AI trả về lỗi HTTP ${upstream.status}.`;
      const unverified: VerificationResult = {
        verdict: "UNVERIFIED",
        rppgScore: null,
        measuredBpm: null,
        avSyncScore: null,
        isVirtualCam: Boolean(isVirtualCamHint),
        hashId: "",
        reason,
        challengeCode,
        createdAt,
        isSimulated: false,
      };
      const auditEntry = appendServerAudit({
        ownerId,
        type: "ekyc",
        status: "failed",
        title: "Không xác thực được eKYC",
        subtitle: reason,
        timestamp: createdAt,
        verification: unverified,
        isSimulated: false,
      });
      return NextResponse.json(
        { ...unverified, hashId: auditEntry.hashId, error: reason },
        { status: upstream.status === 400 ? 400 : 502 }
      );
    }

    const payload = (await upstream.json()) as Record<string, unknown>;
    const rawVerdict = String(payload.verdict ?? "INCONCLUSIVE").toUpperCase();
    const verdict =
      rawVerdict === "PASS" ||
      rawVerdict === "FAKE" ||
      rawVerdict === "INCONCLUSIVE"
        ? rawVerdict
        : "UNVERIFIED";

    const createdAt = String(payload.created_at ?? new Date().toISOString());
    const result: VerificationResult = {
      verdict,
      rppgScore:
        typeof payload.rppg_score === "number" ? payload.rppg_score : null,
      measuredBpm:
        typeof payload.measured_bpm === "number" ? payload.measured_bpm : null,
      rppgMethod:
        typeof payload.rppg_method === "string" ? payload.rppg_method : null,
      rppgSnrDb:
        typeof payload.rppg_snr_db === "number" ? payload.rppg_snr_db : null,
      avSyncScore:
        typeof payload.av_sync_score === "number"
          ? payload.av_sync_score
          : null,
      spokenDigitsMatch:
        typeof payload.spoken_digits_match === "boolean"
          ? payload.spoken_digits_match
          : null,
      recognizedTranscript:
        typeof payload.recognized_transcript === "string"
          ? payload.recognized_transcript
          : null,
      isVirtualCam: Boolean(payload.is_virtual_cam),
      durationSec:
        typeof payload.duration_sec === "number"
          ? payload.duration_sec
          : durationSec ?? null,
      processingMs:
        typeof payload.processing_ms === "number"
          ? payload.processing_ms
          : undefined,
      hashId: "",
      reason: String(payload.reason ?? ""),
      challengeCode,
      createdAt,
      isSimulated: false,
      layers:
        payload.layers && typeof payload.layers === "object"
          ? (payload.layers as Record<string, { status: string; label: string }>)
          : undefined,
    };

    const auditStatus =
      verdict === "PASS"
        ? "pass"
        : verdict === "FAKE"
        ? "fake"
        : verdict === "INCONCLUSIVE"
        ? "inconclusive"
        : "failed";
    const auditTitle =
      verdict === "PASS"
        ? "Xác thực eKYC thành công"
        : verdict === "FAKE"
        ? "[Nghi vấn] Xác thực không đạt"
        : verdict === "INCONCLUSIVE"
        ? "Chưa kết luận được eKYC"
        : "Không xác thực được eKYC";

    const auditEntry = appendServerAudit({
      ownerId,
      type: "ekyc",
      status: auditStatus,
      title: auditTitle,
      subtitle: result.reason || auditTitle,
      timestamp: createdAt,
      verification: result,
      isSimulated: false,
    });

    if (verdict === "FAKE") {
      const riskOut = recordSuspiciousEkycEvent({
        auditId: auditEntry.id,
        hashId: auditEntry.hashId,
        ownerId,
        ip,
        deviceInfo,
        isVirtualCam: result.isVirtualCam,
        layers: result.layers,
        subjectKeyOverride: subjectKey,
      });
      logEvent("warn", "ekyc_fake_flagged", {
        subjectKey,
        ipMasked,
        spoofType: riskOut.event.spoofType,
        suspectCountInWindow: riskOut.suspectCountInWindow,
        cooldownApplied: riskOut.cooldownApplied,
      });

      // Do NOT expose spoof type, layer failure reasons, counts, or thresholds to end users
      return NextResponse.json({
        ...result,
        hashId: auditEntry.hashId,
        reason:
          "Xác thực chưa đạt yêu cầu. Vui lòng thử lại sau trong điều kiện ánh sáng ổn định hoặc liên hệ hỗ trợ.",
        layers: undefined,
        rppgScore: null,
        measuredBpm: null,
        rppgSnrDb: null,
        avSyncScore: null,
        recognizedTranscript: null,
      });
    }

    return NextResponse.json({ ...result, hashId: auditEntry.hashId });
  } catch {
    const createdAt = new Date().toISOString();
    const reason =
      "Không xác thực được: máy chủ AI FastAPI không phản hồi hoặc quá thời gian chờ.";
    const unverified: VerificationResult = {
      verdict: "UNVERIFIED",
      rppgScore: null,
      measuredBpm: null,
      avSyncScore: null,
      isVirtualCam: Boolean(isVirtualCamHint),
      hashId: "",
      reason,
      challengeCode,
      createdAt,
      isSimulated: false,
    };
    const auditEntry = appendServerAudit({
      ownerId,
      type: "ekyc",
      status: "failed",
      title: "Không xác thực được eKYC",
      subtitle: reason,
      timestamp: createdAt,
      verification: unverified,
      isSimulated: false,
    });
    return NextResponse.json(
      { ...unverified, hashId: auditEntry.hashId, error: reason },
      { status: 503 }
    );
  }
}
