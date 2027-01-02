import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { applySimulatedPerturbation } from "@/lib/perturbation";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { appendServerAudit } from "@/lib/server-audit";
import type { ShieldResult } from "@/lib/types";
import {
  detectImageSignature,
  MAX_IMAGE_BYTES,
  shieldMetaSchema,
  validateBackendUrl,
} from "@/lib/validation";

const REQUEST_TIMEOUT_MS = 60_000;

export async function POST(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const rl = checkRateLimit(`shield:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Quá nhiều yêu cầu Shield. Vui lòng thử lại sau." },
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

  const imageEntry = formData.get("image");
  if (!(imageEntry instanceof File) || imageEntry.size === 0) {
    return NextResponse.json(
      { error: "Vui lòng chọn một tệp ảnh hợp lệ." },
      { status: 400 }
    );
  }

  if (imageEntry.size > MAX_IMAGE_BYTES) {
    return NextResponse.json(
      { error: "Kích thước ảnh vượt quá giới hạn 15 MB." },
      { status: 413 }
    );
  }

  const parsedMeta = shieldMetaSchema.safeParse({
    epsilon: formData.get("epsilon"),
    method: formData.get("method")?.toString() || "FGSM",
    mockMode: formData.get("mockMode") === "true",
  });

  if (!parsedMeta.success) {
    return NextResponse.json(
      {
        error:
          parsedMeta.error.issues[0]?.message ?? "Tham số Shield không hợp lệ.",
      },
      { status: 400 }
    );
  }

  const bytes = Buffer.from(await imageEntry.arrayBuffer());
  const detectedMime = detectImageSignature(bytes);
  if (!detectedMime) {
    return NextResponse.json(
      {
        error:
          "Định dạng ảnh không được hỗ trợ. Chỉ chấp nhận PNG, JPEG hoặc WebP.",
      },
      { status: 415 }
    );
  }

  const sessionUser = verifySessionToken(
    request.cookies.get(SESSION_COOKIE_NAME)?.value
  );
  const ownerId = sessionUser?.id ?? null;

  const { epsilon, method, mockMode } = parsedMeta.data;
  const effectiveMockMode =
    process.env.NODE_ENV !== "production" && mockMode;
  const resolvedBackend = process.env.FASTAPI_BASE_URL?.trim();

  if (!effectiveMockMode) {
    if (!resolvedBackend) {
      return NextResponse.json(
        {
          error:
            "Không xử lý được: chưa cấu hình máy chủ AI FastAPI. Vui lòng kết nối backend hoặc bật chế độ mô phỏng để thử nghiệm UI.",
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
      forwardForm.append("epsilon", epsilon.toFixed(2));
      forwardForm.append("method", method);
      forwardForm.append(
        "image",
        new Blob([bytes], { type: detectedMime }),
        imageEntry.name || "portrait.png"
      );

      const upstream = await fetch(
        `${urlCheck.normalized}/api/shield/protect`,
        {
          method: "POST",
          body: forwardForm,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        }
      );

      if (!upstream.ok) {
        const errPayload = (await upstream.json().catch(() => ({}))) as {
          detail?: string;
          error?: string;
        };
        return NextResponse.json(
          {
            error:
              errPayload.detail ||
              errPayload.error ||
              `Không xử lý được: máy chủ AI trả về lỗi HTTP ${upstream.status}.`,
          },
          { status: upstream.status === 422 || upstream.status === 400 ? upstream.status : 502 }
        );
      }

      const payload = (await upstream.json()) as Record<string, unknown>;
      const result: ShieldResult = {
        protectedImageUrl: String(payload.protected_image_url ?? ""),
        localProtectedUrl: String(payload.protected_image_url ?? ""),
        evasionScore:
          typeof payload.evasion_score === "number"
            ? payload.evasion_score
            : null,
        jpegEvasionScore:
          typeof payload.jpeg_evasion_score === "number"
            ? payload.jpeg_evasion_score
            : null,
        resizeEvasionScore:
          typeof payload.resize_evasion_score === "number"
            ? payload.resize_evasion_score
            : null,
        similarityBefore:
          typeof payload.similarity_before === "number"
            ? payload.similarity_before
            : null,
        similarityAfterJpeg:
          typeof payload.similarity_after_jpeg === "number"
            ? payload.similarity_after_jpeg
            : null,
        similarityAfterResize:
          typeof payload.similarity_after_resize === "number"
            ? payload.similarity_after_resize
            : null,
        psnr: typeof payload.psnr === "number" ? payload.psnr : null,
        ssim: typeof payload.ssim === "number" ? payload.ssim : null,
        hashId: String(payload.hash_id ?? ""),
        epsilon: Number(payload.epsilon ?? epsilon),
        method:
          payload.method === "PGD_EOT_ENSEMBLE" ||
          payload.method === "PGD_EOT" ||
          payload.method === "PGD" ||
          payload.method === "FGSM"
            ? payload.method
            : method,
        surrogateModel:
          typeof payload.surrogate_model === "string"
            ? payload.surrogate_model
            : undefined,
        transferModel:
          typeof payload.transfer_model === "string"
            ? payload.transfer_model
            : undefined,
        processingMs:
          typeof payload.processing_ms === "number"
            ? payload.processing_ms
            : undefined,
        createdAt: String(payload.created_at ?? new Date().toISOString()),
        isSimulated: false,
        note: typeof payload.note === "string" ? payload.note : undefined,
      };

      const auditEntry = appendServerAudit({
        ownerId,
        type: "shield",
        status: "protected",
        title: `Ảnh đã được Shield (${result.method}) bảo vệ`,
        subtitle: `${result.method} ε=${result.epsilon.toFixed(2)}${
          result.evasionScore != null
            ? ` · Đánh lừa ${(result.evasionScore * 100).toFixed(1)}%`
            : ""
        }${result.psnr != null ? ` · PSNR ${result.psnr.toFixed(1)} dB` : ""}`,
        timestamp: result.createdAt,
        shield: { ...result, protectedImageUrl: "", localProtectedUrl: undefined },
        isSimulated: false,
      });

      return NextResponse.json({
        ...result,
        hashId: auditEntry.hashId,
      });
    } catch {
      return NextResponse.json(
        {
          error:
            "Không xử lý được: máy chủ AI FastAPI không phản hồi hoặc quá thời gian chờ.",
        },
        { status: 503 }
      );
    }
  }

  // Explicit simulation mode: clearly labeled, NO fabricated evasion score
  if (detectedMime === "image/webp") {
    return NextResponse.json(
      {
        error:
          "Trình xử lý mô phỏng yêu cầu PNG hoặc JPEG (trình duyệt sẽ tự chuyển đổi WebP).",
      },
      { status: 415 }
    );
  }

  try {
    const output = applySimulatedPerturbation(bytes, detectedMime, epsilon);
    const dataUrl = `data:image/png;base64,${output.pngBuffer.toString("base64")}`;
    const createdAt = new Date().toISOString();

    const simResult: ShieldResult = {
      protectedImageUrl: dataUrl,
      localProtectedUrl: dataUrl,
      evasionScore: null,
      jpegEvasionScore: null,
      psnr: output.psnr,
      ssim: null,
      hashId: output.hashId,
      epsilon,
      method,
      createdAt,
      isSimulated: true,
      note: "Chế độ mô phỏng (không chạy mô hình AI): chưa đo được tỷ lệ đánh lừa và SSIM.",
    };

    const auditEntry = appendServerAudit({
      ownerId,
      type: "shield",
      status: "protected",
      title: "[Mô phỏng] Ảnh thử nghiệm nhiễu cục bộ",
      subtitle: `Mô phỏng ε=${epsilon.toFixed(2)} · PSNR đo thật ${output.psnr.toFixed(1)} dB`,
      timestamp: createdAt,
      shield: {
        ...simResult,
        protectedImageUrl: "",
        localProtectedUrl: undefined,
      },
      isSimulated: true,
    });

    return NextResponse.json({
      ...simResult,
      hashId: auditEntry.hashId,
    });
  } catch {
    return NextResponse.json(
      { error: "Không thể giải mã tệp ảnh đã tải lên." },
      { status: 422 }
    );
  }
}
