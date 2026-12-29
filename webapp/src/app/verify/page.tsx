"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Search,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { formatDateTime } from "@/lib/formatters";
import { AppStoreProvider } from "@/lib/store";
import { MeMenu } from "@/components/auth/MeMenu";
import {
  getAuditStatusLabel,
  getAuditTypeLabel,
  type AuditLogType,
  type AuditStatus,
} from "@/lib/types";

interface VerifyLookupResponse {
  valid: boolean;
  totalEntries: number;
  latestHash: string | null;
  brokenAtSeq?: number;
  reason?: string;
  checkedAt: string;
  lookup?: {
    found: boolean;
    seq?: number | null;
    type?: AuditLogType;
    status?: AuditStatus;
    timestamp?: string;
    hashId: string;
    prevHash?: string | null;
    isSimulated?: boolean;
  };
}

function VerifyContent() {
  const searchParams = useSearchParams();
  const initialHash = searchParams.get("hash") || "";

  const [hashInput, setHashInput] = useState(initialHash);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<VerifyLookupResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runVerify = useCallback(async (targetHash: string) => {
    setLoading(true);
    setError(null);
    try {
      const qs = targetHash.trim()
        ? `?hash=${encodeURIComponent(targetHash.trim())}`
        : "";
      const res = await fetch(`/api/audit/verify${qs}`, { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`Lỗi máy chủ (${res.status})`);
      }
      const data = (await res.json()) as VerifyLookupResponse;
      setReport(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể kiểm tra chuỗi hash."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void runVerify(initialHash);
  }, [initialHash, runVerify]);

  return (
    <div className="min-h-screen bg-[var(--bg-paper)] text-[var(--text-primary)] px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/app"
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3.5 py-2 text-[13.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-sunken)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Về ứng dụng</span>
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-[12px] font-semibold text-[var(--text-muted)]">
              Không công khai dữ liệu cá nhân
            </span>
            <MeMenu />
          </div>
        </div>

        <div className="paper-card p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--primary-accent)]/12 text-[var(--primary-accent)]">
              <ShieldCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-[20px] font-bold">
                Kiểm tra tính toàn vẹn Hash-chain
              </h1>
              <p className="text-[13px] text-[var(--text-secondary)]">
                Đối chiếu mã hash phiên trực tiếp với chuỗi SHA-256 trên máy chủ.
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runVerify(hashInput);
            }}
            className="flex flex-col gap-2.5 sm:flex-row"
          >
            <label htmlFor="verify-hash-input" className="sr-only">
              Mã hash kiểm toán
            </label>
            <input
              id="verify-hash-input"
              type="text"
              value={hashInput}
              onChange={(e) => setHashInput(e.target.value)}
              placeholder="Nhập mã hash 0x... (để trống để kiểm tra toàn chuỗi)"
              className="font-mono-code flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 py-3 text-[13px] text-[var(--text-primary)]"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[var(--primary-accent)] px-5 text-[14px] font-semibold text-white hover:bg-[var(--primary-pressed)] disabled:opacity-60"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>{loading ? "Đang kiểm tra..." : "Kiểm tra"}</span>
            </button>
          </form>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 p-3.5 text-[13px] text-[var(--status-danger)]"
            >
              {error}
            </div>
          )}

          {report && (
            <div className="space-y-4">
              <div
                className={`flex items-start gap-3 rounded-xl border p-4 ${
                  report.valid
                    ? "border-[var(--status-success)]/40 bg-[var(--status-success)]/10 text-[var(--status-success)]"
                    : "border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 text-[var(--status-danger)]"
                }`}
              >
                {report.valid ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                ) : (
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
                )}
                <div>
                  <div className="text-[14.5px] font-bold">
                    {report.valid
                      ? `Chuỗi Hash-chain toàn vẹn (${report.totalEntries} bản ghi)`
                      : report.reason || "Phát hiện sai lệch trong chuỗi Hash-chain"}
                  </div>
                  <div className="mt-0.5 text-[12px] opacity-85">
                    Kiểm tra lúc {formatDateTime(report.checkedAt)}
                  </div>
                </div>
              </div>

              {report.lookup && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-4 space-y-2 text-[13px]">
                  {report.lookup.found ? (
                    <>
                      <div className="font-bold text-[var(--status-success)]">
                        Tìm thấy mã hash hợp lệ trong chuỗi (#{report.lookup.seq ?? "--"})
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        <div>
                          <span className="text-[var(--text-muted)]">Phân hệ: </span>
                          <strong>{getAuditTypeLabel(report.lookup.type!)}</strong>
                        </div>
                        <div>
                          <span className="text-[var(--text-muted)]">Trạng thái: </span>
                          <strong>
                            {getAuditStatusLabel(report.lookup.status!)}
                            {report.lookup.isSimulated ? " (Mô phỏng)" : ""}
                          </strong>
                        </div>
                        <div className="sm:col-span-2">
                          <span className="text-[var(--text-muted)]">Thời gian: </span>
                          <strong>{formatDateTime(report.lookup.timestamp!)}</strong>
                        </div>
                        <div className="sm:col-span-2 break-all">
                          <span className="text-[var(--text-muted)]">prev_hash: </span>
                          <code className="font-mono-code text-[11.5px]">
                            {report.lookup.prevHash || "--"}
                          </code>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="font-semibold text-[var(--status-danger)]">
                      Không tìm thấy mã hash{" "}
                      <code className="font-mono-code">{report.lookup.hashId}</code>{" "}
                      trong nhật ký máy chủ.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function VerifyPage() {
  return (
    <AppStoreProvider>
      <Suspense
        fallback={
          <div className="min-h-screen flex items-center justify-center bg-[var(--bg-paper)] text-[var(--text-secondary)]">
            Đang tải trang kiểm tra tính toàn vẹn...
          </div>
        }
      >
        <VerifyContent />
      </Suspense>
    </AppStoreProvider>
  );
}
