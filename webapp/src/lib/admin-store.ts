import crypto from "crypto";
import { getDb, withTransaction } from "./db";

const GENESIS_HASH = `0x${"0".repeat(64)}`;

export type AdminReviewDecision = "PASS" | "FAKE" | "INCONCLUSIVE";

export interface AdminReviewRecord {
  id: string;
  caseAuditId: string;
  caseHashId: string;
  decision: AdminReviewDecision;
  note: string;
  adminId: string;
  adminEmail: string;
  createdAt: string;
}

export type AdminActionType =
  | "USER_LOCK"
  | "USER_UNLOCK"
  | "USER_ROLE_CHANGE"
  | "CASE_REVIEW_ADDED";

export interface AdminActionRecord {
  id: string;
  seq: number;
  prevHash: string;
  hashId: string;
  action: AdminActionType;
  adminId: string;
  adminEmail: string;
  targetId: string;
  targetLabel: string;
  detail: string;
  createdAt: string;
}

function computeActionHash(input: {
  seq: number;
  prevHash: string;
  action: AdminActionType;
  adminId: string;
  targetId: string;
  detail: string;
  createdAt: string;
}): string {
  const raw = `${input.seq}|${input.prevHash}|${input.action}|${input.adminId}|${input.targetId}|${input.detail}|${input.createdAt}`;
  return `0x${crypto.createHash("sha256").update(raw).digest("hex")}`;
}

export function listAdminReviews(): AdminReviewRecord[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM admin_reviews ORDER BY created_at DESC LIMIT 500")
    .all() as unknown as Array<{
    id: string;
    case_audit_id: string;
    case_hash_id: string;
    decision: AdminReviewDecision;
    note: string;
    admin_id: string;
    admin_email: string;
    created_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    caseAuditId: r.case_audit_id,
    caseHashId: r.case_hash_id,
    decision: r.decision,
    note: r.note,
    adminId: r.admin_id,
    adminEmail: r.admin_email,
    createdAt: r.created_at,
  }));
}

export function appendAdminReview(params: {
  caseAuditId: string;
  caseHashId: string;
  decision: AdminReviewDecision;
  note: string;
  adminId: string;
  adminEmail: string;
}): AdminReviewRecord {
  const db = getDb();
  const record: AdminReviewRecord = {
    id: crypto.randomUUID(),
    caseAuditId: params.caseAuditId,
    caseHashId: params.caseHashId,
    decision: params.decision,
    note: params.note.trim(),
    adminId: params.adminId,
    adminEmail: params.adminEmail,
    createdAt: new Date().toISOString(),
  };
  db.prepare(
    `INSERT INTO admin_reviews
     (id, case_audit_id, case_hash_id, decision, note, admin_id, admin_email, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    record.id,
    record.caseAuditId,
    record.caseHashId,
    record.decision,
    record.note,
    record.adminId,
    record.adminEmail,
    record.createdAt
  );
  return record;
}

export function listAdminActions(): AdminActionRecord[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM admin_actions ORDER BY seq DESC LIMIT 500")
    .all() as unknown as Array<{
    seq: number;
    id: string;
    prev_hash: string;
    hash_id: string;
    action: AdminActionType;
    admin_id: string;
    admin_email: string;
    target_id: string;
    target_label: string;
    detail: string;
    created_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    seq: r.seq,
    prevHash: r.prev_hash,
    hashId: r.hash_id,
    action: r.action,
    adminId: r.admin_id,
    adminEmail: r.admin_email,
    targetId: r.target_id,
    targetLabel: r.target_label,
    detail: r.detail,
    createdAt: r.created_at,
  }));
}

export function appendAdminAction(params: {
  action: AdminActionType;
  adminId: string;
  adminEmail: string;
  targetId: string;
  targetLabel: string;
  detail: string;
}): AdminActionRecord {
  const createdAt = new Date().toISOString();
  return withTransaction((db) => {
    const latest = db
      .prepare("SELECT seq, hash_id FROM admin_actions ORDER BY seq DESC LIMIT 1")
      .get() as { seq: number; hash_id: string } | undefined;

    const seq = latest ? latest.seq + 1 : 1;
    const prevHash = latest ? latest.hash_id : GENESIS_HASH;
    const hashId = computeActionHash({
      seq,
      prevHash,
      action: params.action,
      adminId: params.adminId,
      targetId: params.targetId,
      detail: params.detail,
      createdAt,
    });

    db.prepare(
      `INSERT INTO admin_actions
       (seq, id, prev_hash, hash_id, action, admin_id, admin_email, target_id, target_label, detail, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      seq,
      hashId,
      prevHash,
      hashId,
      params.action,
      params.adminId,
      params.adminEmail,
      params.targetId,
      params.targetLabel,
      params.detail,
      createdAt
    );

    return {
      id: hashId,
      seq,
      prevHash,
      hashId,
      action: params.action,
      adminId: params.adminId,
      adminEmail: params.adminEmail,
      targetId: params.targetId,
      targetLabel: params.targetLabel,
      detail: params.detail,
      createdAt,
    };
  });
}

export function verifyAdminActionChain(): {
  valid: boolean;
  totalEntries: number;
  brokenAtSeq?: number;
  checkedAt: string;
} {
  const db = getDb();
  const chronological = db
    .prepare("SELECT * FROM admin_actions ORDER BY seq ASC")
    .all() as unknown as Array<{
    seq: number;
    prev_hash: string;
    hash_id: string;
    action: AdminActionType;
    admin_id: string;
    target_id: string;
    detail: string;
    created_at: string;
  }>;
  const checkedAt = new Date().toISOString();
  if (chronological.length === 0) {
    return { valid: true, totalEntries: 0, checkedAt };
  }
  let expectedPrev = GENESIS_HASH;
  for (const item of chronological) {
    if (item.prev_hash !== expectedPrev) {
      return {
        valid: false,
        totalEntries: chronological.length,
        brokenAtSeq: item.seq,
        checkedAt,
      };
    }
    const recomputed = computeActionHash({
      seq: item.seq,
      prevHash: item.prev_hash,
      action: item.action,
      adminId: item.admin_id,
      targetId: item.target_id,
      detail: item.detail,
      createdAt: item.created_at,
    });
    if (recomputed !== item.hash_id) {
      return {
        valid: false,
        totalEntries: chronological.length,
        brokenAtSeq: item.seq,
        checkedAt,
      };
    }
    expectedPrev = item.hash_id;
  }
  return { valid: true, totalEntries: chronological.length, checkedAt };
}
