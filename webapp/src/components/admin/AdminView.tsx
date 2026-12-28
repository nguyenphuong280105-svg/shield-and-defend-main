"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ShieldAlert, ShieldCheck, Users } from "lucide-react";
import { formatDateTime } from "@/lib/formatters";
import { type ChainVerifyReport, useAppStore } from "@/lib/store";
import type { AuthUser, UserRole } from "@/lib/types";
import {
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  StatusBadge,
} from "@/components/ui/Primitives";

interface AdminOverviewData {
  users: AuthUser[];
  chainReport: ChainVerifyReport;
  stats: {
    totalUsers: number;
    totalAudit: number;
    shieldCount: number;
    ekycCount: number;
  };
}

export function AdminView() {
  const { user, showToast } = useAppStore();
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/overview", { cache: "no-store" });
      const body = (await res.json()) as AdminOverviewData & { error?: string };
      if (!res.ok) {
        setError(body.error || `Lỗi truy cập (${res.status})`);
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
    void loadOverview();
  }, [loadOverview]);

  const handleRoleChange = async (userId: string, role: UserRole) => {
    try {
      const res = await fetch("/api/admin/overview", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, role }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        showToast(body.error || "Không thể đổi vai trò.", "danger");
        return;
      }
      showToast("Đã cập nhật phân quyền người dùng.", "success");
      await loadOverview();
    } catch {
      showToast("Lỗi kết nối khi cập nhật phân quyền.", "danger");
    }
  };

  if (!user || user.role !== "admin") {
    return (
      <EmptyState
        icon={<ShieldAlert className="h-7 w-7 text-[var(--status-danger)]" />}
        title="Không có quyền truy cập trang Quản trị"
        description="Khu vực này yêu cầu đăng nhập với vai trò Quản trị viên (Admin)."
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-[13px] border border-[var(--primary-accent)]/30 bg-[var(--primary-accent)]/12 text-[var(--primary-accent)]">
          <Users className="h-[22px] w-[22px]" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-[19px] font-bold">Quản trị hệ thống (RBAC)</h1>
          <p className="text-[12.5px] text-[var(--text-secondary)]">
            Quản lý người dùng, phân quyền vai trò và giám sát toàn vẹn hash-chain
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

          <div className="paper-card p-4 flex items-center justify-between gap-3">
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

          <div className="paper-card overflow-hidden">
            <div className="border-b border-[var(--border-subtle)] px-5 py-3.5 font-bold text-[15px]">
              Danh sách tài khoản ({data.users.length})
            </div>
            <div className="divide-y divide-[var(--border-subtle)]">
              {data.users.map((u) => (
                <div
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div>
                    <div className="text-[14px] font-semibold">
                      {u.displayName}
                    </div>
                    <div className="text-[12.5px] text-[var(--text-secondary)]">
                      {u.email}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      label={u.role === "admin" ? "Admin" : "User"}
                      tone={u.role === "admin" ? "info" : "neutral"}
                      compact
                    />
                    <select
                      aria-label={`Vai trò của ${u.email}`}
                      value={u.role}
                      disabled={u.id === user.id}
                      onChange={(e) =>
                        void handleRoleChange(
                          u.id,
                          e.target.value as UserRole
                        )
                      }
                      className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-[12.5px] font-semibold disabled:opacity-50"
                    >
                      <option value="user">User</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                </div>
              ))}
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
      <div className="text-[12px] text-[var(--text-muted)]">{label}</div>
      <div className="font-mono-code mt-1 text-[22px] font-bold text-[var(--text-primary)]">
        {value}
      </div>
    </div>
  );
}
