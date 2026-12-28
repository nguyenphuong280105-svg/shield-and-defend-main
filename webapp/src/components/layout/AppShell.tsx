"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  HelpCircle,
  History,
  Home,
  Moon,
  ScanFace,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  UserCircle,
  X,
} from "lucide-react";
import { useAppStore } from "@/lib/store";
import type { TabId } from "@/lib/types";
import { BackendConfigModal } from "@/components/home/BackendConfigModal";
import { OnboardingModal } from "@/components/ui/OnboardingModal";

const CORE_NAV_ITEMS: Array<{
  id: TabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "home", label: "Tổng quan", icon: Shield },
  { id: "shield", label: "Shield", icon: Sparkles },
  { id: "defend", label: "Danh tính", icon: ScanFace },
  { id: "audit", label: "Lịch sử", icon: History },
  { id: "account", label: "Tài khoản", icon: UserCircle },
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
  const {
    config,
    connection,
    toast,
    dismissToast,
    theme,
    toggleTheme,
    user,
    onboardingOpen,
    openOnboarding,
    closeOnboarding,
  } = useAppStore();
  const [configOpen, setConfigOpen] = useState(false);

  const navItems =
    user?.role === "admin"
      ? [
          ...CORE_NAV_ITEMS,
          { id: "admin" as TabId, label: "Quản trị", icon: ShieldAlert },
        ]
      : CORE_NAV_ITEMS;

  let statusColor = "var(--primary-accent)";
  let statusLabel = "Mô phỏng";
  if (!config.mockMode) {
    if (connection.checking) {
      statusColor = "var(--status-warning)";
      statusLabel = "Đang kiểm tra";
    } else if (connection.connected) {
      statusColor = "var(--status-success)";
      statusLabel = "Trực tuyến";
    } else {
      statusColor = "var(--status-danger)";
      statusLabel = "Ngoại tuyến";
    }
  }

  return (
    <div className="min-h-screen flex bg-[var(--bg-paper)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      <aside
        aria-label="Thanh bên ứng dụng"
        className="hidden md:flex md:w-64 md:shrink-0 md:flex-col border-r border-[var(--border-subtle)] bg-[var(--surface-card)] sticky top-0 h-screen"
      >
        <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <button
            type="button"
            onClick={() => onSelectTab("home")}
            className="flex items-center gap-3 text-left"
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
              <span className="block truncate text-[16px] font-bold leading-tight text-[var(--text-primary)]">
                Defend &amp; Shield
              </span>
              <span className="block truncate text-[11px] text-[var(--text-secondary)]">
                Chống Deepfake · FGSM
              </span>
            </span>
          </button>
        </div>

        <nav
          aria-label="Điều hướng chính"
          className="flex-1 space-y-1 px-3 py-4 overflow-y-auto"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={active ? "page" : undefined}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold transition-colors ${
                  active
                    ? "bg-[var(--primary-accent)]/12 text-[var(--primary-accent)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--surface-sunken)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="pt-4 mt-4 border-t border-[var(--border-subtle)] space-y-1">
            <Link
              href="/verify"
              className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13.5px] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-sunken)] hover:text-[var(--text-primary)]"
            >
              <ShieldCheck className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              <span>Kiểm tra tính toàn vẹn</span>
            </Link>
            <Link
              href="/"
              className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13.5px] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-sunken)] hover:text-[var(--text-primary)]"
            >
              <Home className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              <span>Trang giới thiệu</span>
            </Link>
          </div>
        </nav>

        <div className="border-t border-[var(--border-subtle)] p-3.5 space-y-2.5">
          {user && (
            <div className="rounded-xl bg-[var(--surface-sunken)] px-3 py-2 text-[12px]">
              <div className="font-semibold text-[var(--text-primary)] truncate">
                {user.displayName}
              </div>
              <div className="text-[var(--text-muted)] truncate">
                {user.email} · {user.role === "admin" ? "Quản trị" : "Thành viên"}
              </div>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === "dark"
                  ? "Chuyển sang giao diện sáng"
                  : "Chuyển sang giao diện tối"
              }
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] py-2 text-[12.5px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{theme === "dark" ? "Sáng" : "Tối"}</span>
            </button>
            <button
              type="button"
              onClick={openOnboarding}
              title="Hướng dẫn sử dụng"
              aria-label="Mở hướng dẫn sử dụng"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Utility Header */}
        <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--surface-card)]/95 backdrop-blur-md">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            {/* Mobile Brand */}
            <button
              type="button"
              onClick={() => onSelectTab("home")}
              className="flex items-center gap-2.5 text-left md:hidden"
            >
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
                style={{
                  background:
                    "linear-gradient(135deg, #21788C 0%, #175A6B 100%)",
                }}
              >
                <Shield className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-[15px] sm:text-[16px] font-bold text-[var(--text-primary)] whitespace-nowrap">
                Defend &amp; Shield
              </span>
            </button>

            <div className="hidden md:flex items-center gap-2 text-[13px] text-[var(--text-secondary)]">
              <span className="font-semibold text-[var(--text-primary)]">
                {navItems.find((i) => i.id === activeTab)?.label ?? "Ứng dụng"}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Đổi giao diện Sáng / Tối"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-sunken)] md:hidden"
              >
                {theme === "dark" ? (
                  <Sun className="h-[18px] w-[18px]" />
                ) : (
                  <Moon className="h-[18px] w-[18px]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setConfigOpen(true)}
                aria-label={`Trạng thái máy chủ: ${statusLabel}. Bấm để cấu hình.`}
                className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors hover:opacity-85"
                style={{
                  color: statusColor,
                  borderColor: "var(--border-strong)",
                  backgroundColor: "var(--surface-sunken)",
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
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-sunken)] hover:text-[var(--text-primary)]"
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
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Điều hướng di động"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--surface-card)]/95 backdrop-blur-md md:hidden"
      >
        <div
          className={`grid ${
            navItems.length === 6 ? "grid-cols-6" : "grid-cols-5"
          }`}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[10.5px] transition-colors ${
                  active
                    ? "font-semibold text-[var(--primary-accent)]"
                    : "font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                <span className="truncate max-w-full px-0.5">{item.label}</span>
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
      <OnboardingModal open={onboardingOpen} onClose={closeOnboarding} />
    </div>
  );
}
