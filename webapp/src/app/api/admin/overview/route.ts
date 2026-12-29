import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-auth";
import {
  appendAdminAction,
  listAdminActions,
  listAdminReviews,
  verifyAdminActionChain,
  type AdminReviewRecord,
} from "@/lib/admin-store";
import { listAllUsers, updateUserAdmin } from "@/lib/auth";
import { listRiskOverview } from "@/lib/risk-response";
import { listServerAudit, verifyServerAuditChain } from "@/lib/server-audit";

async function probeAiBackend() {
  const baseUrl = (
    process.env.FASTAPI_BASE_URL || "http://127.0.0.1:8000"
  ).replace(/\/+$/, "");
  const startedAt = Date.now();
  const checkedAt = new Date().toISOString();
  try {
    const res = await fetch(`${baseUrl}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    const latencyMs = Date.now() - startedAt;
    if (!res.ok) {
      return {
        reachable: false,
        status: `HTTP ${res.status}`,
        latencyMs,
        devLogEnabled: false,
        baseUrl,
        error: `Máy chủ AI phản hồi lỗi HTTP ${res.status}`,
        checkedAt,
      };
    }
    const payload = (await res.json()) as {
      status?: string;
      dev_log_enabled?: boolean;
    };
    return {
      reachable: payload.status === "ok",
      status: payload.status === "ok" ? "Trực tuyến" : String(payload.status ?? "Không rõ"),
      latencyMs,
      devLogEnabled: Boolean(payload.dev_log_enabled),
      baseUrl,
      error: null,
      checkedAt,
    };
  } catch {
    return {
      reachable: false,
      status: "Ngoại tuyến",
      latencyMs: null,
      devLogEnabled: false,
      baseUrl,
      error: "Không thể kết nối tới máy chủ AI FastAPI.",
      checkedAt,
    };
  }
}

export async function GET(request: NextRequest) {
  const auth = requireAdmin(request);
  if (auth.error) return auth.error;

  const users = listAllUsers();
  const auditItems = listServerAudit();
  const chainReport = verifyServerAuditChain();
  const reviews = listAdminReviews();
  const adminActions = listAdminActions().slice(0, 100);
  const adminActionChainReport = verifyAdminActionChain();
  const { alerts: riskAlerts, cooldowns: riskCooldowns } = listRiskOverview();
  const aiHealth = await probeAiBackend();

  // Processing times measured from real audit entries
  const ekycTimes: number[] = [];
  const shieldTimes: number[] = [];
  for (const item of auditItems) {
    if (item.isSimulated) continue;
    if (
      item.type === "ekyc" &&
      typeof item.verification?.processingMs === "number"
    ) {
      ekycTimes.push(item.verification.processingMs);
    }
    if (item.type === "shield" && typeof item.shield?.processingMs === "number") {
      shieldTimes.push(item.shield.processingMs);
    }
  }

  const calcStats = (vals: number[]) => {
    if (vals.length === 0) return null;
    const sum = vals.reduce((a, b) => a + b, 0);
    return {
      count: vals.length,
      avgMs: Math.round(sum / vals.length),
      minMs: Math.min(...vals),
      maxMs: Math.max(...vals),
    };
  };

  // Recent errors from real audit records
  const recentErrors = auditItems
    .filter((i) => i.status === "failed")
    .slice(0, 15)
    .map((item) => ({
      id: item.id,
      seq: item.seq ?? null,
      type: item.type,
      timestamp: item.timestamp,
      title: item.title,
      reason: item.verification?.reason || item.subtitle,
      hashId: item.hashId,
    }));

  // Daily eKYC stats (grouped by YYYY-MM-DD)
  const dailyMap = new Map<
    string,
    {
      date: string;
      pass: number;
      fake: number;
      inconclusive: number;
      failed: number;
      total: number;
    }
  >();
  const layerRejectMap = new Map<
    string,
    { layer: string; failCount: number; warnCount: number; sampleLabel: string }
  >();

  for (const item of auditItems) {
    if (item.type !== "ekyc") continue;
    const dateKey = (item.timestamp || "").slice(0, 10) || "unknown";
    const row = dailyMap.get(dateKey) ?? {
      date: dateKey,
      pass: 0,
      fake: 0,
      inconclusive: 0,
      failed: 0,
      total: 0,
    };
    if (item.status === "pass") row.pass += 1;
    else if (item.status === "fake") row.fake += 1;
    else if (item.status === "inconclusive") row.inconclusive += 1;
    else row.failed += 1;
    row.total += 1;
    dailyMap.set(dateKey, row);

    // Aggregate rejection reasons by layer (anonymized, no user media)
    const layers = item.verification?.layers;
    if (layers && typeof layers === "object") {
      for (const [layerKey, info] of Object.entries(layers)) {
        if (!info || (info.status !== "fail" && info.status !== "warn")) continue;
        const existing = layerRejectMap.get(layerKey) ?? {
          layer: layerKey,
          failCount: 0,
          warnCount: 0,
          sampleLabel: info.label || "",
        };
        if (info.status === "fail") existing.failCount += 1;
        else existing.warnCount += 1;
        if (!existing.sampleLabel && info.label) existing.sampleLabel = info.label;
        layerRejectMap.set(layerKey, existing);
      }
    }
  }

  const ekycDailyStats = Array.from(dailyMap.values()).sort((a, b) =>
    b.date.localeCompare(a.date)
  );
  const rejectionByLayer = Array.from(layerRejectMap.values()).sort(
    (a, b) => b.failCount + b.warnCount - (a.failCount + a.warnCount)
  );

  // Cases marked "Cần kiểm tra lại" (INCONCLUSIVE) — NO images, NO videos, NO face data
  const reviewsByCaseId = new Map<string, AdminReviewRecord[]>();
  for (const r of reviews) {
    const arr = reviewsByCaseId.get(r.caseAuditId) ?? [];
    arr.push(r);
    reviewsByCaseId.set(r.caseAuditId, arr);
  }

  const reviewCases = auditItems
    .filter(
      (i) =>
        i.type === "ekyc" &&
        (i.status === "inconclusive" ||
          i.verification?.verdict === "INCONCLUSIVE")
    )
    .slice(0, 50)
    .map((item) => ({
      id: item.id,
      seq: item.seq ?? null,
      hashId: item.hashId,
      timestamp: item.timestamp,
      originalVerdict: item.verification?.verdict ?? "INCONCLUSIVE",
      reason: item.verification?.reason || item.subtitle,
      isSimulated: Boolean(item.isSimulated),
      layers: item.verification?.layers ?? null,
      reviews: reviewsByCaseId.get(item.id) ?? [],
    }));

  // Strip any media/personal image/video references: admin only sees anonymized system metadata
  const systemLogs = auditItems.slice(0, 100).map((item) => ({
    id: item.id,
    seq: item.seq ?? null,
    type: item.type,
    status: item.status,
    timestamp: item.timestamp,
    hashId: item.hashId,
    title: item.title,
    subtitle: item.subtitle,
    isSimulated: Boolean(item.isSimulated),
  }));

  return NextResponse.json({
    users,
    chainReport,
    systemLogs,
    aiHealth,
    processingStats: {
      ekyc: calcStats(ekycTimes),
      shield: calcStats(shieldTimes),
    },
    recentErrors,
    ekycDailyStats,
    rejectionByLayer,
    reviewCases,
    adminActions,
    adminActionChainReport,
    riskAlerts,
    riskCooldowns,
    stats: {
      totalUsers: users.length,
      totalAudit: auditItems.length,
      shieldCount: auditItems.filter((i) => i.type === "shield").length,
      ekycCount: auditItems.filter((i) => i.type === "ekyc").length,
      pendingReviewCount: reviewCases.filter((c) => c.reviews.length === 0).length,
    },
  });
}

const adminPatchSchema = z
  .object({
    userId: z.string().min(1),
    role: z.enum(["user", "admin"]).optional(),
    locked: z.boolean().optional(),
  })
  .refine((d) => d.role !== undefined || d.locked !== undefined, {
    message: "Cần cung cấp vai trò hoặc trạng thái khoá.",
  });

export async function PATCH(request: NextRequest) {
  const auth = requireAdmin(request);
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }

  const parsed = adminPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ." },
      { status: 400 }
    );
  }

  if (parsed.data.userId === auth.user.id) {
    if (parsed.data.role !== undefined && parsed.data.role !== "admin") {
      return NextResponse.json(
        { error: "Không thể tự hạ quyền Quản trị của chính mình." },
        { status: 400 }
      );
    }
    if (parsed.data.locked === true) {
      return NextResponse.json(
        { error: "Không thể tự khoá tài khoản của chính mình." },
        { status: 400 }
      );
    }
  }

  const updated = updateUserAdmin(parsed.data.userId, {
    role: parsed.data.role,
    locked: parsed.data.locked,
  });
  if (!updated.ok) {
    return NextResponse.json({ error: updated.error }, { status: 404 });
  }

  if (parsed.data.locked !== undefined) {
    appendAdminAction({
      action: parsed.data.locked ? "USER_LOCK" : "USER_UNLOCK",
      adminId: auth.user.id,
      adminEmail: auth.user.email,
      targetId: updated.user.id,
      targetLabel: updated.user.email,
      detail: parsed.data.locked
        ? `Khoá tài khoản ${updated.user.displayName} (${updated.user.email}).`
        : `Mở khoá tài khoản ${updated.user.displayName} (${updated.user.email}).`,
    });
  }

  if (parsed.data.role !== undefined) {
    appendAdminAction({
      action: "USER_ROLE_CHANGE",
      adminId: auth.user.id,
      adminEmail: auth.user.email,
      targetId: updated.user.id,
      targetLabel: updated.user.email,
      detail: `Đổi vai trò ${updated.user.displayName} thành ${
        parsed.data.role === "admin" ? "Admin" : "Khách"
      }.`,
    });
  }

  return NextResponse.json({ user: updated.user });
}
