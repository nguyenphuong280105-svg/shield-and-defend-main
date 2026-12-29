import crypto from "crypto";
import fs from "fs";
import path from "path";
import { getDb, getDbDataDir, withTransaction } from "./db";
import type {
  AuditLogItem,
  AuditLogType,
  AuditStatus,
  ShieldResult,
  VerificationResult,
} from "./types";

const GENESIS_HASH = `0x${"0".repeat(64)}`;

interface AuditRow {
  seq: number;
  id: string;
  owner_id: string | null;
  type: AuditLogType;
  status: AuditStatus;
  timestamp: string;
  hash_id: string;
  prev_hash: string;
  payload_json: string;
  title: string;
  subtitle: string;
  is_simulated: number;
  verification_json: string | null;
  shield_json: string | null;
}

function getTempUploadsDir(): string {
  return path.join(getDbDataDir(), "uploads");
}

function computeEntryHash(input: {
  seq: number;
  prevHash: string;
  type: AuditLogType;
  status: AuditStatus;
  timestamp: string;
  payloadJson: string;
}): string {
  const raw = `${input.seq}|${input.prevHash}|${input.type}|${input.status}|${input.timestamp}|${input.payloadJson}`;
  return `0x${crypto.createHash("sha256").update(raw).digest("hex")}`;
}

function rowToItem(r: AuditRow): AuditLogItem {
  return {
    id: r.id,
    seq: r.seq,
    ownerId: r.owner_id,
    type: r.type,
    status: r.status,
    timestamp: r.timestamp,
    hashId: r.hash_id,
    prevHash: r.prev_hash,
    payloadJson: r.payload_json,
    title: r.title,
    subtitle: r.subtitle,
    isSimulated: Boolean(r.is_simulated),
    verification: r.verification_json
      ? (JSON.parse(r.verification_json) as VerificationResult)
      : undefined,
    shield: r.shield_json
      ? (JSON.parse(r.shield_json) as ShieldResult)
      : undefined,
  };
}

