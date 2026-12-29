import crypto from "crypto";
import { getDb, withTransaction } from "./db";

export const RISK_THRESHOLD_COUNT = 3; // Per account (logged-in)
export const RISK_SHARED_IP_THRESHOLD_COUNT = 10; // Higher ceiling for shared NAT / 4G / corporate IP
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

/**
 * NAT-safe subject key:
 * - Authenticated users are keyed by account (`user:<id>`) so neighbors on shared Wi-Fi/4G are never affected.
 * - Unauthenticated users use masked IP for display; when deviceFingerprint is provided,
 *   cooldown keys include a short hash of the user-agent so unrelated devices on the same NAT aren't locked together.
 */
export function buildSubjectKey(
  ownerId: string | null,
  ipMasked: string,
  deviceInfo?: string
): {
  subjectKey: string;
  subjectType: "user" | "ip";
} {
  if (ownerId) {
    return { subjectKey: `user:${ownerId}`, subjectType: "user" };
  }
  if (deviceInfo && deviceInfo.trim().length > 0) {
    const devHash = crypto
      .createHash("sha256")
      .update(`${ipMasked}|${deviceInfo.trim().slice(0, 120)}`)
      .digest("hex")
      .slice(0, 10);
    return { subjectKey: `ip:${ipMasked}:${devHash}`, subjectType: "ip" };
  }
  return { subjectKey: `ip:${ipMasked}`, subjectType: "ip" };
}

