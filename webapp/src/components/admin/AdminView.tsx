"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  Users,
} from "lucide-react";
import { formatDateTime, truncateHash } from "@/lib/formatters";
import { type ChainVerifyReport, useAppStore } from "@/lib/store";
import {
  getAuditStatusLabel,
  getAuditTypeLabel,
  type AuditLogType,
  type AuditStatus,
  type AuthUser,
  type UserRole,
} from "@/lib/types";
import {
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  StatusBadge,
} from "@/components/ui/Primitives";

interface AdminSystemLog {
  id: string;
  seq: number | null;
  type: AuditLogType;
  status: AuditStatus;
  timestamp: string;
  hashId: string;
  title: string;
  subtitle: string;
  isSimulated: boolean;
}

interface AdminReviewRecord {
  id: string;
  caseAuditId: string;
  caseHashId: string;
  decision: "PASS" | "FAKE" | "INCONCLUSIVE";
  note: string;
  adminId: string;
  adminEmail: string;
  createdAt: string;
}

interface AdminReviewCase {
  id: string;
  seq: number | null;
  hashId: string;
  timestamp: string;
  originalVerdict: string;
  reason: string;
  isSimulated: boolean;
  layers: Record<string, { status: string; label: string }> | null;
  reviews: AdminReviewRecord[];
}

interface AdminActionRecord {
  id: string;
  seq: number;
  hashId: string;
  action: "USER_LOCK" | "USER_UNLOCK" | "USER_ROLE_CHANGE" | "CASE_REVIEW_ADDED";
  adminEmail: string;
  targetLabel: string;
  detail: string;
  createdAt: string;
}

interface ProcStat {
  count: number;
  avgMs: number;
  minMs: number;
  maxMs: number;
}

interface AdminRiskAlert {
  id: string;
  severity: "medium" | "high";
  subjectKey: string;
  subjectType: "user" | "ip";
  ownerId: string | null;
  ipMasked: string;
  deviceInfo: string;
  spoofType:
    | "printed_or_screen"
    | "face_swap"
    | "virtual_cam"
    | "challenge_mismatch"
    | "identity_mismatch"
    | "unknown";
  spoofLabel: string;
  auditId: string;
  hashId: string;
  suspectCountInWindow: number;
  cooldownApplied: boolean;
  cooldownMinutes: number | null;
  flagged: boolean;
  createdAt: string;
  unlockedBy: string | null;
  unlockedAt: string | null;
}

interface AdminRiskCooldown {
  subjectKey: string;
  subjectType: "user" | "ip";
  ipMasked: string;
  tier: number;
  lockedUntil: string | null;
  lockedUntilMs: number | null;
  lastTriggeredAt: string;
  unlockedBy: string | null;
  unlockedAt: string | null;
}

interface AdminOverviewData {
  users: AuthUser[];
  chainReport: ChainVerifyReport;
  systemLogs: AdminSystemLog[];
  riskAlerts?: AdminRiskAlert[];
  riskCooldowns?: AdminRiskCooldown[];
  aiHealth: {
    reachable: boolean;
    status: string;
    latencyMs: number | null;
    devLogEnabled: boolean;
    baseUrl: string;
    error: string | null;
    checkedAt: string;
  };
  processingStats: {
    ekyc: ProcStat | null;
    shield: ProcStat | null;
  };
  recentErrors: Array<{
    id: string;
    seq: number | null;
    type: AuditLogType;
    timestamp: string;
    title: string;
    reason: string;
    hashId: string;
  }>;
  ekycDailyStats: Array<{
    date: string;
    pass: number;
    fake: number;
    inconclusive: number;
    failed: number;
    total: number;
  }>;
  rejectionByLayer: Array<{
    layer: string;
    failCount: number;
    warnCount: number;
    sampleLabel: string;
  }>;
  reviewCases: AdminReviewCase[];
  adminActions: AdminActionRecord[];
  adminActionChainReport: {
    valid: boolean;
    totalEntries: number;
    brokenAtSeq?: number;
    checkedAt: string;
  };
  stats: {
    totalUsers: number;
    totalAudit: number;
    shieldCount: number;
    ekycCount: number;
    pendingReviewCount: number;
  };
}

type PendingUserAction = {
  user: AuthUser;
  updates: { role?: UserRole; locked?: boolean };
  label: string;
  description: string;
};

const LAYER_LABELS: Record<string, string> = {
  quality: "Chất lượng đầu vào",
  anti_spoof: "Chống giả mạo (MiniFASNet)",
  deepfake: "Phát hiện deepfake",
  challenge: "Thử thách hành động / giọng nói",
  identity: "Nhất quán khuôn mặt",
  rppg: "Tín hiệu sinh học rPPG",
  av_sync: "Đồng bộ khẩu hình",
};

const ACTION_LABELS: Record<AdminActionRecord["action"], string> = {
  USER_LOCK: "Khoá tài khoản",
  USER_UNLOCK: "Mở khoá tài khoản",
  USER_ROLE_CHANGE: "Đổi vai trò",
  CASE_REVIEW_ADDED: "Kết luận ca kiểm tra lại",
};

