export type VerificationVerdict =
  | "PASS"
  | "FAKE"
  | "INCONCLUSIVE"
  | "UNVERIFIED";

export type ShieldMethod =
  | "FGSM"
  | "PGD"
  | "PGD_EOT"
  | "PGD_EOT_ENSEMBLE";

export interface ShieldResult {
  protectedImageUrl: string;
  evasionScore: number | null;
  jpegEvasionScore?: number | null;
  resizeEvasionScore?: number | null;
  similarityBefore?: number | null;
  similarityAfterJpeg?: number | null;
  similarityAfterResize?: number | null;
  psnr: number | null;
  ssim?: number | null;
  hashId: string;
  epsilon: number;
  method?: ShieldMethod;
  surrogateModel?: string;
  transferModel?: string;
  processingMs?: number;
  createdAt: string;
  localOriginalUrl?: string;
  localProtectedUrl?: string;
  isSimulated: boolean;
  note?: string;
}

export interface VerificationResult {
  verdict: VerificationVerdict;
  rppgScore: number | null;
  measuredBpm?: number | null;
  rppgMethod?: string | null;
  rppgSnrDb?: number | null;
  avSyncScore: number | null;
  spokenDigitsMatch?: boolean | null;
  recognizedTranscript?: string | null;
  isVirtualCam: boolean;
  durationSec?: number | null;
  processingMs?: number;
  hashId: string;
  reason: string;
  challengeCode: string;
  createdAt: string;
  isSimulated: boolean;
  layers?: Record<string, { status: string; label: string }>;
}

export type AuditLogType = "ekyc" | "shield";

export type AuditStatus =
  | "pass"
  | "fake"
  | "inconclusive"
  | "protected"
  | "failed";

export interface AuditLogItem {
  id: string;
  seq?: number;
  ownerId?: string | null;
  type: AuditLogType;
  status: AuditStatus;
  timestamp: string;
  hashId: string;
  prevHash?: string;
  payloadJson?: string;
  title: string;
  subtitle: string;
  isSimulated?: boolean;
  verification?: VerificationResult;
  shield?: ShieldResult;
  thumbnailUrl?: string;
}

export interface ApiConfig {
  baseUrl: string;
  mockMode: boolean;
}

export type TabId = "home" | "shield" | "defend" | "audit" | "account" | "admin";

export type UserRole = "user" | "admin";

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  locked?: boolean;
  createdAt: string;
}

export function getVerdictLabel(verdict: VerificationVerdict): string {
  switch (verdict) {
    case "PASS":
      return "Đạt";
    case "FAKE":
      return "Không đạt";
    case "INCONCLUSIVE":
      return "Cần kiểm tra lại";
    case "UNVERIFIED":
      return "Cần kiểm tra lại";
  }
}

export function getAuditStatusLabel(status: AuditStatus): string {
  switch (status) {
    case "pass":
      return "Đạt";
    case "fake":
      return "Không đạt";
    case "inconclusive":
      return "Cần kiểm tra lại";
    case "protected":
      return "Đã bảo vệ";
    case "failed":
      return "Cần kiểm tra lại";
  }
}

export function getAuditTypeLabel(type: AuditLogType): string {
  return type === "ekyc" ? "Xác thực danh tính" : "Bảo vệ ảnh (Shield)";
}
