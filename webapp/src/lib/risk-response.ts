import crypto from "crypto";
import fs from "fs";
import path from "path";
import { getDataDir } from "./auth";

export const RISK_THRESHOLD_COUNT = 3;
export const RISK_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
export const RISK_BASE_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes
export const RISK_MAX_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours max (never permanent)

export type SpoofCategory =
  | "printed_or_screen"
  | "face_swap"
  | "virtual_cam"
  | "challenge_mismatch"
  | "identity_mismatch"
  | "unknown";

export type AlertSeverity = "medium" | "high";

export interface RiskEventRecord {
  id: string;
  auditId: string;
  hashId: string;
  subjectKey: string;
  subjectType: "user" | "ip";
  ownerId: string | null;
  ipMasked: string;
  deviceInfo: string;
  spoofType: SpoofCategory;
  spoofLabel: string;
  layerScores: Record<string, { status: string; label: string }>;
  flagged: true;
  createdAt: string;
  createdAtMs: number;
}

export interface RiskCooldownRecord {
  subjectKey: string;
  subjectType: "user" | "ip";
  ownerId: string | null;
  ipMasked: string;
  tier: number;
  lockedUntil: string | null;
  lockedUntilMs: number | null;
  lastTriggeredAt: string;
  unlockedBy: string | null;
  unlockedById: string | null;
  unlockedAt: string | null;
}

export interface RiskAlertRecord {
  id: string;
  severity: AlertSeverity;
  subjectKey: string;
  subjectType: "user" | "ip";
  ownerId: string | null;
  ipMasked: string;
  deviceInfo: string;
  spoofType: SpoofCategory;
  spoofLabel: string;
  auditId: string;
  hashId: string;
  suspectCountInWindow: number;
  cooldownApplied: boolean;
  cooldownMinutes: number | null;
  layerScores: Record<string, { status: string; label: string }>;
  flagged: true;
  createdAt: string;
  unlockedBy: string | null;
  unlockedAt: string | null;
}

interface RiskStateFile {
  events: RiskEventRecord[];
  alerts: RiskAlertRecord[];
  cooldowns: Record<string, RiskCooldownRecord>;
}

function getRiskFilePath(): string {
  return path.join(getDataDir(), "risk-state.json");
}

function readState(): RiskStateFile {
  const filePath = getRiskFilePath();
  if (!fs.existsSync(filePath)) {
    return { events: [], alerts: [], cooldowns: {} };
  }
  try {
    const parsed = JSON.parse(
      fs.readFileSync(filePath, "utf8")
    ) as Partial<RiskStateFile>;
    return {
      events: Array.isArray(parsed.events) ? parsed.events : [],
      alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
      cooldowns:
        parsed.cooldowns && typeof parsed.cooldowns === "object"
          ? parsed.cooldowns
          : {},
    };
  } catch {
    return { events: [], alerts: [], cooldowns: {} };
  }
}

function writeState(state: RiskStateFile): void {
  fs.mkdirSync(getDataDir(), { recursive: true });
  fs.writeFileSync(getRiskFilePath(), JSON.stringify(state, null, 2), "utf8");
}

/**
 * Truncate/mask client IP so full raw IP addresses are never stored.
 */
