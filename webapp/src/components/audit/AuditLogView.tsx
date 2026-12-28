"use client";

import React, { useState } from "react";
import { History, Link2, Trash2 } from "lucide-react";
import { truncateHash } from "@/lib/formatters";
import { useAppStore } from "@/lib/store";
import type {
  AuditLogItem,
  ShieldResult,
  VerificationResult,
} from "@/lib/types";
import { AuditTile } from "@/components/audit/AuditTile";
import { StatusBadge } from "@/components/ui/Primitives";

type FilterKind = "all" | "ekyc" | "shield";

export function AuditLogView({
  onSelectResult,
}: {
  onSelectResult: (payload: {
    verification?: VerificationResult;
    shield?: ShieldResult;
  }) => void;
}) {
  const { isLoaded, items, clearAudit } = useAppStore();
  const [filter, setFilter] = useState<FilterKind>("all");
  const [confirmOpen, setConfirmOpen] = useState(false);

  const ekycItems = items.filter((i) => i.type === "ekyc");
  const shieldItems = items.filter((i) => i.type === "shield");
  const filteredItems =
    filter === "all"
      ? items
      : filter === "ekyc"
      ? ekycItems
      : shieldItems;

  const latestHash =
    items.length === 0
      ? "—"
      : truncateHash(items[0].hashId, 10, 6);

  const handleOpenItem = (item: AuditLogItem) => {
    if (item.verification) {
      onSelectResult({ verification: item.verification });
    } else if (item.shield) {
      onSelectResult({ shield: item.shield });
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] border border-[#2C7A52]/30 bg-[#2C7A52]/12 text-[#2C7A52]">
            <History className="h-[22px] w-[22px]" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-[19px] font-bold text-[#1D2930]">
              Lịch sử kiểm toán
            </h1>
            <p className="text-[12.5px] text-[#4A5860]">
              Nhật ký lưu trên thiết bị
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={!isLoaded || items.length === 0}
          onClick={() => setConfirmOpen(true)}
          title="Xóa toàn bộ lịch sử"
          aria-label="Xóa toàn bộ lịch sử"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-[#4A5860] transition-colors hover:bg-[#A8261C]/10 hover:text-[#A8261C] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-[#4A5860]"
        >
          <Trash2 className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
        {/* Integrity Card + Filters */}
        <div className="space-y-4 lg:col-span-4">
          <div className="hero-paper-card p-4 space-y-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-[#2C7A52]/12 text-[#2C7A52]">
                <Link2 className="h-[18px] w-[18px]" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[14.5px] font-bold text-[#1D2930]">
                  Dấu vết kiểm toán
                </div>
                <div className="text-[12px] text-[#4A5860]">
                  Mã hash riêng cho từng phiên.
                </div>
              </div>
              <StatusBadge label="Đã lưu" tone="success" compact />
            </div>

            <div className="flex items-center gap-5 pt-1">
              <div>
                <div className="text-[11.5px] text-[#5F6A71]">Bản ghi</div>
                <div className="font-mono-code mt-0.5 text-[14px] font-bold text-[#2C7A52]">
                  {isLoaded ? items.length : "--"}
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11.5px] text-[#5F6A71]">Hash mới nhất</div>
                <div className="font-mono-code mt-0.5 truncate text-[12px] text-[#4A5860]">
                  {isLoaded ? latestHash : "—"}
                </div>
              </div>
            </div>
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
              count={ekycItems.length}
              selected={filter === "ekyc"}
              onClick={() => setFilter("ekyc")}
            />
            <FilterPill
              label="Bảo vệ ảnh"
              count={shieldItems.length}
              selected={filter === "shield"}
              onClick={() => setFilter("shield")}
            />
          </div>
        </div>

        {/* Records List */}
        <div className="lg:col-span-8">
          {!isLoaded ? (
            <div className="paper-card space-y-3 p-4" aria-busy="true">
              <div className="h-16 animate-pulse rounded-xl bg-[#E6DDCD]/50" />
              <div className="h-16 animate-pulse rounded-xl bg-[#E6DDCD]/50" />
              <div className="h-16 animate-pulse rounded-xl bg-[#E6DDCD]/50" />
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="paper-card flex flex-col items-center justify-center px-6 py-14 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full border border-[#E6DDCD] bg-[#FFFCF5] text-[#5F6A71]">
                <History className="h-7 w-7" aria-hidden="true" />
              </div>
              <p className="mt-3.5 text-[15px] font-semibold text-[#4A5860]">
                Chưa có bản ghi nào
              </p>
              <p className="mt-1 text-[12.5px] text-[#5F6A71]">
                Hoàn tất một phiên Shield hoặc eKYC để bắt đầu.
              </p>
            </div>
          ) : (
            <div className="paper-card divide-y divide-[#E6DDCD] px-3 py-1">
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

      {/* Clear Confirmation Modal */}
      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12171A]/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-audit-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmOpen(false);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#E6DDCD] bg-[#FFFCF5] p-6 shadow-2xl">
            <h2
              id="clear-audit-title"
              className="text-[18px] font-bold text-[#1D2930]"
            >
              Xóa lịch sử kiểm toán?
            </h2>
            <p className="mt-2 text-[14px] leading-relaxed text-[#4A5860]">
              Toàn bộ nhật ký Hash-chain lưu trên thiết bị sẽ bị xoá vĩnh viễn.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="rounded-xl px-4 py-2.5 text-[14px] font-semibold text-[#175A6B] hover:bg-[#175A6B]/10"
              >
                Huỷ
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmOpen(false);
                  clearAudit();
                }}
                className="rounded-xl bg-[#A8261C] px-4 py-2.5 text-[14px] font-semibold text-white hover:bg-[#8B1E16]"
              >
                Xoá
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
          ? "border-[#175A6B]/55 bg-[#175A6B]/16 text-[#175A6B]"
          : "border-[#E6DDCD] bg-[#FFFCF5] text-[#4A5860] hover:border-[#CFC3AE]"
      }`}
    >
      <span>{label}</span>
      <span
        className={`font-mono-code rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
          selected
            ? "bg-[#175A6B]/20 text-[#175A6B]"
            : "bg-[#F0E9DC] text-[#5F6A71]"
        }`}
      >
        {count}
      </span>
    </button>
  );
}
