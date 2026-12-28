"use client";

import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  Download,
  Eraser,
  History,
  Link2,
  Lock,
  Search,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { formatDateTime, truncateHash } from "@/lib/formatters";
import { type ChainVerifyReport, useAppStore } from "@/lib/store";
import {
  getAuditStatusLabel,
  getAuditTypeLabel,
  type AuditLogItem,
  type ShieldResult,
  type VerificationResult,
} from "@/lib/types";
import { AuditTile } from "@/components/audit/AuditTile";
import {
  EmptyState,
  LoadingSkeleton,
  StatusBadge,
} from "@/components/ui/Primitives";

type FilterKind = "all" | "ekyc" | "shield";

function escapeCsv(val: string | number | boolean | null | undefined): string {
  const s = val == null ? "" : String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function AuditLogView({
  onSelectResult,
}: {
  onSelectResult: (payload: {
    verification?: VerificationResult;
    shield?: ShieldResult;
  }) => void;
}) {
  const { isLoaded, items, verifyAuditChain, deletePrivacyData, showToast } =
    useAppStore();
  const [filter, setFilter] = useState<FilterKind>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifyReport, setVerifyReport] = useState<ChainVerifyReport | null>(
    null
  );
  const [purgeDialogOpen, setPurgeDialogOpen] = useState(false);
  const [purging, setPurging] = useState(false);

  const ekycCount = items.filter((i) => i.type === "ekyc").length;
  const shieldCount = items.filter((i) => i.type === "shield").length;

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const fromMs = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : null;
    const toMs = toDate ? new Date(`${toDate}T23:59:59.999`).getTime() : null;

    return items.filter((item) => {
      if (filter !== "all" && item.type !== filter) return false;
      if (q) {
        const hay = `${item.title} ${item.subtitle} ${item.hashId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (fromMs !== null || toMs !== null) {
        const ts = new Date(item.timestamp).getTime();
        if (Number.isNaN(ts)) return false;
        if (fromMs !== null && ts < fromMs) return false;
        if (toMs !== null && ts > toMs) return false;
      }
      return true;
    });
  }, [items, filter, searchQuery, fromDate, toDate]);

  const latestHash =
    items.length === 0 ? "—" : truncateHash(items[0].hashId, 10, 6);

  const handleOpenItem = (item: AuditLogItem) => {
    if (item.verification) {
      onSelectResult({ verification: item.verification });
    } else if (item.shield) {
      onSelectResult({ shield: item.shield });
    }
  };

  const handleVerifyChain = async () => {
    if (verifying) return;
    setVerifying(true);
    try {
      const report = await verifyAuditChain();
      setVerifyReport(report);
      if (report.valid) {
        showToast(
          `Chuỗi hash-chain toàn vẹn (${report.totalEntries} bản ghi).`,
          "success"
        );
      } else {
        showToast(report.reason || "Phát hiện sai lệch chuỗi hash!", "danger");
      }
    } catch {
      showToast("Không thể kiểm tra chuỗi hash-chain.", "danger");
    } finally {
      setVerifying(false);
    }
  };

  const handleExportCsv = () => {
    if (filteredItems.length === 0) {
      showToast("Không có dữ liệu phù hợp để xuất CSV.", "warning");
      return;
    }

    const header = [
      "seq",
      "type",
      "status",
      "timestamp",
      "hash_id",
      "prev_hash",
      "is_simulated",
      "title",
      "subtitle",
    ].join(",");

    const rows = filteredItems.map((item) =>
      [
        escapeCsv(item.seq ?? ""),
        escapeCsv(getAuditTypeLabel(item.type)),
        escapeCsv(getAuditStatusLabel(item.status)),
        escapeCsv(item.timestamp),
        escapeCsv(item.hashId),
        escapeCsv(item.prevHash ?? ""),
        escapeCsv(Boolean(item.isSimulated)),
        escapeCsv(item.title),
        escapeCsv(item.subtitle),
      ].join(",")
    );

    const csvContent = "\uFEFF" + [header, ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `defend_shield_audit_${Date.now()}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast(`Đã xuất ${filteredItems.length} bản ghi ra tệp CSV.`, "success");
  };

  const handlePurgeMedia = async () => {
    setPurging(true);
    const res = await deletePrivacyData();
    setPurging(false);
    setPurgeDialogOpen(false);
    showToast(res.message, res.ok ? "success" : "danger");
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] border border-[var(--status-success)]/30 bg-[var(--status-success)]/12 text-[var(--status-success)]">
            <History className="h-[22px] w-[22px]" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-[19px] font-bold text-[var(--text-primary)]">
              Lịch sử kiểm toán
            </h1>
            <p className="text-[12.5px] text-[var(--text-secondary)]">
              Hash-chain chỉ ghi từ máy chủ · Tìm kiếm, lọc ngày &amp; xuất CSV
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={verifying}
            onClick={handleVerifyChain}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--primary-accent)]/35 bg-[var(--surface-card)] px-3.5 text-[13px] font-semibold text-[var(--primary-accent)] transition-colors hover:bg-[var(--primary-accent)]/10 disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>{verifying ? "Đang kiểm tra..." : "Kiểm tra chuỗi"}</span>
          </button>

          <button
            type="button"
            disabled={!isLoaded || filteredItems.length === 0}
            onClick={handleExportCsv}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-card)] px-3.5 text-[13px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-sunken)] disabled:opacity-45"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Xuất CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setPurgeDialogOpen(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-card)] px-3.5 text-[13px] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-sunken)] hover:text-[var(--text-primary)]"
          >
            <Eraser className="h-4 w-4" aria-hidden="true" />
            <span>Xoá dữ liệu tạm</span>
          </button>
        </div>
      </div>

      {/* Chain Verification Banner */}
      {verifyReport && (
        <div
          role="status"
          className={`flex items-start gap-3 rounded-xl border p-3.5 text-[13px] ${
            verifyReport.valid
              ? "border-[var(--status-success)]/40 bg-[var(--status-success)]/10 text-[var(--status-success)]"
              : "border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 text-[var(--status-danger)]"
          }`}
        >
          {verifyReport.valid ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <div className="flex-1">
            <div className="font-semibold">
              {verifyReport.valid
                ? `Chuỗi hash-chain hợp lệ (${verifyReport.totalEntries} bản ghi)`
                : verifyReport.reason || "Chuỗi hash-chain bị sai lệch"}
            </div>
            <div className="mt-0.5 text-[11.5px] opacity-85">
              Kiểm tra lúc {formatDateTime(verifyReport.checkedAt)}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
        {/* Integrity Card + Search/Date Filters */}
        <div className="space-y-4 lg:col-span-4">
          <div className="hero-paper-card p-4 space-y-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-[var(--status-success)]/12 text-[var(--status-success)]">
                <Link2 className="h-[18px] w-[18px]" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[14.5px] font-bold text-[var(--text-primary)]">
                  Dấu vết kiểm toán
                </div>
                <div className="text-[12px] text-[var(--text-secondary)]">
                  Nối chuỗi SHA-256 trên máy chủ.
                </div>
              </div>
              <StatusBadge
                label="Chỉ đọc"
                tone="success"
                compact
                icon={<Lock className="h-3 w-3" />}
              />
            </div>

            <div className="flex items-center gap-5 pt-1">
              <div>
                <div className="text-[11.5px] text-[var(--text-muted)]">
                  Bản ghi
                </div>
                <div className="font-mono-code mt-0.5 text-[14px] font-bold text-[var(--status-success)]">
                  {isLoaded ? items.length : "--"}
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11.5px] text-[var(--text-muted)]">
                  Hash mới nhất
                </div>
                <div className="font-mono-code mt-0.5 truncate text-[12px] text-[var(--text-secondary)]">
                  {isLoaded ? latestHash : "—"}
                </div>
              </div>
            </div>
          </div>

          {/* Search & Date Filter Card */}
          <div className="paper-card p-4 space-y-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Tìm kiếm theo tiêu đề hoặc mã hash"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm theo mã hash, tiêu đề..."
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] py-2.5 pr-3 pl-9 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="audit-from-date"
                  className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]"
                >
                  Từ ngày
                </label>
                <input
                  id="audit-from-date"
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-2 text-[12px] text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label
                  htmlFor="audit-to-date"
                  className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]"
                >
                  Đến ngày
                </label>
                <input
                  id="audit-to-date"
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-2 text-[12px] text-[var(--text-primary)]"
                />
              </div>
            </div>

            {(searchQuery || fromDate || toDate) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setFromDate("");
                  setToDate("");
                }}
                className="text-[12px] font-semibold text-[var(--primary-accent)] hover:underline"
              >
                Xoá bộ lọc tìm kiếm / ngày
              </button>
            )}
          </div>

          {/* Filter Pills */}
          <div
            className="flex flex-wrap gap-2"
            role="tablist"
            aria-label="Bộ lọc loại lịch sử"
          >
            <FilterPill
              label="Tất cả"
              count={items.length}
              selected={filter === "all"}
              onClick={() => setFilter("all")}
            />
            <FilterPill
              label="Danh tính"
              count={ekycCount}
              selected={filter === "ekyc"}
              onClick={() => setFilter("ekyc")}
            />
            <FilterPill
              label="Bảo vệ ảnh"
              count={shieldCount}
              selected={filter === "shield"}
              onClick={() => setFilter("shield")}
            />
          </div>
        </div>

        {/* Records List */}
        <div className="lg:col-span-8">
          {!isLoaded ? (
            <LoadingSkeleton rows={4} />
          ) : filteredItems.length === 0 ? (
            <EmptyState
              icon={<History className="h-7 w-7" aria-hidden="true" />}
              title="Chưa có bản ghi phù hợp"
              description={
                items.length === 0
                  ? "Hoàn tất một phiên Shield hoặc eKYC để máy chủ ghi nhật ký kiểm toán."
                  : "Không có bản ghi nào khớp với từ khoá hoặc khoảng ngày đã chọn."
              }
            />
          ) : (
            <div className="paper-card divide-y divide-[var(--border-subtle)] px-3 py-1">
              {filteredItems.map((item) => (
                <AuditTile
                  key={item.id}
                  item={item}
                  onClick={() => handleOpenItem(item)}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Purge User Media Modal */}
      {purgeDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1317]/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="purge-media-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPurgeDialogOpen(false);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-2xl">
            <h2
              id="purge-media-title"
              className="text-[18px] font-bold text-[var(--text-primary)]"
            >
              Xoá dữ liệu ảnh/video tạm?
            </h2>
            <p className="mt-2 text-[14px] leading-relaxed text-[var(--text-secondary)]">
              Xoá toàn bộ ảnh xem trước trong bộ nhớ trình duyệt và tệp media tạm
              trên máy chủ. Chuỗi hash-chain kiểm toán (chỉ gồm mã băm ẩn danh)
              được giữ nguyên để bảo toàn tính chống giả mạo.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={purging}
                onClick={() => setPurgeDialogOpen(false)}
                className="rounded-xl px-4 py-2.5 text-[14px] font-semibold text-[var(--primary-accent)] hover:bg-[var(--primary-accent)]/10"
              >
                Huỷ
              </button>
              <button
                type="button"
                disabled={purging}
                onClick={handlePurgeMedia}
                className="rounded-xl bg-[var(--status-danger)] px-4 py-2.5 text-[14px] font-semibold text-white hover:opacity-90 disabled:opacity-60"
              >
                {purging ? "Đang xoá..." : "Xoá dữ liệu"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FilterPill({
  label,
  count,
  selected,
  onClick,
}: {
  label: string;
  count: number;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[12.5px] font-semibold transition-colors ${
        selected
          ? "border-[var(--primary-accent)]/55 bg-[var(--primary-accent)]/16 text-[var(--primary-accent)]"
          : "border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
      }`}
    >
      <span>{label}</span>
      <span
        className={`font-mono-code rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
          selected
            ? "bg-[var(--primary-accent)]/20 text-[var(--primary-accent)]"
            : "bg-[var(--surface-sunken)] text-[var(--text-muted)]"
        }`}
      >
        {count}
      </span>
    </button>
  );
}
