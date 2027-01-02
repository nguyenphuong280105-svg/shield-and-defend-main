import { z } from "zod";

export const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB

const BLOCKED_METADATA_HOSTS = new Set([
  "169.254.169.254",
  "metadata.google.internal",
  "metadata",
]);

export function validateBackendUrl(rawUrl: string): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  if (!trimmed) {
    return {
      valid: false,
      error: "URL không hợp lệ. Ví dụ: http://192.168.1.20:8000",
    };
  }
  if (trimmed.length > 256) {
    return { valid: false, error: "URL vượt quá 256 ký tự." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: "URL không hợp lệ. Ví dụ: http://192.168.1.20:8000",
    };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      valid: false,
      error: "Chỉ hỗ trợ giao thức http hoặc https.",
    };
  }
  if (!parsed.hostname || parsed.username || parsed.password) {
    return {
      valid: false,
      error: "URL không hợp lệ hoặc chứa thông tin xác thực.",
    };
  }
  if (BLOCKED_METADATA_HOSTS.has(parsed.hostname.toLowerCase())) {
    return {
      valid: false,
      error: "Địa chỉ máy chủ không được phép.",
    };
  }

  return { valid: true, normalized: parsed.toString().replace(/\/+$/, "") };
}

export const shieldMetaSchema = z.object({
  epsilon: z.coerce
    .number()
    .finite()
    .min(0.01, "Epsilon tối thiểu là 0.01")
    .max(0.05, "Epsilon tối đa là 0.05"),
  method: z
    .enum(["FGSM", "PGD", "PGD_EOT", "PGD_EOT_ENSEMBLE"])
    .default("FGSM"),
  mockMode: z.boolean().default(false),
});

export const defendMetaSchema = z.object({
  challengeCode: z
    .string()
    .trim()
    .regex(/^\d{4,6}$/, "Mã thử thách phải gồm 4–6 chữ số."),
  challengeId: z
    .string()
    .trim()
    .min(1, "Thiếu mã phiên thử thách."),
  deviceInfo: z.string().trim().min(1).max(240),
  consentGiven: z.boolean().refine((v) => v === true, {
    message: "Cần đồng ý thu thập khuôn mặt và giọng nói trước khi xác thực.",
  }),
  durationSec: z.coerce.number().min(1).max(60).optional(),
  mockMode: z.boolean().default(false),
  isVirtualCamHint: z.boolean().optional(),
});

export function detectImageSignature(
  bytes: Uint8Array
): "image/png" | "image/jpeg" | "image/webp" | null {
  if (bytes.length < 12) {
    return null;
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "image/png";
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  // WEBP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export const ALLOWED_VIDEO_MIME = new Set([
  "video/webm",
  "video/mp4",
  "video/quicktime",
  "video/x-matroska",
]);

export function detectVideoSignature(
  bytes: Uint8Array
): "video/webm" | "video/mp4" | null {
  if (bytes.length < 8) {
    return null;
  }
  // WebM / Matroska EBML header: 1A 45 DF A3
  if (
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return "video/webm";
  }
  // MP4 / QuickTime ISO BMFF box: ....ftyp
  if (
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    return "video/mp4";
  }
  return null;
}

export function detectVirtualCameraLabel(label: string): boolean {
  const lower = label.toLowerCase();
  const virtualKeywords = [
    "obs",
    "virtual",
    "snap camera",
    "manycam",
    "youcam",
    "droidcam",
    "iriun",
    "epoccam",
    "xsplit",
    "camtwist",
  ];
  return virtualKeywords.some((kw) => lower.includes(kw));
}
