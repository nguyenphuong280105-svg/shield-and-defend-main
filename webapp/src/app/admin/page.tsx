import React from "react";
import Link from "next/link";
import { ArrowLeft, Shield } from "lucide-react";
import { AdminView } from "@/components/admin/AdminView";
import { MeMenu } from "@/components/auth/MeMenu";
import { AppStoreProvider } from "@/lib/store";

export default function AdminPage() {
  return (
    <AppStoreProvider>
      <div className="min-h-screen bg-[var(--bg-paper)] text-[var(--text-primary)]">
      <header className="border-b border-[var(--border-subtle)] bg-[var(--surface-card)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/app"
              className="inline-flex h-9 items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-[13px] font-semibold hover:bg-[var(--surface-sunken)]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Khu ứng dụng</span>
            </Link>
            <div className="flex items-center gap-2 min-w-0">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center bg-[var(--primary-accent)] text-white">
                <Shield className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="truncate text-[15px] font-bold">
                Quản trị · Defend &amp; Shield
              </span>
            </div>
          </div>

          <MeMenu />
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <AdminView />
      </main>
    </div>
    </AppStoreProvider>
  );
}