function decisionLabel(d: "PASS" | "FAKE" | "INCONCLUSIVE"): string {
  if (d === "PASS") return "Đạt";
  if (d === "FAKE") return "Không đạt";
  return "Cần kiểm tra lại";
}

export function AdminView() {
  const { user, isLoaded, showToast } = useAppStore();
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // User search & filters
  const [userSearch, setUserSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "user" | "admin">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "locked">("all");

  // Confirmation modal for lock/unlock/role
  const [pendingAction, setPendingAction] = useState<PendingUserAction | null>(null);
  const [submittingUserAction, setSubmittingUserAction] = useState(false);

  // Review modal for INCONCLUSIVE case
  const [reviewingCase, setReviewingCase] = useState<AdminReviewCase | null>(null);
  const [reviewDecision, setReviewDecision] = useState<"PASS" | "FAKE" | "INCONCLUSIVE">("INCONCLUSIVE");
  const [reviewNote, setReviewNote] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  // Risk alert filters
  const [alertSeverityFilter, setAlertSeverityFilter] = useState<"all" | "high" | "medium">("all");
  const [alertTypeFilter, setAlertTypeFilter] = useState<string>("all");
  const [unlockingKey, setUnlockingKey] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/overview", { cache: "no-store" });
      const body = (await res.json()) as AdminOverviewData & { error?: string };
      if (!res.ok) {
        setError(body.error || `Truy cập bị từ chối (${res.status})`);
        setData(null);
        return;
      }
      setData(body);
    } catch {
      setError("Không thể tải dữ liệu quản trị.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    if (user && user.role === "admin") {
      void loadOverview();
    } else {
      setLoading(false);
    }
  }, [isLoaded, user, loadOverview]);

  const confirmPatchUser = async () => {
    if (!pendingAction) return;
    setSubmittingUserAction(true);
    try {
      const res = await fetch("/api/admin/overview", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: pendingAction.user.id,
          ...pendingAction.updates,
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        showToast(body.error || "Không thể cập nhật tài khoản.", "danger");
        return;
      }
      showToast("Đã cập nhật và ghi nhật ký thao tác admin.", "success");
      setPendingAction(null);
      await loadOverview();
    } catch {
      showToast("Lỗi kết nối khi cập nhật tài khoản.", "danger");
    } finally {
      setSubmittingUserAction(false);
    }
  };

  const submitCaseReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingCase) return;
    if (reviewNote.trim().length < 3) {
      showToast("Ghi chú cần tối thiểu 3 ký tự.", "danger");
      return;
    }
    setSubmittingReview(true);
    try {
      const res = await fetch("/api/admin/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caseAuditId: reviewingCase.id,
          decision: reviewDecision,
          note: reviewNote.trim(),
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        showToast(body.error || "Không thể lưu kết luận.", "danger");
        return;
      }
      showToast(
        "Đã lưu kết luận mới (kết quả gốc của máy được giữ nguyên).",
        "success"
      );
      setReviewingCase(null);
      setReviewNote("");
      await loadOverview();
    } catch {
      showToast("Lỗi kết nối khi lưu kết luận.", "danger");
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleUnlockCooldown = async (subjectKey: string) => {
    setUnlockingKey(subjectKey);
    try {
      const res = await fetch("/api/admin/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subjectKey }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        showToast(body.error || "Không thể mở khoá.", "danger");
        return;
      }
      showToast("Đã mở khoá tạm thời eKYC và ghi nhật ký admin.", "success");
      await loadOverview();
    } catch {
      showToast("Lỗi kết nối khi mở khoá.", "danger");
    } finally {
      setUnlockingKey(null);
    }
  };

  const filteredAlerts = useMemo(() => {
    const list = data?.riskAlerts ?? [];
    return list.filter((a) => {
      if (alertSeverityFilter !== "all" && a.severity !== alertSeverityFilter) {
        return false;
      }
      if (alertTypeFilter !== "all" && a.spoofType !== alertTypeFilter) {
        return false;
      }
      return true;
    });
  }, [data, alertSeverityFilter, alertTypeFilter]);

  const cooldownMap = useMemo(() => {
    const map = new Map<string, AdminRiskCooldown>();
    for (const c of data?.riskCooldowns ?? []) {
      map.set(c.subjectKey, c);
    }
    return map;
  }, [data]);

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    const q = userSearch.trim().toLowerCase();
    return data.users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (statusFilter === "locked" && !u.locked) return false;
      if (statusFilter === "active" && u.locked) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
      );
    });
  }, [data, userSearch, roleFilter, statusFilter]);

  if (!isLoaded) {
    return <LoadingSkeleton rows={4} />;
  }

  if (!user || user.role !== "admin") {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <EmptyState
          icon={<ShieldAlert className="h-7 w-7 text-[var(--status-danger)]" />}
          title="403 · Không có quyền truy cập trang Quản trị"
          description="Khu vực này chỉ dành cho Quản trị viên (Admin). Tài khoản khách không được phép truy cập hoặc xem dữ liệu quản trị."
        />
        <div className="flex justify-center gap-3">
          <Link
            href={user ? "/app" : "/login"}
            className="inline-flex h-10 items-center bg-[var(--primary-accent)] px-4 text-[13.5px] font-semibold text-white hover:bg-[var(--primary-pressed)]"
          >
            {user ? "Quay về khu vực Khách" : "Đăng nhập"}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center border border-[var(--primary-accent)]/30 bg-[var(--primary-accent)]/12 text-[var(--primary-accent)]">
            <Users className="h-[22px] w-[22px]" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-[19px] font-bold">Quản trị hệ thống (Admin)</h1>
            <p className="text-[12.5px] text-[var(--text-secondary)]">
              Chỉ dùng số liệu thật · Không hiển thị ảnh, video hay khuôn mặt khách · Mọi API đều kiểm tra quyền trên máy chủ
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview()}
          disabled={loading}
          className="inline-flex h-9 items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-[12.5px] font-semibold hover:bg-[var(--surface-sunken)] disabled:opacity-50"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Làm mới</span>
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadOverview} />}

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : data ? (
        <>
          {/* Summary Stats */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <StatTile label="Người dùng" value={data.stats.totalUsers} />
            <StatTile label="Tổng bản ghi" value={data.stats.totalAudit} />
            <StatTile label="Ảnh Shield" value={data.stats.shieldCount} />
            <StatTile label="Phiên eKYC" value={data.stats.ekycCount} />
            <StatTile
              label="Chờ kiểm tra lại"
              value={data.stats.pendingReviewCount}
            />
          </div>

          {/* 1. System Health */}
          <section className="paper-card overflow-hidden" aria-labelledby="sec-health">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-3">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[var(--primary-accent)]" aria-hidden="true" />
                <h2 id="sec-health" className="text-[15px] font-bold">
                  1. Sức khỏe hệ thống
                </h2>
              </div>
              <StatusBadge
                label={data.aiHealth.reachable ? "AI TRỰC TUYẾN" : "AI NGOẠI TUYẾN"}
                tone={data.aiHealth.reachable ? "success" : "danger"}
                compact
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[12.5px]">
                <thead className="bg-[var(--surface-sunken)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="border-b border-[var(--border-subtle)] px-4 py-2 font-semibold">
                      Thành phần
                    </th>
                    <th className="border-b border-[var(--border-subtle)] px-4 py-2 font-semibold">
                      Trạng thái
                    </th>
                    <th className="border-b border-[var(--border-subtle)] px-4 py-2 font-semibold">
                      Số mẫu / TB
                    </th>
                    <th className="border-b border-[var(--border-subtle)] px-4 py-2 font-semibold">
                      Nhỏ nhất / Lớn nhất
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  <tr>
                    <td className="px-4 py-2.5 font-semibold">
                      Máy chủ AI FastAPI
                    </td>
                    <td className="px-4 py-2.5">
                      {data.aiHealth.status}
                      {data.aiHealth.devLogEnabled ? " (EKYC_DEV_LOG=true)" : ""}
                    </td>
                    <td className="font-mono-code px-4 py-2.5">
                      {data.aiHealth.latencyMs !== null
                        ? `${data.aiHealth.latencyMs} ms`
                        : "Chưa có dữ liệu"}
                    </td>
                    <td className="px-4 py-2.5 text-[var(--text-muted)]">
                      {data.aiHealth.error || `Kiểm tra lúc ${formatDateTime(data.aiHealth.checkedAt)}`}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-semibold">
                      Thời gian xử lý eKYC (thật)
                    </td>
                    <td className="px-4 py-2.5">
                      {data.processingStats.ekyc ? "Đã đo" : "Chưa có dữ liệu"}
                    </td>
                    <td className="font-mono-code px-4 py-2.5">
                      {data.processingStats.ekyc
                        ? `${data.processingStats.ekyc.count} phiên · ${data.processingStats.ekyc.avgMs} ms`
                        : "Chưa có dữ liệu"}
                    </td>
                    <td className="font-mono-code px-4 py-2.5">
                      {data.processingStats.ekyc
                        ? `${data.processingStats.ekyc.minMs} / ${data.processingStats.ekyc.maxMs} ms`
                        : "Chưa có dữ liệu"}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-semibold">
                      Thời gian xử lý Shield (thật)
                    </td>
                    <td className="px-4 py-2.5">
                      {data.processingStats.shield ? "Đã đo" : "Chưa có dữ liệu"}
                    </td>
                    <td className="font-mono-code px-4 py-2.5">
                      {data.processingStats.shield
                        ? `${data.processingStats.shield.count} ảnh · ${data.processingStats.shield.avgMs} ms`
                        : "Chưa có dữ liệu"}
                    </td>
                    <td className="font-mono-code px-4 py-2.5">
                      {data.processingStats.shield
                        ? `${data.processingStats.shield.minMs} / ${data.processingStats.shield.maxMs} ms`
                        : "Chưa có dữ liệu"}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="border-t border-[var(--border-subtle)] px-5 py-3">
              <h3 className="text-[13px] font-bold text-[var(--text-primary)] mb-2">
                Lỗi gần đây ({data.recentErrors.length})
              </h3>
              {data.recentErrors.length === 0 ? (
                <p className="text-[12.5px] text-[var(--text-muted)]">
                  Chưa có dữ liệu lỗi gần đây.
                </p>
              ) : (
                <div className="overflow-x-auto border border-[var(--border-subtle)]">
                  <table className="w-full border-collapse text-left text-[12px]">
                    <thead className="bg-[var(--surface-sunken)] text-[var(--text-secondary)]">
                      <tr>
                        <th className="border-b border-[var(--border-subtle)] px-3 py-1.5 font-semibold">
                          Thời gian
                        </th>
                        <th className="border-b border-[var(--border-subtle)] px-3 py-1.5 font-semibold">
                          Loại
                        </th>
                        <th className="border-b border-[var(--border-subtle)] px-3 py-1.5 font-semibold">
                          Lý do lỗi
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {data.recentErrors.map((err) => (
                        <tr key={err.id}>
                          <td className="whitespace-nowrap px-3 py-2 text-[var(--text-muted)]">
                            {formatDateTime(err.timestamp)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 font-semibold">
                            {getAuditTypeLabel(err.type)}
                          </td>
                          <td className="px-3 py-2 text-[var(--status-danger)]">
                            {err.reason}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>

          {/* 2. Daily eKYC Stats & Rejection Reasons by Layer */}
          <section className="paper-card overflow-hidden" aria-labelledby="sec-daily">
            <div className="border-b border-[var(--border-subtle)] px-5 py-3">
              <h2 id="sec-daily" className="text-[15px] font-bold">
                2. Thống kê eKYC theo ngày &amp; lý do từ chối theo lớp
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-0 lg:grid-cols-2 lg:divide-x divide-[var(--border-subtle)]">
              <div className="overflow-x-auto">
                <div className="border-b border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-4 py-2 text-[12px] font-bold">
                  Theo ngày
                </div>
                {data.ekycDailyStats.length === 0 ? (
                  <p className="px-4 py-5 text-[12.5px] text-[var(--text-muted)]">
                    Chưa có dữ liệu
                  </p>
                ) : (
                  <table className="w-full border-collapse text-left text-[12.5px]">
                    <thead className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                      <tr>
                        <th className="px-4 py-2 font-semibold">Ngày</th>
                        <th className="px-3 py-2 font-semibold">Đạt</th>
                        <th className="px-3 py-2 font-semibold">Không đạt</th>
                        <th className="px-3 py-2 font-semibold">Kiểm tra lại</th>
                        <th className="px-3 py-2 font-semibold">Lỗi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] font-mono-code">
                      {data.ekycDailyStats.map((row) => (
                        <tr key={row.date}>
                          <td className="px-4 py-2">{row.date}</td>
                          <td className="px-3 py-2 text-[#2C7A52]">{row.pass}</td>
                          <td className="px-3 py-2 text-[#A8261C]">{row.fake}</td>
                          <td className="px-3 py-2 text-[#8A5A12]">{row.inconclusive}</td>
                          <td className="px-3 py-2 text-[var(--text-muted)]">{row.failed}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="overflow-x-auto border-t border-[var(--border-subtle)] lg:border-t-0">
                <div className="border-b border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-4 py-2 text-[12px] font-bold">
                  Lý do từ chối / cảnh báo theo từng lớp
                </div>
                {data.rejectionByLayer.length === 0 ? (
                  <p className="px-4 py-5 text-[12.5px] text-[var(--text-muted)]">
                    Chưa có dữ liệu
                  </p>
                ) : (
                  <table className="w-full border-collapse text-left text-[12.5px]">
                    <thead className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                      <tr>
                        <th className="px-4 py-2 font-semibold">Lớp kiểm tra</th>
                        <th className="px-3 py-2 font-semibold">Không đạt</th>
                        <th className="px-3 py-2 font-semibold">Cảnh báo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {data.rejectionByLayer.map((item) => (
                        <tr key={item.layer}>
                          <td className="px-4 py-2">
                            <div className="font-semibold">
                              {LAYER_LABELS[item.layer] ?? item.layer}
                            </div>
                            {item.sampleLabel && (
                              <div className="text-[11px] text-[var(--text-muted)]">
                                {item.sampleLabel}
                              </div>
                            )}
                          </td>
                          <td className="font-mono-code px-3 py-2 text-[#A8261C]">
                            {item.failCount}
                          </td>
                          <td className="font-mono-code px-3 py-2 text-[#8A5A12]">
                            {item.warnCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </section>

          {/* 3. Cases "Cần kiểm tra lại" */}
          <section className="paper-card overflow-hidden" aria-labelledby="sec-reviews">
            <div className="border-b border-[var(--border-subtle)] px-5 py-3">
              <h2 id="sec-reviews" className="text-[15px] font-bold">
                3. Danh sách ca &ldquo;Cần kiểm tra lại&rdquo; ({data.reviewCases.length})
              </h2>
              <p className="text-[12px] text-[var(--text-muted)]">
                Admin chỉ xem mã băm và trạng thái lớp (không xem ảnh/video/khuôn mặt). Kết luận mới được lưu thành bản ghi riêng, không sửa kết quả gốc của máy.
              </p>
            </div>

            {data.reviewCases.length === 0 ? (
              <p className="px-5 py-5 text-[12.5px] text-[var(--text-muted)]">
                Chưa có dữ liệu
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[12.5px]">
                  <thead className="bg-[var(--surface-sunken)] text-[var(--text-secondary)]">
                    <tr>
                      <th className="border-b border-[var(--border-subtle)] px-4 py-2 font-semibold">
                        Ca / Mã băm
                      </th>
                      <th className="border-b border-[var(--border-subtle)] px-4 py-2 font-semibold">
                        Kết quả gốc (bất biến)
                      </th>
                      <th className="border-b border-[var(--border-subtle)] px-4 py-2 font-semibold">
                        Kết luận admin đã lưu
                      </th>
                      <th className="border-b border-[var(--border-subtle)] px-4 py-2 font-semibold">
                        Thao tác
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {data.reviewCases.map((c) => (
                      <tr key={c.id}>
                        <td className="px-4 py-3 align-top">
                          <div className="font-semibold">
                            #{c.seq ?? "—"} · {formatDateTime(c.timestamp)}
                            {c.isSimulated ? " [Mô phỏng]" : ""}
                          </div>
                          <div className="font-mono-code text-[11px] text-[var(--text-muted)]">
                            {truncateHash(c.hashId, 12, 8)}
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <StatusBadge label="Cần kiểm tra lại" tone="warning" compact />
                          <div className="mt-1 text-[11.5px] text-[var(--text-secondary)]">
                            {c.reason}
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top">
                          {c.reviews.length === 0 ? (
                            <span className="text-[12px] text-[var(--text-muted)]">
                              Chưa có kết luận admin
                            </span>
                          ) : (
                            <ul className="space-y-1.5">
                              {c.reviews.map((r) => (
                                <li
                                  key={r.id}
                                  className="border border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-2 text-[11.5px]"
                                >
                                  <div className="font-semibold">
                                    {decisionLabel(r.decision)} · {r.adminEmail}
                                  </div>
                                  <div className="text-[var(--text-secondary)]">
                                    {r.note}
                                  </div>
                                  <div className="text-[10.5px] text-[var(--text-muted)]">
                                    {formatDateTime(r.createdAt)}
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <button
                            type="button"
                            onClick={() => {
                              setReviewingCase(c);
                              setReviewDecision("INCONCLUSIVE");
                              setReviewNote("");
                            }}
                            className="whitespace-nowrap border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-[12px] font-semibold hover:bg-[var(--surface-sunken)]"
                          >
                            Ghi kết luận mới
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* 3b. Risk Alerts & Flagged Sessions */}
          <section className="paper-card overflow-hidden" aria-labelledby="sec-alerts">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3.5">
              <div>
                <h2 id="sec-alerts" className="text-[15px] font-bold">
                  Cảnh báo &amp; phiên nghi vấn giả mạo ({filteredAlerts.length})
                </h2>
                <p className="text-[12px] text-[var(--text-muted)]">
                  Tự động tạm khoá xác thực eKYC khi vượt ngưỡng (tăng dần khi tái phạm, không khoá vĩnh viễn). Chỉ lưu nội bộ, không gửi ra ngoài.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={alertSeverityFilter}
                  onChange={(e) =>
                    setAlertSeverityFilter(e.target.value as "all" | "high" | "medium")
                  }
                  aria-label="Lọc cảnh báo theo mức độ"
                  className="border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-[12.5px]"
                >
                  <option value="all">Mọi mức độ</option>
                  <option value="high">Ưu tiên cao</option>
                  <option value="medium">Trung bình</option>
                </select>
                <select
                  value={alertTypeFilter}
                  onChange={(e) => setAlertTypeFilter(e.target.value)}
                  aria-label="Lọc cảnh báo theo loại nghi vấn"
                  className="border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-[12.5px]"
                >
                  <option value="all">Mọi loại nghi vấn</option>
                  <option value="printed_or_screen">Ảnh in / màn hình</option>
                  <option value="face_swap">Ghép mặt / deepfake</option>
                  <option value="virtual_cam">Camera ảo</option>
                  <option value="challenge_mismatch">Sai thử thách</option>
                  <option value="identity_mismatch">Khác người</option>
                  <option value="unknown">Chưa phân loại</option>
                </select>
              </div>
            </div>

            {filteredAlerts.length === 0 ? (
              <p className="px-5 py-5 text-[12.5px] text-[var(--text-muted)]">
                Chưa có dữ liệu cảnh báo nghi vấn.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[12px]">
                  <thead className="bg-[var(--surface-sunken)] text-[var(--text-secondary)]">
                    <tr>
                      <th className="border-b border-[var(--border-subtle)] px-4 py-2 font-semibold">
                        Mức độ / Loại nghi vấn
                      </th>
                      <th className="border-b border-[var(--border-subtle)] px-4 py-2 font-semibold">
                        Đối tượng / IP rút gọn / Thiết bị
                      </th>
                      <th className="border-b border-[var(--border-subtle)] px-4 py-2 font-semibold">
                        Thời gian / Lần nghi ngờ
                      </th>
                      <th className="border-b border-[var(--border-subtle)] px-4 py-2 font-semibold">
                        Tạm khoá eKYC
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {filteredAlerts.map((alert) => {
                      const cd = cooldownMap.get(alert.subjectKey);
                      const isLockedNow = Boolean(
                        cd && cd.lockedUntilMs && cd.lockedUntilMs > Date.now()
                      );
                      return (
                        <tr key={alert.id}>
                          <td className="px-4 py-3 align-top">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <StatusBadge
                                label={
                                  alert.severity === "high" ? "CAO" : "TRUNG BÌNH"
                                }
                                tone={alert.severity === "high" ? "danger" : "warning"}
                                compact
                              />
                              <StatusBadge label="Nghi vấn" tone="neutral" compact />
                            </div>
                            <div className="mt-1 font-semibold">
                              {alert.spoofLabel}
                            </div>
                          </td>
                          <td className="px-4 py-3 align-top">
                            <div className="font-mono-code text-[11.5px] font-semibold">
                              {alert.subjectKey}
                            </div>
                            <div className="text-[11.5px] text-[var(--text-secondary)]">
                              IP: {alert.ipMasked}
                            </div>
                            <div className="max-w-[240px] truncate text-[11px] text-[var(--text-muted)]">
                              {alert.deviceInfo}
                            </div>
                          </td>
                          <td className="px-4 py-3 align-top">
                            <div>{formatDateTime(alert.createdAt)}</div>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              Số lần trong cửa sổ: {alert.suspectCountInWindow}
                            </div>
                          </td>
                          <td className="px-4 py-3 align-top">
                            {isLockedNow && cd?.lockedUntil ? (
                              <div className="space-y-1.5">
                                <div className="font-semibold text-[#A8261C]">
                                  Tạm khoá đến {formatDateTime(cd.lockedUntil)}
                                </div>
                                <button
                                  type="button"
                                  disabled={unlockingKey === alert.subjectKey}
                                  onClick={() =>
                                    void handleUnlockCooldown(alert.subjectKey)
                                  }
                                  className="inline-flex items-center gap-1 border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1 text-[11.5px] font-semibold hover:bg-[var(--surface-sunken)] disabled:opacity-50"
                                >
                                  <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>
                                    {unlockingKey === alert.subjectKey
                                      ? "Đang mở..."
                                      : "Mở khoá thủ công"}
                                  </span>
                                </button>
                              </div>
                            ) : alert.unlockedBy && alert.unlockedAt ? (
                              <div className="text-[11.5px] text-[#2C7A52]">
                                Đã mở khoá bởi <strong>{alert.unlockedBy}</strong>
                                <div className="text-[10.5px] text-[var(--text-muted)]">
                                  lúc {formatDateTime(alert.unlockedAt)}
                                </div>
                              </div>
                            ) : (
                              <span className="text-[11.5px] text-[var(--text-muted)]">
                                Không tạm khoá
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* 4. Users Management */}
          <section className="paper-card overflow-hidden" aria-labelledby="sec-users">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3.5">
              <h2 id="sec-users" className="font-bold text-[15px]">
                4. Người dùng ({filteredUsers.length}/{data.users.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-52">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Tìm tên hoặc email..."
                    aria-label="Tìm người dùng theo tên hoặc email"
                    className="w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] py-1.5 pl-8 pr-2.5 text-[12.5px] text-[var(--text-primary)]"
                  />
                </div>
                <select
                  value={roleFilter}
                  onChange={(e) =>
                    setRoleFilter(e.target.value as "all" | "user" | "admin")
                  }
                  aria-label="Lọc theo vai trò"
                  className="border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-[12.5px]"
                >
                  <option value="all">Mọi vai trò</option>
                  <option value="user">Khách</option>
                  <option value="admin">Admin</option>
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as "all" | "active" | "locked")
                  }
                  aria-label="Lọc theo trạng thái"
                  className="border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-[12.5px]"
                >
                  <option value="all">Mọi trạng thái</option>
                  <option value="active">Đang hoạt động</option>
                  <option value="locked">Đã khoá</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[12.5px]">
                <thead className="bg-[var(--surface-sunken)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="border-b border-[var(--border-subtle)] px-4 py-2 font-semibold">
                      Tài khoản
                    </th>
                    <th className="border-b border-[var(--border-subtle)] px-4 py-2 font-semibold">
                      Vai trò / Trạng thái
                    </th>
                    <th className="border-b border-[var(--border-subtle)] px-4 py-2 font-semibold">
                      Ngày tạo
                    </th>
                    <th className="border-b border-[var(--border-subtle)] px-4 py-2 font-semibold">
                      Thao tác
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filteredUsers.map((u) => {
                    const isSelf = u.id === user.id;
                    return (
                      <tr key={u.id}>
                        <td className="px-4 py-3">
                          <div className="font-semibold">{u.displayName}</div>
                          <div className="text-[12px] text-[var(--text-secondary)]">
                            {u.email}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge
                              label={u.role === "admin" ? "Admin" : "Khách"}
                              tone={u.role === "admin" ? "info" : "neutral"}
                              compact
                            />
                            {u.locked ? (
                              <StatusBadge label="Đã khoá" tone="danger" compact />
                            ) : (
                              <StatusBadge label="Hoạt động" tone="success" compact />
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[var(--text-muted)]">
                          {formatDateTime(u.createdAt)}
                        </td>
                        <td className="px-4 py-3">
                          {isSelf ? (
                            <span className="text-[11.5px] text-[var(--text-muted)]">
                              Tài khoản hiện tại
                            </span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingAction({
                                    user: u,
                                    updates: { locked: !u.locked },
                                    label: u.locked ? "Mở khoá tài khoản" : "Khoá tài khoản",
                                    description: u.locked
                                      ? `Bạn chắc chắn muốn mở khoá tài khoản ${u.displayName} (${u.email})?`
                                      : `Bạn chắc chắn muốn khoá tài khoản ${u.displayName} (${u.email})? Người dùng sẽ không thể đăng nhập.`,
                                  })
                                }
                                className="inline-flex items-center gap-1 border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1 text-[12px] font-semibold hover:bg-[var(--surface-sunken)]"
                              >
                                {u.locked ? (
                                  <>
                                    <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Mở khoá</span>
                                  </>
                                ) : (
                                  <>
                                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Khoá</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextRole: UserRole =
                                    u.role === "admin" ? "user" : "admin";
                                  setPendingAction({
                                    user: u,
                                    updates: { role: nextRole },
                                    label:
                                      nextRole === "admin"
                                        ? "Cấp quyền Admin"
                                        : "Hạ xuống Khách",
                                    description: `Bạn chắc chắn muốn đổi vai trò của ${u.displayName} (${u.email}) thành ${
                                      nextRole === "admin" ? "Admin" : "Khách"
                                    }?`,
                                  });
                                }}
                                className="border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1 text-[12px] font-semibold hover:bg-[var(--surface-sunken)]"
                              >
                                {u.role === "admin" ? "Hạ xuống Khách" : "Cấp Admin"}
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredUsers.length === 0 && (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-4 py-6 text-center text-[12.5px] text-[var(--text-muted)]"
                      >
                        Không tìm thấy tài khoản phù hợp.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* 5. Immutable Admin Action Log */}
          <section className="paper-card overflow-hidden" aria-labelledby="sec-admin-actions">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-3">
              <div>
                <h2 id="sec-admin-actions" className="text-[15px] font-bold">
                  5. Nhật ký thao tác admin ({data.adminActions.length})
                </h2>
                <p className="text-[12px] text-[var(--text-muted)]">
                  Bất biến (hash-chain SHA-256) — không có chức năng sửa hay xoá từ web.
                </p>
              </div>
              <StatusBadge
                label={
                  data.adminActionChainReport.valid ? "CHUỖI HỢP LỆ" : "SAI LỆCH CHUỖI"
                }
                tone={data.adminActionChainReport.valid ? "success" : "danger"}
                compact
              />
            </div>
            {data.adminActions.length === 0 ? (
              <p className="px-5 py-5 text-[12.5px] text-[var(--text-muted)]">
                Chưa có dữ liệu
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[12px]">
                  <thead className="bg-[var(--surface-sunken)] text-[var(--text-secondary)]">
                    <tr>
                      <th className="border-b border-[var(--border-subtle)] px-4 py-2 font-semibold">
                        #
                      </th>
                      <th className="border-b border-[var(--border-subtle)] px-4 py-2 font-semibold">
                        Thao tác
                      </th>
                      <th className="border-b border-[var(--border-subtle)] px-4 py-2 font-semibold">
                        Người thực hiện
                      </th>
                      <th className="border-b border-[var(--border-subtle)] px-4 py-2 font-semibold">
                        Chi tiết / Mã băm
                      </th>
                      <th className="border-b border-[var(--border-subtle)] px-4 py-2 font-semibold">
                        Thời gian
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {data.adminActions.map((act) => (
                      <tr key={act.id}>
                        <td className="font-mono-code px-4 py-2.5">{act.seq}</td>
                        <td className="whitespace-nowrap px-4 py-2.5 font-semibold">
                          {ACTION_LABELS[act.action] ?? act.action}
                        </td>
                        <td className="px-4 py-2.5">{act.adminEmail}</td>
                        <td className="px-4 py-2.5">
                          <div>{act.detail}</div>
                          <div className="font-mono-code text-[11px] text-[var(--text-muted)]">
                            {truncateHash(act.hashId, 12, 8)}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-[var(--text-muted)]">
                          {formatDateTime(act.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Hash-chain status & anonymized system logs */}
          <div className="paper-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck
                className={`h-5 w-5 ${
                  data.chainReport.valid
                    ? "text-[var(--status-success)]"
                    : "text-[var(--status-danger)]"
                }`}
              />
              <div>
                <div className="text-[14px] font-bold">
                  Trạng thái Hash-chain hệ thống:{" "}
                  {data.chainReport.valid ? "Toàn vẹn" : "Có sai lệch"}
                </div>
                <div className="text-[12px] text-[var(--text-muted)]">
                  Kiểm tra lúc {formatDateTime(data.chainReport.checkedAt)}
                </div>
              </div>
            </div>
            <StatusBadge
              label={data.chainReport.valid ? "HỢP LỆ" : "LỖI CHUỖI"}
              tone={data.chainReport.valid ? "success" : "danger"}
            />
          </div>

          <section className="paper-card overflow-hidden" aria-labelledby="sec-syslogs">
            <div className="border-b border-[var(--border-subtle)] px-5 py-3">
              <h2 id="sec-syslogs" className="font-bold text-[15px]">
                Nhật ký hệ thống ẩn danh ({data.systemLogs.length})
              </h2>
              <p className="text-[12px] text-[var(--text-muted)]">
                Chỉ hiển thị mã băm và trạng thái xử lý — không lưu hoặc hiển thị ảnh, video khuôn mặt của khách.
              </p>
            </div>
            <div className="divide-y divide-[var(--border-subtle)]">
              {data.systemLogs.slice(0, 30).map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-[12.5px]"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--text-primary)]">
                      #{log.seq ?? "—"} · {getAuditTypeLabel(log.type)} · {log.title}
                    </div>
                    <div className="font-mono-code text-[11.5px] text-[var(--text-muted)]">
                      {truncateHash(log.hashId, 12, 8)} · {formatDateTime(log.timestamp)}
                    </div>
                  </div>
                  <StatusBadge
                    label={getAuditStatusLabel(log.status)}
                    tone={
                      log.status === "pass" || log.status === "protected"
                        ? "success"
                        : log.status === "inconclusive"
                        ? "warning"
                        : "danger"
                    }
                    compact
                  />
                </div>
              ))}
              {data.systemLogs.length === 0 && (
                <div className="px-5 py-6 text-center text-[13px] text-[var(--text-muted)]">
                  Chưa có dữ liệu
                </div>
              )}
            </div>
          </section>
        </>
      ) : null}

      {/* Confirmation dialog for user lock/unlock/role */}
      {pendingAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-user-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md border border-[var(--border-strong)] bg-[var(--surface-card)] p-5 space-y-4">
            <h3 id="confirm-user-title" className="text-[16px] font-bold">
              Xác nhận: {pendingAction.label}
            </h3>
            <p className="text-[13.5px] text-[var(--text-secondary)]">
              {pendingAction.description}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={submittingUserAction}
                onClick={() => setPendingAction(null)}
                className="border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2 text-[13px] font-semibold hover:bg-[var(--surface-sunken)]"
              >
                Huỷ
              </button>
              <button
                type="button"
                disabled={submittingUserAction}
                onClick={() => void confirmPatchUser()}
                className="bg-[var(--primary-accent)] px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-[var(--primary-pressed)] disabled:opacity-50"
              >
                {submittingUserAction ? "Đang xử lý..." : "Xác nhận"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal for adding an immutable admin review record */}
      {reviewingCase && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-case-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <form
            onSubmit={submitCaseReview}
            className="w-full max-w-md border border-[var(--border-strong)] bg-[var(--surface-card)] p-5 space-y-4"
          >
            <div>
              <h3 id="review-case-title" className="text-[16px] font-bold">
                Ghi kết luận mới · Ca #{reviewingCase.seq ?? "—"}
              </h3>
              <p className="mt-1 text-[12px] text-[var(--text-muted)]">
                Kết quả gốc của máy ({reviewingCase.originalVerdict}) được giữ nguyên. Bản ghi này lưu riêng và không sửa/xoá được từ web.
              </p>
            </div>

            <div>
              <label
                htmlFor="admin-review-decision"
                className="block text-[12.5px] font-semibold"
              >
                Kết luận của admin
              </label>
              <select
                id="admin-review-decision"
                value={reviewDecision}
                onChange={(e) =>
                  setReviewDecision(
                    e.target.value as "PASS" | "FAKE" | "INCONCLUSIVE"
                  )
                }
                className="mt-1 w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-2 text-[13px]"
              >
                <option value="PASS">Đạt (PASS)</option>
                <option value="FAKE">Không đạt (FAKE)</option>
                <option value="INCONCLUSIVE">Cần kiểm tra lại (INCONCLUSIVE)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="admin-review-note"
                className="block text-[12.5px] font-semibold"
              >
                Ghi chú lý do
              </label>
              <textarea
                id="admin-review-note"
                rows={3}
                required
                minLength={3}
                maxLength={500}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="Nhập nhận xét dựa trên thông tin ẩn danh của ca..."
                className="mt-1 w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-2 text-[13px]"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={submittingReview}
                onClick={() => setReviewingCase(null)}
                className="border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2 text-[13px] font-semibold hover:bg-[var(--surface-sunken)]"
              >
                Huỷ
              </button>
              <button
                type="submit"
                disabled={submittingReview}
                className="bg-[var(--primary-accent)] px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-[var(--primary-pressed)] disabled:opacity-50"
              >
                {submittingReview ? "Đang lưu..." : "Lưu kết luận mới"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function StatTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="paper-card p-4">
      <div className="text-[12px] font-semibold text-[var(--text-muted)]">
        {label}
      </div>
      <div className="font-mono-code mt-1 text-[22px] font-bold text-[var(--text-primary)]">
        {value}
      </div>
    </div>
  );
}
