import crypto from "crypto";
import fs from "fs";
import path from "path";
import { getDataDir } from "./auth";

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

function getReviewsFilePath(): string {
  return path.join(getDataDir(), "admin-reviews.json");
}

function getActionsFilePath(): string {
  return path.join(getDataDir(), "admin-actions.json");
}

function readJsonArray<T>(filePath: string): T[] {
  if (!fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeJsonArray<T>(filePath: string, items: T[]): void {
  fs.mkdirSync(getDataDir(), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(items, null, 2), "utf8");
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
  return readJsonArray<AdminReviewRecord>(getReviewsFilePath());
}

/**
 * Append-only review record for an "INCONCLUSIVE" eKYC case.
 * Never mutates the original machine verdict inside audit-chain.json.
 */
export function appendAdminReview(params: {
  caseAuditId: string;
  caseHashId: string;
  decision: AdminReviewDecision;
  note: string;
  adminId: string;
  adminEmail: string;
}): AdminReviewRecord {
  const existing = listAdminReviews();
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
  writeJsonArray(getReviewsFilePath(), [record, ...existing]);
  return record;
}

export function listAdminActions(): AdminActionRecord[] {
  return readJsonArray<AdminActionRecord>(getActionsFilePath());
}

/**
 * Append-only SHA-256 hash-chained log of every admin action.
 * Immutable from web APIs (no edit/delete endpoints exist).
 */
export function appendAdminAction(params: {
  action: AdminActionType;
  adminId: string;
  adminEmail: string;
  targetId: string;
  targetLabel: string;
  detail: string;
}): AdminActionRecord {
  const existing = listAdminActions();
  const latest = existing[0];
  const seq = latest ? latest.seq + 1 : 1;
  const prevHash = latest ? latest.hashId : GENESIS_HASH;
  const createdAt = new Date().toISOString();
  const hashId = computeActionHash({
    seq,
    prevHash,
    action: params.action,
    adminId: params.adminId,
    targetId: params.targetId,
    detail: params.detail,
    createdAt,
  });

  const record: AdminActionRecord = {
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
  writeJsonArray(getActionsFilePath(), [record, ...existing]);
  return record;
}

export function verifyAdminActionChain(): {
  valid: boolean;
  totalEntries: number;
  brokenAtSeq?: number;
  checkedAt: string;
} {
  const desc = listAdminActions();
  const checkedAt = new Date().toISOString();
  if (desc.length === 0) {
    return { valid: true, totalEntries: 0, checkedAt };
  }
  const chronological = [...desc].reverse();
  let expectedPrev = GENESIS_HASH;
  for (const item of chronological) {
    if (item.prevHash !== expectedPrev) {
      return {
        valid: false,
        totalEntries: chronological.length,
        brokenAtSeq: item.seq,
        checkedAt,
      };
    }
    const recomputed = computeActionHash({
      seq: item.seq,
      prevHash: item.prevHash,
      action: item.action,
      adminId: item.adminId,
      targetId: item.targetId,
      detail: item.detail,
      createdAt: item.createdAt,
    });
    if (recomputed !== item.hashId) {
      return {
        valid: false,
        totalEntries: chronological.length,
        brokenAtSeq: item.seq,
        checkedAt,
      };
    }
    expectedPrev = item.hashId;
  }
  return { valid: true, totalEntries: chronological.length, checkedAt };
}
