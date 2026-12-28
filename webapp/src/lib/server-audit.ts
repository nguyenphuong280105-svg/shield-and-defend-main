import crypto from "crypto";
import fs from "fs";
import path from "path";
import type {
  AuditLogItem,
  AuditLogType,
  AuditStatus,
  ShieldResult,
  VerificationResult,
} from "./types";

const GENESIS_HASH = `0x${"0".repeat(64)}`;

function getDataDir(): string {
  return (
    process.env.AUDIT_DATA_DIR ||
    path.join(process.cwd(), ".data")
  );
}

function getAuditFilePath(): string {
  return path.join(getDataDir(), "audit-chain.json");
}

function getTempUploadsDir(): string {
  return path.join(getDataDir(), "uploads");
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

function readChainFromDisk(): AuditLogItem[] {
  const filePath = getAuditFilePath();
  if (!fs.existsSync(filePath)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AuditLogItem[]) : [];
  } catch {
    return [];
  }
}

function writeChainToDisk(items: AuditLogItem[]): void {
  const dir = getDataDir();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(getAuditFilePath(), JSON.stringify(items, null, 2), "utf8");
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
  const chain = readChainFromDisk();
  const latest = chain[0];
  const seq = latest ? (latest.seq ?? chain.length) + 1 : 1;
  const prevHash = latest ? latest.hashId : GENESIS_HASH;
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
  const hashId = computeEntryHash({
    seq,
    prevHash,
    type: params.type,
    status: params.status,
    timestamp,
    payloadJson,
  });

  const entry: AuditLogItem = {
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
    verification: params.verification
      ? { ...params.verification, hashId }
      : undefined,
    shield: params.shield ? { ...params.shield, hashId } : undefined,
  };

  const next = [entry, ...chain].slice(0, 500);
  writeChainToDisk(next);
  return entry;
}

export function listServerAudit(
  typeFilter?: AuditLogType | null,
  ownerFilter?: { userId: string; role: string } | null
): AuditLogItem[] {
  const chain = readChainFromDisk();
  return chain.filter((item) => {
    if (typeFilter && item.type !== typeFilter) return false;
    if (ownerFilter && ownerFilter.role !== "admin") {
      return item.ownerId === ownerFilter.userId;
    }
    return true;
  });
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
  const chainDesc = readChainFromDisk();
  const checkedAt = new Date().toISOString();

  if (chainDesc.length === 0) {
    return {
      valid: true,
      totalEntries: 0,
      latestHash: null,
      checkedAt,
    };
  }

  // Verify from oldest (genesis) to newest
  const chronological = [...chainDesc].reverse();
  let expectedPrev = GENESIS_HASH;

  for (let i = 0; i < chronological.length; i += 1) {
    const item = chronological[i];
    const seq = item.seq ?? i + 1;
    if (item.prevHash !== expectedPrev) {
      return {
        valid: false,
        totalEntries: chronological.length,
        latestHash: chainDesc[0]?.hashId ?? null,
        brokenAtSeq: seq,
        reason: `Sai lệch prev_hash tại bản ghi #${seq}.`,
        checkedAt,
      };
    }

    const recomputed = computeEntryHash({
      seq,
      prevHash: item.prevHash,
      type: item.type,
      status: item.status,
      timestamp: item.timestamp,
      payloadJson: item.payloadJson ?? "{}",
    });

    if (recomputed !== item.hashId) {
      return {
        valid: false,
        totalEntries: chronological.length,
        latestHash: chainDesc[0]?.hashId ?? null,
        brokenAtSeq: seq,
        reason: `Hash không khớp tại bản ghi #${seq} (dữ liệu có thể đã bị sửa).`,
        checkedAt,
      };
    }

    expectedPrev = item.hashId;
  }

  return {
    valid: true,
    totalEntries: chronological.length,
    latestHash: chainDesc[0]?.hashId ?? null,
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
