import { NextRequest, NextResponse } from "next/server";
import { applyFgsmPerturbation } from "@/lib/perturbation";
import {
  detectImageSignature,
  MAX_IMAGE_BYTES,
  shieldMetaSchema,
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
    mockMode: formData.get("mockMode") !== "false",
    backendUrl: formData.get("backendUrl")?.toString() || undefined,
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
      { error: "Định dạng ảnh không được hỗ trợ. Chỉ chấp nhận PNG, JPEG hoặc WebP." },
      { status: 415 }
    );
  }

  const { epsilon, mockMode, backendUrl } = parsedMeta.data;
  const resolvedBackend = backendUrl?.trim() || process.env.FASTAPI_BASE_URL?.trim();

  if (!mockMode && resolvedBackend) {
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
      forwardForm.append(
        "image",
        new Blob([bytes], { type: detectedMime }),
        imageEntry.name || "portrait.png"
      );

      const upstream = await fetch(`${urlCheck.normalized}/api/shield/protect`, {
        method: "POST",
        body: forwardForm,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (upstream.ok) {
        const payload = (await upstream.json()) as Record<string, unknown>;
        return NextResponse.json({
          protectedImageUrl: String(payload.protected_image_url ?? ""),
          evasionScore: Number(payload.evasion_score ?? 0),
          psnr: Number(payload.psnr ?? 0),
          hashId: String(payload.hash_id ?? ""),
          epsilon: Number(payload.epsilon ?? epsilon),
          createdAt: String(payload.created_at ?? new Date().toISOString()),
          usedMock: false,
        });
      }
    } catch {
      // Fallback gracefully to on-server FGSM simulation, matching Flutter ApiService.
    }
  }

  if (detectedMime === "image/webp") {
    return NextResponse.json(
      {
        error:
          "Trình xử lý cục bộ yêu cầu PNG hoặc JPEG (trình duyệt sẽ tự chuyển đổi WebP).",
      },
      { status: 415 }
    );
  }

  // Brief processing latency for realistic feedback in simulation mode
  await new Promise((resolve) => setTimeout(resolve, 550));

  try {
    const output = applyFgsmPerturbation(bytes, detectedMime, epsilon);
    const dataUrl = `data:image/png;base64,${output.pngBuffer.toString("base64")}`;
    return NextResponse.json({
      protectedImageUrl: dataUrl,
      localProtectedUrl: dataUrl,
      evasionScore: output.evasionScore,
      psnr: output.psnr,
      hashId: output.hashId,
      epsilon,
      createdAt: new Date().toISOString(),
      usedMock: true,
    });
  } catch {
    return NextResponse.json(
      { error: "Không thể giải mã tệp ảnh đã tải lên." },
      { status: 422 }
    );
  }
}
