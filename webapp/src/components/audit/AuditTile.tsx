"use client";

import React from "react";
import { ChevronRight, ScanFace, Shield } from "lucide-react";
import { formatRelativeTime, truncateHash } from "@/lib/formatters";
import { getCachedSessionImage } from "@/lib/store";
import { getAuditStatusLabel, type AuditLogItem } from "@/lib/types";
import { StatusBadge, type StatusTone } from "@/components/ui/Primitives";

function getTone(status: AuditLogItem["status"]): StatusTone {
  switch (status) {
    case "pass":
      return "success";
    case "fake":
      return "danger";
    case "inconclusive":
      return "warning";
    case "protected":
      return "info";
    case "failed":
      return "danger";
  }
}

const TONE_BG: Record<StatusTone, string> = {
  success: "bg-[#2C7A52]/12 text-[#2C7A52]",
  danger: "bg-[#A8261C]/12 text-[#A8261C]",
  warning: "bg-[#8A5A12]/12 text-[#8A5A12]",
  info: "bg-[#175A6B]/12 text-[#175A6B]",
  neutral: "bg-[#4A5860]/12 text-[#4A5860]",
};

export function AuditTile({
  item,
  onClick,
  showChevron = true,
}: {
  item: AuditLogItem;
  onClick?: () => void;
  showChevron?: boolean;
}) {
  const tone = getTone(item.status);
  const thumb =
    item.thumbnailUrl && item.thumbnailUrl.length > 0
      ? item.thumbnailUrl
      : getCachedSessionImage(item.hashId);

  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full items-start gap-3 rounded-xl px-2 py-3 text-left transition-colors hover:bg-[#F0E9DC]/65 focus-visible:bg-[#F0E9DC]/75"
    >
      <div
        className={`flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl ${TONE_BG[tone]}`}
      >
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={thumb}
            alt={item.title}
            className="h-full w-full object-cover"
          />
        ) : item.type === "ekyc" ? (
          <ScanFace className="h-[22px] w-[22px]" aria-hidden="true" />
        ) : (
          <Shield className="h-[22px] w-[22px]" aria-hidden="true" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-[14.5px] font-semibold text-[#1D2930]">
            {item.title}
          </span>
          {item.isSimulated && (
            <StatusBadge label="Mô phỏng" tone="warning" compact />
          )}
        </div>
        <div className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-[#4A5860]">
          {item.subtitle}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <StatusBadge
            label={getAuditStatusLabel(item.status)}
            tone={tone}
            compact
          />
          <span className="font-mono-code truncate text-[11.5px] text-[#5F6A71]">
            {item.seq != null ? `#${item.seq} · ` : ""}
            {truncateHash(item.hashId, 6, 4)}
          </span>
          <span className="ml-auto text-[11.5px] text-[#5F6A71]">
            {formatRelativeTime(item.timestamp)}
          </span>
        </div>
      </div>

      {showChevron && (
        <ChevronRight
          className="mt-3 h-5 w-5 shrink-0 text-[#5F6A71] transition-transform group-hover:translate-x-0.5 group-hover:text-[#1D2930]"
          aria-hidden="true"
        />
      )}
    </button>
  );
}
