"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Lock, Search, ShieldAlert, ShieldCheck, Unlock, Users } from "lucide-react";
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

interface AdminOverviewData {
  users: AuthUser[];
  chainReport: ChainVerifyReport;
  systemLogs: AdminSystemLog[];
  stats: {
    totalUsers: number;
    totalAudit: number;
    shieldCount: number;
    ekycCount: number;
  };
}

export function AdminView() {
  const { user, isLoaded, showToast } = useAppStore();
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState("");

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

  const handlePatchUser = async (
    userId: string,
    updates: { role?: UserRole; locked?: boolean }
  ) => {
    try {
      const res = await fetch("/api/admin/overview", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, ...updates }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        showToast(body.error || "Không thể cập nhật tài khoản.", "danger");
        return;
      }
      showToast("Đã cập nhật tài khoản người dùng.", "success");
      await loadOverview();
    } catch {
      showToast("Lỗi kết nối khi cập nhật tài khoản.", "danger");
    }
  };

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    const q = userSearch.trim().toLowerCase();
    if (!q) return data.users;
    return data.users.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
    );
  }, [data, userSearch]);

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
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center border border-[var(--primary-accent)]/30 bg-[var(--primary-accent)]/12 text-[var(--primary-accent)]">
          <Users className="h-[22px] w-[22px]" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-[19px] font-bold">Quản trị hệ thống (Admin)</h1>
          <p className="text-[12.5px] text-[var(--text-secondary)]">
            Tổng quan số liệu thật, quản lý tài khoản (tìm, khoá, mở) và nhật ký ẩn danh (không xem ảnh/video của khách)
          </p>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadOverview} />}

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : data ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatTile label="Người dùng" value={data.stats.totalUsers} />
            <StatTile label="Tổng bản ghi" value={data.stats.totalAudit} />
            <StatTile label="Ảnh Shield" value={data.stats.shieldCount} />
            <StatTile label="Phiên eKYC" value={data.stats.ekycCount} />
          </div>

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
                  Trạng thái Hash-chain:{" "}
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

          {/* User management: search, lock/unlock, role */}
          <div className="paper-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3.5">
              <div className="font-bold text-[15px]">
                Danh sách người dùng ({filteredUsers.length}/{data.users.length})
              </div>
              <div className="relative w-full sm:w-64">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Tìm tên hoặc email..."
                  aria-label="Tìm người dùng theo tên hoặc email"
                  className="w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] py-1.5 pl-9 pr-3 text-[13px] text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="divide-y divide-[var(--border-subtle)]">
              {filteredUsers.map((u) => {
                const isSelf = u.id === user.id;
                return (
                  <div
                    key={u.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[14px] font-semibold">
                          {u.displayName}
                        </span>
                        {u.locked && (
                          <StatusBadge label="Đã khoá" tone="danger" compact />
                        )}
                      </div>
                      <div className="text-[12.5px] text-[var(--text-secondary)]">
                        {u.email} · Tạo lúc {formatDateTime(u.createdAt)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge
                        label={u.role === "admin" ? "Admin" : "Khách"}
                        tone={u.role === "admin" ? "info" : "neutral"}
                        compact
                      />
                      {!isSelf && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handlePatchUser(u.id, { locked: !u.locked })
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
                            onClick={() =>
                              handlePatchUser(u.id, {
                                role: u.role === "admin" ? "user" : "admin",
                              })
                            }
                            className="border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1 text-[12px] font-semibold hover:bg-[var(--surface-sunken)]"
                          >
                            {u.role === "admin" ? "Hạ xuống Khách" : "Cấp Admin"}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              {filteredUsers.length === 0 && (
                <div className="px-5 py-6 text-center text-[13px] text-[var(--text-muted)]">
                  Không tìm thấy tài khoản phù hợp.
                </div>
              )}
            </div>
          </div>

          {/* Anonymized system audit logs (no customer face images/videos) */}
          <div className="paper-card overflow-hidden">
            <div className="border-b border-[var(--border-subtle)] px-5 py-3.5">
              <div className="font-bold text-[15px]">
                Nhật ký hệ thống ẩn danh ({data.systemLogs.length})
              </div>
              <div className="text-[12px] text-[var(--text-muted)]">
                Chỉ hiển thị mã băm và trạng thái xử lý — không lưu hoặc hiển thị ảnh, video khuôn mặt của khách.
              </div>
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
                  Chưa có nhật ký hệ thống nào.
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}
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