export function classifySuspectedSpoof(params: {
  isVirtualCam: boolean;
  layers?: Record<string, { status: string; label: string }>;
}): { spoofType: SpoofCategory; spoofLabel: string } {
  if (params.isVirtualCam) {
    return { spoofType: "virtual_cam", spoofLabel: "Nghi ngờ camera ảo" };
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
  const db = getDb();
  const row = db
    .prepare(
      "SELECT locked_until, locked_until_ms FROM risk_cooldowns WHERE subject_key = ?"
    )
    .get(subjectKey) as
    | { locked_until: string | null; locked_until_ms: number | null }
    | undefined;

  if (!row || !row.locked_until_ms || row.locked_until_ms <= nowMs) {
    return { locked: false, retryAfterSec: 0, lockedUntil: null };
  }
  const retryAfterSec = Math.max(
    1,
    Math.ceil((row.locked_until_ms - nowMs) / 1000)
  );
  return {
    locked: true,
    retryAfterSec,
    lockedUntil: row.locked_until,
  };
}

export function recordSuspiciousEkycEvent(params: {
  auditId: string;
  hashId: string;
  ownerId: string | null;
  ip: string;
  deviceInfo: string;
  isVirtualCam: boolean;
  layers?: Record<string, { status: string; label: string }>;
  nowMs?: number;
  subjectKeyOverride?: string;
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
  const built = buildSubjectKey(params.ownerId, ipMasked);
  const subjectKey = params.subjectKeyOverride ?? built.subjectKey;
  const subjectType = built.subjectType;
  const { spoofType, spoofLabel } = classifySuspectedSpoof({
    isVirtualCam: params.isVirtualCam,
    layers: params.layers,
  });
  const threshold =
    subjectType === "user"
      ? RISK_THRESHOLD_COUNT
      : RISK_SHARED_IP_THRESHOLD_COUNT;

  return withTransaction((db) => {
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

    db.prepare(
      `INSERT INTO risk_events
       (id, audit_id, hash_id, subject_key, subject_type, owner_id, ip_masked, device_info, spoof_type, spoof_label, layer_scores_json, flagged, created_at, created_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    ).run(
      event.id,
      event.auditId,
      event.hashId,
      event.subjectKey,
      event.subjectType,
      event.ownerId,
      event.ipMasked,
      event.deviceInfo,
      event.spoofType,
      event.spoofLabel,
      JSON.stringify(event.layerScores),
      event.createdAt,
      event.createdAtMs
    );

    const windowStart = nowMs - RISK_WINDOW_MS;
    const suspectCountInWindow = (
      db
        .prepare(
          "SELECT COUNT(*) as c FROM risk_events WHERE subject_key = ? AND created_at_ms >= ?"
        )
        .get(subjectKey, windowStart) as { c: number }
    ).c;

    let cooldownApplied = false;
    let cooldownMinutes: number | null = null;
    let severity: AlertSeverity = "medium";

    if (suspectCountInWindow >= threshold) {
      severity = "high";
      const prev = db
        .prepare("SELECT tier FROM risk_cooldowns WHERE subject_key = ?")
        .get(subjectKey) as { tier: number } | undefined;

      const nextTier = (prev?.tier ?? 0) + 1;
      const rawDurationMs =
        RISK_BASE_COOLDOWN_MS * Math.pow(2, Math.min(nextTier - 1, 8));
      const durationMs = Math.min(rawDurationMs, RISK_MAX_COOLDOWN_MS);
      const lockedUntilMs = nowMs + durationMs;
      const lockedUntil = new Date(lockedUntilMs).toISOString();

      db.prepare(
        `INSERT OR REPLACE INTO risk_cooldowns
         (subject_key, subject_type, owner_id, ip_masked, tier, locked_until, locked_until_ms, last_triggered_at, unlocked_by, unlocked_by_id, unlocked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL)`
      ).run(
        subjectKey,
        subjectType,
        params.ownerId,
        ipMasked,
        nextTier,
        lockedUntil,
        lockedUntilMs,
        createdAt
      );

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

    db.prepare(
      `INSERT INTO risk_alerts
       (id, severity, subject_key, subject_type, owner_id, ip_masked, device_info, spoof_type, spoof_label, audit_id, hash_id, suspect_count, cooldown_applied, cooldown_minutes, layer_scores_json, flagged, created_at, unlocked_by, unlocked_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, NULL, NULL)`
    ).run(
      alert.id,
      alert.severity,
      alert.subjectKey,
      alert.subjectType,
      alert.ownerId,
      alert.ipMasked,
      alert.deviceInfo,
      alert.spoofType,
      alert.spoofLabel,
      alert.auditId,
      alert.hashId,
      alert.suspectCountInWindow,
      alert.cooldownApplied ? 1 : 0,
      alert.cooldownMinutes,
      JSON.stringify(alert.layerScores),
      alert.createdAt
    );

    return {
      event,
      alert,
      cooldownApplied,
      cooldownMinutes,
      suspectCountInWindow,
    };
  });
}

export function listRiskOverview(): {
  alerts: RiskAlertRecord[];
  cooldowns: RiskCooldownRecord[];
} {
  const db = getDb();
  const alertRows = db
    .prepare("SELECT * FROM risk_alerts ORDER BY created_at DESC LIMIT 500")
    .all() as unknown as Array<{
    id: string;
    severity: AlertSeverity;
    subject_key: string;
    subject_type: "user" | "ip";
    owner_id: string | null;
    ip_masked: string;
    device_info: string;
    spoof_type: SpoofCategory;
    spoof_label: string;
    audit_id: string;
    hash_id: string;
    suspect_count: number;
    cooldown_applied: number;
    cooldown_minutes: number | null;
    layer_scores_json: string;
    flagged: number;
    created_at: string;
    unlocked_by: string | null;
    unlocked_at: string | null;
  }>;

  const cdRows = db
    .prepare("SELECT * FROM risk_cooldowns ORDER BY last_triggered_at DESC")
    .all() as unknown as Array<{
    subject_key: string;
    subject_type: "user" | "ip";
    owner_id: string | null;
    ip_masked: string;
    tier: number;
    locked_until: string | null;
    locked_until_ms: number | null;
    last_triggered_at: string;
    unlocked_by: string | null;
    unlocked_by_id: string | null;
    unlocked_at: string | null;
  }>;

  return {
    alerts: alertRows.map((a) => ({
      id: a.id,
      severity: a.severity,
      subjectKey: a.subject_key,
      subjectType: a.subject_type,
      ownerId: a.owner_id,
      ipMasked: a.ip_masked,
      deviceInfo: a.device_info,
      spoofType: a.spoof_type,
      spoofLabel: a.spoof_label,
      auditId: a.audit_id,
      hashId: a.hash_id,
      suspectCountInWindow: a.suspect_count,
      cooldownApplied: Boolean(a.cooldown_applied),
      cooldownMinutes: a.cooldown_minutes,
      layerScores: JSON.parse(a.layer_scores_json || "{}") as Record<
        string,
        { status: string; label: string }
      >,
      flagged: true,
      createdAt: a.created_at,
      unlockedBy: a.unlocked_by,
      unlockedAt: a.unlocked_at,
    })),
    cooldowns: cdRows.map((c) => ({
      subjectKey: c.subject_key,
      subjectType: c.subject_type,
      ownerId: c.owner_id,
      ipMasked: c.ip_masked,
      tier: c.tier,
      lockedUntil: c.locked_until,
      lockedUntilMs: c.locked_until_ms,
      lastTriggeredAt: c.last_triggered_at,
      unlockedBy: c.unlocked_by,
      unlockedById: c.unlocked_by_id,
      unlockedAt: c.unlocked_at,
    })),
  };
}

export function unlockEkycCooldown(params: {
  subjectKey: string;
  adminId: string;
  adminEmail: string;
}): { ok: true; cooldown: RiskCooldownRecord } | { ok: false; error: string } {
  return withTransaction((db) => {
    const existing = db
      .prepare("SELECT * FROM risk_cooldowns WHERE subject_key = ?")
      .get(params.subjectKey) as
      | {
          subject_key: string;
          subject_type: "user" | "ip";
          owner_id: string | null;
          ip_masked: string;
          tier: number;
          last_triggered_at: string;
        }
      | undefined;
    if (!existing) {
      return { ok: false, error: "Không tìm thấy trạng thái tạm khoá." };
    }

    const unlockedAt = new Date().toISOString();
    db.prepare(
      `UPDATE risk_cooldowns
       SET locked_until = NULL, locked_until_ms = NULL, unlocked_by = ?, unlocked_by_id = ?, unlocked_at = ?
       WHERE subject_key = ?`
    ).run(params.adminEmail, params.adminId, unlockedAt, params.subjectKey);

    db.prepare(
      `UPDATE risk_alerts
       SET unlocked_by = ?, unlocked_at = ?
       WHERE subject_key = ? AND cooldown_applied = 1 AND unlocked_at IS NULL`
    ).run(params.adminEmail, unlockedAt, params.subjectKey);

    return {
      ok: true,
      cooldown: {
        subjectKey: existing.subject_key,
        subjectType: existing.subject_type,
        ownerId: existing.owner_id,
        ipMasked: existing.ip_masked,
        tier: existing.tier,
        lockedUntil: null,
        lockedUntilMs: null,
        lastTriggeredAt: existing.last_triggered_at,
        unlockedBy: params.adminEmail,
        unlockedById: params.adminId,
        unlockedAt,
      },
    };
  });
}
