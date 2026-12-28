"use client";

import React, { useState } from "react";
import {
  History,
  ScanFace,
  Shield,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { useAppStore } from "@/lib/store";
import type { TabId } from "@/lib/types";
import { BackendConfigModal } from "@/components/home/BackendConfigModal";

const NAV_ITEMS: Array<{
  id: TabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "home", label: "Tổng quan", icon: Shield },
  { id: "shield", label: "Shield", icon: Sparkles },
  { id: "defend", label: "Danh tính", icon: ScanFace },
  { id: "audit", label: "Lịch sử", icon: History },
];

export function AppShell({
  activeTab,
  onSelectTab,
  children,
}: {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  children: React.ReactNode;
}) {
  const { config, connection, toast, dismissToast } = useAppStore();
  const [configOpen, setConfigOpen] = useState(false);

  let statusColor = "#175A6B";
  let statusLabel = "Mô phỏng";
  if (!config.mockMode) {
    if (connection.checking) {
      statusColor = "#8A5A12";
      statusLabel = "Đang kiểm tra";
    } else if (connection.connected) {
      statusColor = "#2C7A52";
      statusLabel = "Trực tuyến";
    } else {
      statusColor = "#A8261C";
      statusLabel = "Ngoại tuyến";
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F1E7] text-[#1D2930]">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E6DDCD] bg-[#FFFCF5]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => onSelectTab("home")}
            className="flex items-center gap-3 rounded-xl text-left transition-opacity hover:opacity-90"
          >
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
              style={{
                background:
                  "linear-gradient(135deg, #21788C 0%, #175A6B 100%)",
              }}
            >
              <Shield className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[17px] font-bold leading-tight text-[#1D2930]">
                Defend &amp; Shield
              </span>
              <span className="block truncate text-[11.5px] text-[#4A5860]">
                Chống Deepfake · Bảo vệ ảnh
              </span>
            </span>
          </button>

          {/* Desktop / Tablet Nav */}
          <nav
            aria-label="Điều hướng chính"
            className="hidden md:flex items-center gap-1 rounded-xl border border-[#E6DDCD] bg-[#F0E9DC]/70 p-1"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-[13.5px] font-semibold transition-all ${
                    active
                      ? "bg-[#FFFCF5] text-[#175A6B] shadow-xs"
                      : "text-[#4A5860] hover:text-[#1D2930]"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Connection Status & Config Button */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setConfigOpen(true)}
              aria-label={`Trạng thái máy chủ: ${statusLabel}. Bấm để cấu hình.`}
              className="inline-flex items-center gap-2 rounded-full border px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors hover:opacity-85"
              style={{
                color: statusColor,
                borderColor: `${statusColor}55`,
                backgroundColor: `${statusColor}16`,
              }}
            >
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: statusColor }}
                aria-hidden="true"
              />
              <span>{statusLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => setConfigOpen(true)}
              title="Cấu hình máy chủ API"
              aria-label="Cấu hình máy chủ API"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#4A5860] transition-colors hover:bg-[#F0E9DC] hover:text-[#1D2930]"
            >
              <SlidersHorizontal className="h-[18px] w-[18px]" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        id="main-content"
        className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-24 sm:px-6 md:pb-12"
      >
        {children}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Điều hướng di động"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E6DDCD] bg-[#FFFCF5]/95 backdrop-blur-md md:hidden"
      >
        <div className="grid grid-cols-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11.5px] transition-colors ${
                  active
                    ? "font-semibold text-[#175A6B]"
                    : "font-medium text-[#5F6A71] hover:text-[#1D2930]"
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-4 bottom-20 z-50 flex max-w-sm items-center gap-3 rounded-xl bg-[#1D2930] px-4 py-3 text-[13.5px] font-medium text-white shadow-lg md:bottom-6"
        >
          <span className="flex-1">{toast.text}</span>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Đóng thông báo"
            className="rounded p-1 text-white/75 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <BackendConfigModal
        open={configOpen}
        onClose={() => setConfigOpen(false)}
      />
    </div>
  );
}
