"use client";

import React from "react";
import {
  ArrowRight,
  CheckCircle2,
  Info,
  ScanFace,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { formatRelativeTime } from "@/lib/formatters";
import { useAppStore } from "@/lib/store";
import { getVerdictLabel, type TabId } from "@/lib/types";
import { AuditTile } from "@/components/audit/AuditTile";
import {
  ActivityTimelineChart,
  VerdictDistributionChart,
} from "@/components/ui/Charts";
import {
  EmptyState,
  LoadingSkeleton,
  SectionTitle,
  StatusBadge,
} from "@/components/ui/Primitives";

export function HomeView({
  onNavigate,
}: {
  onNavigate: (tab: TabId) => void;
}) {
  const {
    isLoaded,
    items,
    protectedCount,
    verifiedCount,
    latestVerification,
    recentItems,
  } = useAppStore();

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Hero Status Card */}
        <section className="lg:col-span-7" aria-label="Trạng thái bảo vệ hệ thống">
          <div
            role="button"
            tabIndex={0}
            onClick={() => onNavigate("audit")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onNavigate("audit");
              }
            }}
            className="hero-paper-card block w-full cursor-pointer p-5 text-left transition-all hover:border-[#175A6B]/45 hover:shadow-md sm:p-6"
          >
            <div className="flex items-center justify-between gap-3">
              <div
                className="flex h-12 w-12 items-center justify-center rounded-[15px] text-white shadow-sm"
                style={{
                  background:
                    "linear-gradient(135deg, #21788C 0%, #175A6B 100%)",
                }}
              >
                <Shield className="h-6 w-6" aria-hidden="true" />
              </div>
              <StatusBadge
                label="Đang bảo vệ"
                tone="success"
                icon={<ShieldCheck className="h-3.5 w-3.5" />}
              />
            </div>

            <h1 className="mt-4 text-[19px] font-bold tracking-tight text-[var(--text-primary)] sm:text-[21px]">
              Hệ thống đang bảo vệ
            </h1>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
              Hai lớp phòng thủ: nhiễu FGSM/PGD (giảm khả năng bị nhận diện bởi
              các mô hình cùng họ kiến trúc đã thử nghiệm) và eKYC xác thực thực
              thể sống.
            </p>

            <div className="my-4 h-px w-full bg-[#E6DDCD]" />

            {!isLoaded ? (
              <div className="grid grid-cols-3 gap-3 py-2" aria-busy="true">
                <div className="h-11 animate-pulse rounded-lg bg-[#E6DDCD]/60" />
                <div className="h-11 animate-pulse rounded-lg bg-[#E6DDCD]/60" />
                <div className="h-11 animate-pulse rounded-lg bg-[#E6DDCD]/60" />
              </div>
            ) : (
              <div className="grid grid-cols-3 divide-x divide-[#E6DDCD]">
                <div className="pr-3">
                  <div className="font-mono-code text-[20px] font-bold text-[var(--text-primary)]">
                    {protectedCount}
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-[var(--text-secondary)]">
                    Ảnh đã bảo vệ
                  </div>
                </div>
                <div className="px-3">
                  <div className="font-mono-code text-[20px] font-bold text-[var(--text-primary)]">
                    {verifiedCount}
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-[var(--text-secondary)]">
                    Phiên eKYC
                  </div>
                </div>
                <div className="pl-3">
                  <div
                    className={`truncate text-[18px] font-bold ${
                      latestVerification == null
                        ? "text-[var(--text-secondary)]"
                        : latestVerification.verdict === "PASS"
                        ? "text-[#2C7A52]"
                        : latestVerification.verdict === "FAKE" ||
                          latestVerification.verdict === "UNVERIFIED"
                        ? "text-[#A8261C]"
                        : "text-[#8A5A12]"
                    }`}
                  >
                    {latestVerification == null
                      ? "--"
                      : getVerdictLabel(latestVerification.verdict)}
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-[var(--text-secondary)]">
                    Lần cuối
                  </div>
                </div>
              </div>
            )}

            <div className="mt-4 flex items-center gap-2.5 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-3.5 py-3">
              {latestVerification == null ? (
                <>
                  <Info
                    className="h-[17px] w-[17px] shrink-0 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <span className="text-[12.5px] text-[var(--text-secondary)]">
                    Chưa có phiên xác thực eKYC nào.
                  </span>
                </>
              ) : (
                <>
                  {latestVerification.verdict === "PASS" ? (
                    <CheckCircle2
                      className="h-[17px] w-[17px] shrink-0 text-[#2C7A52]"
                      aria-hidden="true"
                    />
                  ) : (
                    <ShieldAlert
                      className="h-[17px] w-[17px] shrink-0 text-[#A8261C]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-[var(--text-primary)]">
                    {latestVerification.isSimulated
                      ? "[Mô phỏng] Chưa xác thực thật"
                      : latestVerification.verdict === "PASS"
                      ? `Hợp lệ${
                          latestVerification.rppgScore != null
                            ? ` · rPPG ${(latestVerification.rppgScore * 100).toFixed(0)}%`
                            : ""
                        }`
                      : latestVerification.reason || getVerdictLabel(latestVerification.verdict)}
                  </span>
                  <span className="shrink-0 text-[11.5px] text-[var(--text-muted)]">
                    {formatRelativeTime(latestVerification.createdAt)}
                  </span>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Quick Actions */}
        <section className="lg:col-span-5" aria-label="Hành động nhanh">
          <SectionTitle
            title="Hành động nhanh"
            subtitle="Chọn một lớp phòng thủ để bắt đầu"
          />
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <button
              type="button"
              onClick={() => onNavigate("shield")}
              className="paper-card group flex flex-col items-start p-4 text-left transition-all hover:border-[#175A6B]/45 hover:shadow-md"
            >
              <div className="flex w-full items-center justify-between gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-[13px] border border-[#175A6B]/30 bg-[#175A6B]/14 text-[#175A6B]">
                  <Sparkles className="h-[22px] w-[22px]" aria-hidden="true" />
                </div>
                <span className="inline-flex items-center gap-1 text-[13px] font-bold text-[#175A6B]">
                  Mở
                  <ArrowRight
                    className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </div>
              <div className="mt-3.5 text-[15.5px] font-bold text-[var(--text-primary)]">
                Bảo vệ ảnh
              </div>
              <div className="mt-0.5 text-[11.5px] font-bold tracking-wide text-[#175A6B]">
                Shield
              </div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                Chèn nhiễu FGSM để AI không nhận diện được ảnh.
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate("defend")}
              className="paper-card group flex flex-col items-start p-4 text-left transition-all hover:border-[#9A5B3F]/45 hover:shadow-md"
            >
              <div className="flex w-full items-center justify-between gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-[13px] border border-[#9A5B3F]/30 bg-[#9A5B3F]/14 text-[#9A5B3F]">
                  <ScanFace className="h-[22px] w-[22px]" aria-hidden="true" />
                </div>
                <span className="inline-flex items-center gap-1 text-[13px] font-bold text-[#9A5B3F]">
                  Mở
                  <ArrowRight
                    className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </div>
              <div className="mt-3.5 text-[15.5px] font-bold text-[var(--text-primary)]">
                Xác thực danh tính
              </div>
              <div className="mt-0.5 text-[11.5px] font-bold tracking-wide text-[#9A5B3F]">
                eKYC · Defend
              </div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                Đo nhịp tim qua da và khớp khẩu hình với giọng đọc.
              </p>
            </button>
          </div>
        </section>
      </div>

      {/* Charts: Timeline & Distribution */}
      <section aria-label="Biểu đồ thống kê theo thời gian" className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="paper-card p-5 lg:col-span-7">
          <SectionTitle
            title="Hoạt động 7 ngày qua"
            subtitle="Số ảnh đã bảo vệ và kết quả xác thực theo ngày"
          />
          <div className="mt-4">
            {!isLoaded ? (
              <LoadingSkeleton rows={2} />
            ) : (
              <ActivityTimelineChart items={items} />
            )}
          </div>
        </div>

        <div className="paper-card p-5 lg:col-span-5">
          <SectionTitle
            title="Phân bố kết quả"
            subtitle="Tổng hợp toàn bộ phiên trên máy chủ"
          />
          <div className="mt-4">
            {!isLoaded ? (
              <LoadingSkeleton rows={2} />
            ) : (
              <VerdictDistributionChart items={items} />
            )}
          </div>
        </div>
      </section>

      {/* Recent Activity */}
      <section aria-label="Hoạt động gần đây">
        <SectionTitle
          title="Hoạt động gần đây"
          subtitle="Nhật ký gần nhất"
          right={
            <button
              type="button"
              onClick={() => onNavigate("audit")}
              className="rounded-lg px-3 py-2 text-[14px] font-semibold text-[#175A6B] transition-colors hover:bg-[#175A6B]/10"
            >
              Xem tất cả
            </button>
          }
        />

        <div className="mt-3">
          {!isLoaded ? (
            <div className="paper-card space-y-3 p-4" aria-busy="true">
              <div className="h-14 animate-pulse rounded-xl bg-[#E6DDCD]/50" />
              <div className="h-14 animate-pulse rounded-xl bg-[#E6DDCD]/50" />
              <div className="h-14 animate-pulse rounded-xl bg-[#E6DDCD]/50" />
            </div>
          ) : recentItems.length === 0 ? (
            <EmptyState
              icon={<Shield className="h-7 w-7" aria-hidden="true" />}
              title="Chưa có hoạt động nào"
              description="Hãy bảo vệ một ảnh ở Shield hoặc xác thực danh tính ở Defend để bắt đầu ghi nhật ký."
            />
          ) : (
            <div className="paper-card divide-y divide-[#E6DDCD] px-3 py-1">
              {recentItems.map((item) => (
                <AuditTile
                  key={item.id}
                  item={item}
                  onClick={() => onNavigate("audit")}
                />
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
