"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AppStoreProvider } from "@/lib/store";
import type { ShieldResult, TabId, VerificationResult } from "@/lib/types";
import { AccountView } from "@/components/account/AccountView";
import { AdminView } from "@/components/admin/AdminView";
import { AuditLogView } from "@/components/audit/AuditLogView";
import { DefendEkycView } from "@/components/defend/DefendEkycView";
import { VerificationResultView } from "@/components/defend/VerificationResultView";
import { HomeView } from "@/components/home/HomeView";
import { AppShell } from "@/components/layout/AppShell";
import { ShieldView } from "@/components/shield/ShieldView";

type DetailPayload = {
  verification?: VerificationResult;
  shield?: ShieldResult;
} | null;

const VALID_TABS = new Set<TabId>([
  "home",
  "shield",
  "defend",
  "audit",
  "account",
  "admin",
]);

function DefendShieldWorkspace() {
  const [activeTab, setActiveTab] = useState<TabId>("home");
  const [visited, setVisited] = useState<Set<TabId>>(() => new Set(["home"]));
  const [detail, setDetail] = useState<DetailPayload>(null);

  useEffect(() => {
    const applyHash = () => {
      const hash = window.location.hash.replace(/^#/, "") as TabId;
      if (VALID_TABS.has(hash)) {
        setActiveTab(hash);
        setVisited((prev) => new Set(prev).add(hash));
        setDetail(null);
      }
    };
    applyHash();
    window.addEventListener("hashchange", applyHash);
    return () => window.removeEventListener("hashchange", applyHash);
  }, []);

  const handleSelectTab = useCallback((tab: TabId) => {
    setDetail(null);
    setActiveTab(tab);
    setVisited((prev) => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);
      return next;
    });
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `#${tab}`);
    }
  }, []);

  return (
    <AppShell activeTab={activeTab} onSelectTab={handleSelectTab}>
      {detail ? (
        <VerificationResultView
          verification={detail.verification}
          shield={detail.shield}
          onBack={() => setDetail(null)}
        />
      ) : (
        <>
          <div className={activeTab === "home" ? "block" : "hidden"}>
            <HomeView onNavigate={handleSelectTab} />
          </div>
          {visited.has("shield") && (
            <div className={activeTab === "shield" ? "block" : "hidden"}>
              <ShieldView />
            </div>
          )}
          {visited.has("defend") && (
            <div className={activeTab === "defend" ? "block" : "hidden"}>
              <DefendEkycView
                isActive={activeTab === "defend" && detail === null}
                onResult={(verification) => setDetail({ verification })}
              />
            </div>
          )}
          {visited.has("audit") && (
            <div className={activeTab === "audit" ? "block" : "hidden"}>
              <AuditLogView onSelectResult={(payload) => setDetail(payload)} />
            </div>
          )}
          {visited.has("account") && (
            <div className={activeTab === "account" ? "block" : "hidden"}>
              <AccountView />
            </div>
          )}
          {visited.has("admin") && (
            <div className={activeTab === "admin" ? "block" : "hidden"}>
              <AdminView />
            </div>
          )}
        </>
      )}
    </AppShell>
  );
}

export default function AppWorkspacePage() {
  return (
    <AppStoreProvider>
      <DefendShieldWorkspace />
    </AppStoreProvider>
  );
}
