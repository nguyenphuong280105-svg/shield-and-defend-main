"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type {
  ApiConfig,
  AuditLogItem,
  VerificationResult,
} from "./types";

const BASE_URL_KEY = "api_base_url_v1";
const MOCK_MODE_KEY = "api_mock_mode_v1";
const MAX_IMAGE_CACHE = 24;

const DEFAULT_CONFIG: ApiConfig = {
  baseUrl: "http://127.0.0.1:8000",
  mockMode: false,
};

const sessionImages = new Map<string, string>();

export function cacheSessionImage(key: string, dataUrl: string): void {
  if (!key || !dataUrl) return;
  sessionImages.delete(key);
  sessionImages.set(key, dataUrl);
  while (sessionImages.size > MAX_IMAGE_CACHE) {
    const firstKey = sessionImages.keys().next().value;
    if (firstKey) sessionImages.delete(firstKey);
    else break;
  }
}

export function getCachedSessionImage(key?: string): string | undefined {
  if (!key) return undefined;
  return sessionImages.get(key);
}

export function clearSessionImages(): void {
  sessionImages.clear();
}

export interface ToastMessage {
  id: number;
  text: string;
  tone: "info" | "success" | "danger" | "warning";
}

export interface ChainVerifyReport {
  valid: boolean;
  totalEntries: number;
  latestHash: string | null;
  brokenAtSeq?: number;
  reason?: string;
  checkedAt: string;
}

interface AppStoreContextValue {
  isLoaded: boolean;
  items: AuditLogItem[];
  recentItems: AuditLogItem[];
  protectedCount: number;
  verifiedCount: number;
  latestVerification: VerificationResult | null;
  config: ApiConfig;
  connection: { checking: boolean; connected: boolean };
  toast: ToastMessage | null;
  showToast: (text: string, tone?: ToastMessage["tone"]) => void;
  dismissToast: () => void;
  refreshAudit: () => Promise<void>;
  verifyAuditChain: () => Promise<ChainVerifyReport>;
  deletePrivacyData: () => Promise<{ ok: boolean; message: string }>;
  updateConfig: (next: Partial<ApiConfig>) => Promise<void>;
  refreshConnection: (silent?: boolean) => Promise<boolean>;
}

const AppStoreContext = createContext<AppStoreContextValue | null>(null);