export function appendServerAudit(params: {
  ownerId?: string | null;
  type: AuditLogType;
  status: AuditStatus;
  title: string;
  subtitle: string;
  timestamp?: string;
  verification?: VerificationResult;
  shield?: ShieldResult;
  isSimulated?: boolean;
}): AuditLogItem {
  const timestamp = params.timestamp || new Date().toISOString();
  const payloadForHash = params.verification
    ? {
        verdict: params.verification.verdict,
        rppgScore: params.verification.rppgScore,
        avSyncScore: params.verification.avSyncScore,
        isVirtualCam: params.verification.isVirtualCam,
        challengeCode: params.verification.challengeCode,
        isSimulated: Boolean(params.isSimulated),
      }
    : params.shield
    ? {
        epsilon: params.shield.epsilon,
        method: params.shield.method ?? "FGSM",
        psnr: params.shield.psnr,
        ssim: params.shield.ssim,
        evasionScore: params.shield.evasionScore,
        isSimulated: Boolean(params.isSimulated),
      }
    : { title: params.title, isSimulated: Boolean(params.isSimulated) };

  const payloadJson = JSON.stringify(payloadForHash);

  return withTransaction((db) => {
    const latest = db
      .prepare("SELECT seq, hash_id FROM audit_chain ORDER BY seq DESC LIMIT 1")
      .get() as { seq: number; hash_id: string } | undefined;

    const seq = latest ? latest.seq + 1 : 1;
    const prevHash = latest ? latest.hash_id : GENESIS_HASH;
    const hashId = computeEntryHash({
      seq,
      prevHash,
      type: params.type,
      status: params.status,
      timestamp,
      payloadJson,
    });

    const verification = params.verification
      ? { ...params.verification, hashId }
      : undefined;
    const shield = params.shield ? { ...params.shield, hashId } : undefined;

    db.prepare(
      `INSERT INTO audit_chain
       (seq, id, owner_id, type, status, timestamp, hash_id, prev_hash, payload_json, title, subtitle, is_simulated, verification_json, shield_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      seq,
      hashId,
      params.ownerId ?? null,
      params.type,
      params.status,
      timestamp,
      hashId,
      prevHash,
      payloadJson,
      params.title,
      params.subtitle,
      params.isSimulated ? 1 : 0,
      verification ? JSON.stringify(verification) : null,
      shield ? JSON.stringify(shield) : null
    );

    return {
      id: hashId,
      seq,
      ownerId: params.ownerId ?? null,
      type: params.type,
      status: params.status,
      timestamp,
      hashId,
      prevHash,
      payloadJson,
      title: params.title,
      subtitle: params.subtitle,
      isSimulated: Boolean(params.isSimulated),
      verification,
      shield,
    };
  });
}

export function listServerAudit(
  typeFilter?: AuditLogType | null,
  ownerFilter?: { userId: string; role: string } | null
): AuditLogItem[] {
  const db = getDb();
  const clauses: string[] = [];
  const params: Array<string> = [];

  if (typeFilter) {
    clauses.push("type = ?");
    params.push(typeFilter);
  }
  if (ownerFilter && ownerFilter.role !== "admin") {
    clauses.push("owner_id = ?");
    params.push(ownerFilter.userId);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = db
    .prepare(`SELECT * FROM audit_chain ${where} ORDER BY seq DESC LIMIT 500`)
    .all(...params) as unknown as AuditRow[];
  return rows.map(rowToItem);
}

export interface ChainVerifyReport {
  valid: boolean;
  totalEntries: number;
  latestHash: string | null;
  brokenAtSeq?: number;
  reason?: string;
  checkedAt: string;
}

export function verifyServerAuditChain(): ChainVerifyReport {
  const db = getDb();
  const chronological = db
    .prepare("SELECT * FROM audit_chain ORDER BY seq ASC")
    .all() as unknown as AuditRow[];
  const checkedAt = new Date().toISOString();

  if (chronological.length === 0) {
    return {
      valid: true,
      totalEntries: 0,
      latestHash: null,
      checkedAt,
    };
  }

  let expectedPrev = GENESIS_HASH;
  for (let i = 0; i < chronological.length; i += 1) {
    const item = chronological[i];
    if (item.prev_hash !== expectedPrev) {
      return {
        valid: false,
        totalEntries: chronological.length,
        latestHash: chronological[chronological.length - 1]?.hash_id ?? null,
        brokenAtSeq: item.seq,
        reason: `Sai lệch prev_hash tại bản ghi #${item.seq}.`,
        checkedAt,
      };
    }

    const recomputed = computeEntryHash({
      seq: item.seq,
      prevHash: item.prev_hash,
      type: item.type,
      status: item.status,
      timestamp: item.timestamp,
      payloadJson: item.payload_json ?? "{}",
    });

    if (recomputed !== item.hash_id) {
      return {
        valid: false,
        totalEntries: chronological.length,
        latestHash: chronological[chronological.length - 1]?.hash_id ?? null,
        brokenAtSeq: item.seq,
        reason: `Hash không khớp tại bản ghi #${item.seq} (dữ liệu có thể đã bị sửa).`,
        checkedAt,
      };
    }

    expectedPrev = item.hash_id;
  }

  return {
    valid: true,
    totalEntries: chronological.length,
    latestHash: chronological[chronological.length - 1]?.hash_id ?? null,
    checkedAt,
  };
}

export function purgeTemporaryMedia(): { deletedFiles: number } {
  const uploadsDir = getTempUploadsDir();
  if (!fs.existsSync(uploadsDir)) {
    return { deletedFiles: 0 };
  }
  const files = fs.readdirSync(uploadsDir);
  let deleted = 0;
  for (const name of files) {
    const full = path.join(uploadsDir, name);
    try {
      if (fs.statSync(full).isFile()) {
        fs.unlinkSync(full);
        deleted += 1;
      }
    } catch {
      // ignore
    }
  }
  return { deletedFiles: deleted };
}
