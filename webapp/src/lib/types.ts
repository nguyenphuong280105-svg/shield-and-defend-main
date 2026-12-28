export type VerificationVerdict = "PASS" | "FAKE";

export interface ShieldResult {
  protectedImageUrl: string;
  evasionScore: number;
  psnr: number;
  hashId: string;
  epsilon: number;
  createdAt: string;
  localOriginalUrl?: string;
  localProtectedUrl?: string;
  usedMock?: boolean;
}

export interface VerificationResult {
  verdict: VerificationVerdict;
  rppgScore: number;
  avSyncScore: number;
  isVirtualCam: boolean;
  hashId: string;
  reason: string;
  challengeCode: string;
  createdAt: string;
  usedMock?: boolean;
}

export type AuditLogType = "ekyc" | "shield";

export type AuditStatus = "pass" | "fake" | "protected" | "failed";

export interface AuditLogItem {
  id: string;
  type: AuditLogType;
  status: AuditStatus;
  timestamp: string;
  hashId: string;
  title: string;
  subtitle: string;
  verification?: VerificationResult;
  shield?: ShieldResult;
  thumbnailUrl?: string;
}

export interface ApiConfig {
  baseUrl: string;
  mockMode: boolean;
}

export type TabId = "home" | "shield" | "defend" | "audit";

export function getVerdictLabel(verdict: VerificationVerdict): string {
  return verdict === "PASS" ? "Hợp lệ" : "Giả mạo";
}

export function getAuditStatusLabel(status: AuditStatus): string {
  switch (status) {
    case "pass":
      return "Hợp lệ";
    case "fake":
      return "Giả mạo";
    case "protected":
      return "Đã bảo vệ";
    case "failed":
      return "Thất bại";
  }
}

export function getAuditTypeLabel(type: AuditLogType): string {
  return type === "ekyc" ? "Xác thực danh tính" : "Bảo vệ ảnh (Shield)";
}