export function AppStoreProvider({ children }: { children: React.ReactNode }) {
  const [isLoaded, setIsLoaded] = useState(false);
  const [items, setItems] = useState<AuditLogItem[]>([]);
  const [config, setConfig] = useState<ApiConfig>(DEFAULT_CONFIG);
  const [connection, setConnection] = useState({
    checking: true,
    connected: false,
  });
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback(
    (text: string, tone: ToastMessage["tone"] = "info") => {
      setToast({ id: Date.now(), text, tone });
    },
    []
  );

  const dismissToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const refreshAudit = useCallback(async () => {
    try {
      const res = await fetch("/api/audit", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { items?: AuditLogItem[] };
      if (Array.isArray(data.items)) {
        setItems(data.items);
      }
    } catch {
      // ignore transient errors
    }
  }, []);

  const verifyAuditChain = useCallback(async (): Promise<ChainVerifyReport> => {
    const res = await fetch("/api/audit/verify", { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`Lỗi kiểm tra chuỗi (${res.status})`);
    }
    return (await res.json()) as ChainVerifyReport;
  }, []);

  const deletePrivacyData = useCallback(async () => {
    clearSessionImages();
    try {
      const res = await fetch("/api/privacy/data", { method: "DELETE" });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) {
        return {
          ok: false,
          message: data.error || "Không thể xoá dữ liệu tạm thời.",
        };
      }
      return {
        ok: true,
        message:
          data.message || "Đã xoá dữ liệu ảnh/video tạm thời của phiên.",
      };
    } catch {
      return { ok: false, message: "Lỗi kết nối khi xoá dữ liệu." };
    }
  }, []);

  const checkHealth = useCallback(
    async (targetConfig: ApiConfig, silent = false): Promise<boolean> => {
      if (!silent) {
        setConnection((prev) => ({ ...prev, checking: true }));
      }
      if (targetConfig.mockMode) {
        setConnection({ checking: false, connected: false });
        return false;
      }
      try {
        const res = await fetch("/api/health", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            baseUrl: targetConfig.baseUrl,
            mockMode: false,
          }),
        });
        const data = (await res.json()) as { connected?: boolean };
        const ok = Boolean(data.connected);
        setConnection({ checking: false, connected: ok });
        return ok;
      } catch {
        setConnection({ checking: false, connected: false });
        return false;
      }
    },
    []
  );

  useEffect(() => {
    let loadedConfig = DEFAULT_CONFIG;
    try {
      const savedUrl = window.localStorage.getItem(BASE_URL_KEY);
      const savedMock = window.localStorage.getItem(MOCK_MODE_KEY);
      loadedConfig = {
        baseUrl:
          savedUrl && savedUrl.trim().length > 0
            ? savedUrl.trim().replace(/\/+$/, "")
            : DEFAULT_CONFIG.baseUrl,
        mockMode: savedMock !== null ? savedMock === "true" : false,
      };
      setConfig(loadedConfig);
      // Remove legacy client-side audit log if present
      window.localStorage.removeItem("audit_log_v1");
    } catch {
      // ignore storage errors
    }

    void Promise.all([
      refreshAudit(),
      checkHealth(loadedConfig, false),
    ]).finally(() => {
      setIsLoaded(true);
    });
  }, [checkHealth, refreshAudit]);

  useEffect(() => {
    if (!isLoaded) return;
    const timer = setInterval(() => {
      void checkHealth(config, true);
    }, 25_000);
    return () => clearInterval(timer);
  }, [isLoaded, config, checkHealth]);

  const updateConfig = useCallback(
    async (partial: Partial<ApiConfig>) => {
      const next: ApiConfig = {
        baseUrl:
          partial.baseUrl !== undefined
            ? partial.baseUrl.trim().replace(/\/+$/, "")
            : config.baseUrl,
        mockMode:
          partial.mockMode !== undefined ? partial.mockMode : config.mockMode,
      };
      setConfig(next);
      try {
        window.localStorage.setItem(BASE_URL_KEY, next.baseUrl);
        window.localStorage.setItem(MOCK_MODE_KEY, String(next.mockMode));
      } catch {
        // ignore storage errors
      }
      await checkHealth(next, false);
    },
    [config, checkHealth]
  );

  const refreshConnection = useCallback(
    (silent = false) => checkHealth(config, silent),
    [config, checkHealth]
  );

  const value = useMemo<AppStoreContextValue>(() => {
    const protectedCount = items.filter((i) => i.type === "shield").length;
    const verifiedCount = items.filter((i) => i.type === "ekyc").length;
    const latestVerification =
      items.find((i) => i.verification)?.verification ?? null;

    return {
      isLoaded,
      items,
      recentItems: items.slice(0, 3),
      protectedCount,
      verifiedCount,
      latestVerification,
      config,
      connection,
      toast,
      showToast,
      dismissToast,
      refreshAudit,
      verifyAuditChain,
      deletePrivacyData,
      updateConfig,
      refreshConnection,
    };
  }, [
    isLoaded,
    items,
    config,
    connection,
    toast,
    showToast,
    dismissToast,
    refreshAudit,
    verifyAuditChain,
    deletePrivacyData,
    updateConfig,
    refreshConnection,
  ]);

  return (
    <AppStoreContext.Provider value={value}>{children}</AppStoreContext.Provider>
  );
}

export function useAppStore(): AppStoreContextValue {
  const ctx = useContext(AppStoreContext);
  if (!ctx) {
    throw new Error("useAppStore must be used inside AppStoreProvider");
  }
  return ctx;
}