export function maskIp(ip: string): string {
  const cleaned = (ip || "unknown").trim();
  if (cleaned === "unknown") return "unknown";
  if (cleaned.includes(".")) {
    const parts = cleaned.split(".");
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.${parts[2]}.x`;
    }
  }
  if (cleaned.includes(":")) {
    const parts = cleaned.split(":");
    return `${parts.slice(0, 3).join(":")}::x`;
  }
  return `${cleaned.slice(0, 6)}*`;
}

export function buildSubjectKey(ownerId: string | null, ipMasked: string): {
  subjectKey: string;
  subjectType: "user" | "ip";
} {
  if (ownerId) {
    return { subjectKey: `user:${ownerId}`, subjectType: "user" };
  }
  return { subjectKey: `ip:${ipMasked}`, subjectType: "ip" };
}

export function classifySuspectedSpoof(params: {
  isVirtualCam: boolean;
  layers?: Record<string, { status: string; label: string }>;
}): { spoofType: SpoofCategory; spoofLabel: string } {
  if (params.isVirtualCam) {
    return {
      spoofType: "virtual_cam",
      spoofLabel: "Nghi ngờ camera ảo",
    };
  }
  const layers = params.layers ?? {};
  if (layers.anti_spoof?.status === "fail") {
    return {
      spoofType: "printed_or_screen",
      spoofLabel: "Nghi ngờ ảnh in hoặc phát lại màn hình",
    };
  }
  if (layers.deepfake?.status === "fail") {
    return {
      spoofType: "face_swap",
      spoofLabel: "Nghi ngờ ghép mặt / deepfake",
    };
  }
  if (layers.identity?.status === "fail") {
    return {
      spoofType: "identity_mismatch",
      spoofLabel: "Nghi ngờ không cùng một người",
    };
  }
  if (layers.challenge?.status === "fail") {
    return {
      spoofType: "challenge_mismatch",
      spoofLabel: "Không khớp thử thách hành động / giọng đọc",
    };
  }
  return {
    spoofType: "unknown",
    spoofLabel: "Nghi ngờ giả mạo (chưa phân loại)",
  };
}

export function checkEkycCooldown(
  subjectKey: string,
  nowMs: number = Date.now()
): { locked: boolean; retryAfterSec: number; lockedUntil: string | null } {
  const state = readState();
  const cd = state.cooldowns[subjectKey];
  if (!cd || !cd.lockedUntilMs || cd.lockedUntilMs <= nowMs) {
    return { locked: false, retryAfterSec: 0, lockedUntil: null };
  }
  const retryAfterSec = Math.max(1, Math.ceil((cd.lockedUntilMs - nowMs) / 1000));
  return {
    locked: true,
    retryAfterSec,
    lockedUntil: cd.lockedUntil,
  };
}

/**
 * Record a suspicious ("FAKE") eKYC verdict internally.
 * Counts occurrences per account (or masked IP) within 10 minutes.
 * If threshold (3) is reached, temporarily pauses eKYC for 15 min (escalating on repeat, never permanent)
 * and creates a high-priority admin alert. Never deletes any user data.
 */
export function recordSuspiciousEkycEvent(params: {
  auditId: string;
  hashId: string;
  ownerId: string | null;
  ip: string;
  deviceInfo: string;
  isVirtualCam: boolean;
  layers?: Record<string, { status: string; label: string }>;
  nowMs?: number;
}): {
  event: RiskEventRecord;
  alert: RiskAlertRecord;
  cooldownApplied: boolean;
  cooldownMinutes: number | null;
  suspectCountInWindow: number;
} {
  const nowMs = params.nowMs ?? Date.now();
  const createdAt = new Date(nowMs).toISOString();
  const ipMasked = maskIp(params.ip);
  const { subjectKey, subjectType } = buildSubjectKey(params.ownerId, ipMasked);
  const { spoofType, spoofLabel } = classifySuspectedSpoof({
    isVirtualCam: params.isVirtualCam,
    layers: params.layers,
  });

  const state = readState();

  const event: RiskEventRecord = {
    id: crypto.randomUUID(),
    auditId: params.auditId,
    hashId: params.hashId,
    subjectKey,
    subjectType,
    ownerId: params.ownerId,
    ipMasked,
    deviceInfo: params.deviceInfo.slice(0, 180),
    spoofType,
    spoofLabel,
    layerScores: params.layers ?? {},
    flagged: true,
    createdAt,
    createdAtMs: nowMs,
  };

  state.events = [event, ...state.events].slice(0, 2000);

  const windowStart = nowMs - RISK_WINDOW_MS;
  const suspectCountInWindow = state.events.filter(
    (e) => e.subjectKey === subjectKey && e.createdAtMs >= windowStart
  ).length;

  let cooldownApplied = false;
  let cooldownMinutes: number | null = null;
  let severity: AlertSeverity = "medium";

  if (suspectCountInWindow >= RISK_THRESHOLD_COUNT) {
    severity = "high";
    const prevCd = state.cooldowns[subjectKey];
    const nextTier = (prevCd?.tier ?? 0) + 1;
    const rawDurationMs =
      RISK_BASE_COOLDOWN_MS * Math.pow(2, Math.min(nextTier - 1, 8));
    const durationMs = Math.min(rawDurationMs, RISK_MAX_COOLDOWN_MS);
    const lockedUntilMs = nowMs + durationMs;
    const lockedUntil = new Date(lockedUntilMs).toISOString();

    state.cooldowns[subjectKey] = {
      subjectKey,
      subjectType,
      ownerId: params.ownerId,
      ipMasked,
      tier: nextTier,
      lockedUntil,
      lockedUntilMs,
      lastTriggeredAt: createdAt,
      unlockedBy: null,
      unlockedById: null,
      unlockedAt: null,
    };

    cooldownApplied = true;
    cooldownMinutes = Math.round(durationMs / 60_000);
  }

  const alert: RiskAlertRecord = {
    id: crypto.randomUUID(),
    severity,
    subjectKey,
    subjectType,
    ownerId: params.ownerId,
    ipMasked,
    deviceInfo: params.deviceInfo.slice(0, 180),
    spoofType,
    spoofLabel,
    auditId: params.auditId,
    hashId: params.hashId,
    suspectCountInWindow,
    cooldownApplied,
    cooldownMinutes,
    layerScores: params.layers ?? {},
    flagged: true,
    createdAt,
    unlockedBy: null,
    unlockedAt: null,
  };

  state.alerts = [alert, ...state.alerts].slice(0, 1000);
  writeState(state);

  return {
    event,
    alert,
    cooldownApplied,
    cooldownMinutes,
    suspectCountInWindow,
  };
}

export function listRiskOverview(): {
  alerts: RiskAlertRecord[];
  cooldowns: RiskCooldownRecord[];
} {
  const state = readState();
  return {
    alerts: state.alerts,
    cooldowns: Object.values(state.cooldowns),
  };
}

export function unlockEkycCooldown(params: {
  subjectKey: string;
  adminId: string;
  adminEmail: string;
}): { ok: true; cooldown: RiskCooldownRecord } | { ok: false; error: string } {
  const state = readState();
  const existing = state.cooldowns[params.subjectKey];
  if (!existing) {
    return { ok: false, error: "Không tìm thấy trạng thái tạm khoá." };
  }

  const unlockedAt = new Date().toISOString();
  const updated: RiskCooldownRecord = {
    ...existing,
    lockedUntil: null,
    lockedUntilMs: null,
    unlockedBy: params.adminEmail,
    unlockedById: params.adminId,
    unlockedAt,
  };
  state.cooldowns[params.subjectKey] = updated;

  // Annotate alerts for this subject with who unlocked and when
  state.alerts = state.alerts.map((a) =>
    a.subjectKey === params.subjectKey && a.cooldownApplied && !a.unlockedAt
      ? { ...a, unlockedBy: params.adminEmail, unlockedAt }
      : a
  );

  writeState(state);
  return { ok: true, cooldown: updated };
}
