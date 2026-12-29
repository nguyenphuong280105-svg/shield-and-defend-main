import fs from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";

let cachedDb: DatabaseSync | null = null;
let cachedDir: string | null = null;

export function getDbDataDir(): string {
  return process.env.AUDIT_DATA_DIR || path.join(process.cwd(), ".data");
}

function getDbFilePath(dir: string): string {
  if (process.env.SQLITE_DB_PATH) {
    return process.env.SQLITE_DB_PATH;
  }
  return path.join(dir, "defend_shield.db");
}

function readLegacyJson<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  } catch {
    return null;
  }
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('user', 'admin')),
      locked INTEGER NOT NULL DEFAULT 0,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_chain (
      seq INTEGER PRIMARY KEY,
      id TEXT UNIQUE NOT NULL,
      owner_id TEXT,
      type TEXT NOT NULL,
      status TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      hash_id TEXT NOT NULL,
      prev_hash TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      is_simulated INTEGER NOT NULL DEFAULT 0,
      verification_json TEXT,
      shield_json TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_audit_owner ON audit_chain(owner_id);
    CREATE INDEX IF NOT EXISTS idx_audit_type ON audit_chain(type);

    CREATE TABLE IF NOT EXISTS admin_reviews (
      id TEXT PRIMARY KEY,
      case_audit_id TEXT NOT NULL,
      case_hash_id TEXT NOT NULL,
      decision TEXT NOT NULL CHECK(decision IN ('PASS', 'FAKE', 'INCONCLUSIVE')),
      note TEXT NOT NULL,
      admin_id TEXT NOT NULL,
      admin_email TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_reviews_case ON admin_reviews(case_audit_id);

    CREATE TABLE IF NOT EXISTS admin_actions (
      seq INTEGER PRIMARY KEY,
      id TEXT UNIQUE NOT NULL,
      prev_hash TEXT NOT NULL,
      hash_id TEXT NOT NULL,
      action TEXT NOT NULL,
      admin_id TEXT NOT NULL,
      admin_email TEXT NOT NULL,
      target_id TEXT NOT NULL,
      target_label TEXT NOT NULL,
      detail TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS risk_events (
      id TEXT PRIMARY KEY,
      audit_id TEXT NOT NULL,
      hash_id TEXT NOT NULL,
      subject_key TEXT NOT NULL,
      subject_type TEXT NOT NULL,
      owner_id TEXT,
      ip_masked TEXT NOT NULL,
      device_info TEXT NOT NULL,
      spoof_type TEXT NOT NULL,
      spoof_label TEXT NOT NULL,
      layer_scores_json TEXT NOT NULL,
      flagged INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      created_at_ms INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_risk_events_subject_time
      ON risk_events(subject_key, created_at_ms);

    CREATE TABLE IF NOT EXISTS risk_alerts (
      id TEXT PRIMARY KEY,
      severity TEXT NOT NULL,
      subject_key TEXT NOT NULL,
      subject_type TEXT NOT NULL,
      owner_id TEXT,
      ip_masked TEXT NOT NULL,
      device_info TEXT NOT NULL,
      spoof_type TEXT NOT NULL,
      spoof_label TEXT NOT NULL,
      audit_id TEXT NOT NULL,
      hash_id TEXT NOT NULL,
      suspect_count INTEGER NOT NULL,
      cooldown_applied INTEGER NOT NULL DEFAULT 0,
      cooldown_minutes INTEGER,
      layer_scores_json TEXT NOT NULL,
      flagged INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      unlocked_by TEXT,
      unlocked_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_risk_alerts_subject
      ON risk_alerts(subject_key);

    CREATE TABLE IF NOT EXISTS risk_cooldowns (
      subject_key TEXT PRIMARY KEY,
      subject_type TEXT NOT NULL,
      owner_id TEXT,
      ip_masked TEXT NOT NULL,
      tier INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      locked_until_ms INTEGER,
      last_triggered_at TEXT NOT NULL,
      unlocked_by TEXT,
      unlocked_by_id TEXT,
      unlocked_at TEXT
    );
  `);
}

function migrateLegacyJsonIfNeeded(db: DatabaseSync, dir: string): void {
  // 1. Users
  const userCount = (
    db.prepare("SELECT COUNT(*) as c FROM users").get() as { c: number }
  ).c;
  if (userCount === 0) {
    const legacyUsers = readLegacyJson<
      Array<{
        id: string;
        email: string;
        displayName: string;
        role: "user" | "admin";
        locked?: boolean;
        passwordHash: string;
        createdAt: string;
      }>
    >(path.join(dir, "users.json"));
    if (Array.isArray(legacyUsers) && legacyUsers.length > 0) {
      const ins = db.prepare(`
        INSERT OR IGNORE INTO users (id, email, display_name, role, locked, password_hash, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const u of legacyUsers) {
        ins.run(
          u.id,
          u.email,
          u.displayName,
          u.role,
          u.locked ? 1 : 0,
          u.passwordHash,
          u.createdAt
        );
      }
    }
  }

  // 2. Audit chain
  const auditCount = (
    db.prepare("SELECT COUNT(*) as c FROM audit_chain").get() as { c: number }
  ).c;
  if (auditCount === 0) {
    const legacyAudit = readLegacyJson<
      Array<{
        id: string;
        seq?: number;
        ownerId?: string | null;
        type: string;
        status: string;
        timestamp: string;
        hashId: string;
        prevHash: string;
        payloadJson?: string;
        title: string;
        subtitle: string;
        isSimulated?: boolean;
        verification?: unknown;
        shield?: unknown;
      }>
    >(path.join(dir, "audit-chain.json"));
    if (Array.isArray(legacyAudit) && legacyAudit.length > 0) {
      const chronological = [...legacyAudit].reverse();
      const ins = db.prepare(`
        INSERT OR IGNORE INTO audit_chain
        (seq, id, owner_id, type, status, timestamp, hash_id, prev_hash, payload_json, title, subtitle, is_simulated, verification_json, shield_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      chronological.forEach((item, idx) => {
        ins.run(
          item.seq ?? idx + 1,
          item.id,
          item.ownerId ?? null,
          item.type,
          item.status,
          item.timestamp,
          item.hashId,
          item.prevHash,
          item.payloadJson ?? "{}",
          item.title,
          item.subtitle,
          item.isSimulated ? 1 : 0,
          item.verification ? JSON.stringify(item.verification) : null,
          item.shield ? JSON.stringify(item.shield) : null
        );
      });
    }
  }

  // 3. Admin reviews
  const revCount = (
    db.prepare("SELECT COUNT(*) as c FROM admin_reviews").get() as { c: number }
  ).c;
  if (revCount === 0) {
    const legacyReviews = readLegacyJson<
      Array<{
        id: string;
        caseAuditId: string;
        caseHashId: string;
        decision: string;
        note: string;
        adminId: string;
        adminEmail: string;
        createdAt: string;
      }>
    >(path.join(dir, "admin-reviews.json"));
    if (Array.isArray(legacyReviews) && legacyReviews.length > 0) {
      const ins = db.prepare(`
        INSERT OR IGNORE INTO admin_reviews
        (id, case_audit_id, case_hash_id, decision, note, admin_id, admin_email, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of legacyReviews) {
        ins.run(
          r.id,
          r.caseAuditId,
          r.caseHashId,
          r.decision,
          r.note,
          r.adminId,
          r.adminEmail,
          r.createdAt
        );
      }
    }
  }

  // 4. Admin actions
  const actCount = (
    db.prepare("SELECT COUNT(*) as c FROM admin_actions").get() as { c: number }
  ).c;
  if (actCount === 0) {
    const legacyActions = readLegacyJson<
      Array<{
        id: string;
        seq: number;
        prevHash: string;
        hashId: string;
        action: string;
        adminId: string;
        adminEmail: string;
        targetId: string;
        targetLabel: string;
        detail: string;
        createdAt: string;
      }>
    >(path.join(dir, "admin-actions.json"));
    if (Array.isArray(legacyActions) && legacyActions.length > 0) {
      const ins = db.prepare(`
        INSERT OR IGNORE INTO admin_actions
        (seq, id, prev_hash, hash_id, action, admin_id, admin_email, target_id, target_label, detail, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const a of [...legacyActions].reverse()) {
        ins.run(
          a.seq,
          a.id,
          a.prevHash,
          a.hashId,
          a.action,
          a.adminId,
          a.adminEmail,
          a.targetId,
          a.targetLabel,
          a.detail,
          a.createdAt
        );
      }
    }
  }

  // 5. Risk state
  const eventCount = (
    db.prepare("SELECT COUNT(*) as c FROM risk_events").get() as { c: number }
  ).c;
  if (eventCount === 0) {
    const legacyRisk = readLegacyJson<{
      events?: Array<Record<string, unknown>>;
      alerts?: Array<Record<string, unknown>>;
      cooldowns?: Record<string, Record<string, unknown>>;
    }>(path.join(dir, "risk-state.json"));
    if (legacyRisk) {
      if (Array.isArray(legacyRisk.events)) {
        const insE = db.prepare(`
          INSERT OR IGNORE INTO risk_events
          (id, audit_id, hash_id, subject_key, subject_type, owner_id, ip_masked, device_info, spoof_type, spoof_label, layer_scores_json, flagged, created_at, created_at_ms)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const e of legacyRisk.events) {
          insE.run(
            String(e.id),
            String(e.auditId),
            String(e.hashId),
            String(e.subjectKey),
            String(e.subjectType),
            e.ownerId ? String(e.ownerId) : null,
            String(e.ipMasked),
            String(e.deviceInfo),
            String(e.spoofType),
            String(e.spoofLabel),
            JSON.stringify(e.layerScores ?? {}),
            1,
            String(e.createdAt),
            Number(e.createdAtMs ?? 0)
          );
        }
      }
      if (Array.isArray(legacyRisk.alerts)) {
        const insA = db.prepare(`
          INSERT OR IGNORE INTO risk_alerts
          (id, severity, subject_key, subject_type, owner_id, ip_masked, device_info, spoof_type, spoof_label, audit_id, hash_id, suspect_count, cooldown_applied, cooldown_minutes, layer_scores_json, flagged, created_at, unlocked_by, unlocked_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const a of legacyRisk.alerts) {
          insA.run(
            String(a.id),
            String(a.severity),
            String(a.subjectKey),
            String(a.subjectType),
            a.ownerId ? String(a.ownerId) : null,
            String(a.ipMasked),
            String(a.deviceInfo),
            String(a.spoofType),
            String(a.spoofLabel),
            String(a.auditId),
            String(a.hashId),
            Number(a.suspectCountInWindow ?? 1),
            a.cooldownApplied ? 1 : 0,
            typeof a.cooldownMinutes === "number" ? a.cooldownMinutes : null,
            JSON.stringify(a.layerScores ?? {}),
            1,
            String(a.createdAt),
            a.unlockedBy ? String(a.unlockedBy) : null,
            a.unlockedAt ? String(a.unlockedAt) : null
          );
        }
      }
      if (legacyRisk.cooldowns && typeof legacyRisk.cooldowns === "object") {
        const insC = db.prepare(`
          INSERT OR REPLACE INTO risk_cooldowns
          (subject_key, subject_type, owner_id, ip_masked, tier, locked_until, locked_until_ms, last_triggered_at, unlocked_by, unlocked_by_id, unlocked_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const c of Object.values(legacyRisk.cooldowns)) {
          insC.run(
            String(c.subjectKey),
            String(c.subjectType),
            c.ownerId ? String(c.ownerId) : null,
            String(c.ipMasked),
            Number(c.tier ?? 0),
            c.lockedUntil ? String(c.lockedUntil) : null,
            typeof c.lockedUntilMs === "number" ? c.lockedUntilMs : null,
            String(c.lastTriggeredAt ?? new Date().toISOString()),
            c.unlockedBy ? String(c.unlockedBy) : null,
            c.unlockedById ? String(c.unlockedById) : null,
            c.unlockedAt ? String(c.unlockedAt) : null
          );
        }
      }
    }
  }
}

export function getDb(): DatabaseSync {
  const dir = getDbDataDir();
  if (cachedDb && cachedDir === dir) {
    return cachedDb;
  }
  if (cachedDb) {
    try {
      cachedDb.close();
    } catch {
      // ignore
    }
    cachedDb = null;
  }
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(getDbFilePath(dir));
  initSchema(db);
  migrateLegacyJsonIfNeeded(db, dir);
  cachedDb = db;
  cachedDir = dir;
  return db;
}

export function withTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE;");
  try {
    const result = fn(db);
    db.exec("COMMIT;");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK;");
    } catch {
      // ignore
    }
    throw err;
  }
}
