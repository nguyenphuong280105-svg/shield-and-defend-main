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
  AuthUser,
  VerificationResult,
} from "./types";

const BASE_URL_KEY = "api_base_url_v1";
const MOCK_MODE_KEY = "api_mock_mode_v1";
const THEME_KEY = "ds_theme_v1";
const ONBOARDING_KEY = "ds_onboarding_seen_v1";
const MAX_IMAGE_CACHE = 48;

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

export type ThemeMode = "light" | "dark";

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
  theme: ThemeMode;
  toggleTheme: () => void;
  user: AuthUser | null;
  refreshUser: () => Promise<void>;
  onboardingOpen: boolean;
  openOnboarding: () => void;
  closeOnboarding: () => void;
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
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [onboardingOpen, setOnboardingOpen] = useState(false);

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

  const applyThemeToDom = useCallback((mode: ThemeMode) => {
    if (typeof document === "undefined") return;
    document.documentElement.classList.toggle("dark", mode === "dark");
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === "light" ? "dark" : "light";
      applyThemeToDom(next);
      try {
        window.localStorage.setItem(THEME_KEY, next);
      } catch {
        // ignore
      }
      return next;
    });
  }, [applyThemeToDom]);

  const openOnboarding = useCallback(() => setOnboardingOpen(true), []);
  const closeOnboarding = useCallback(() => {
    setOnboardingOpen(false);
    try {
      window.localStorage.setItem(ONBOARDING_KEY, "true");
    } catch {
      // ignore
    }
  }, []);

  const refreshAudit = useCallback(async () => {
    try {
      const res = await fetch("/api/audit", { cache: "no-store" });
      if (res.status === 401) {
        setItems([]);
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as { items?: AuditLogItem[] };
      if (Array.isArray(data.items)) {
        setItems(data.items);
      }
    } catch {
      // ignore transient errors
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) {
        setUser(null);
        setItems([]);
        return;
      }
      const data = (await res.json()) as { user?: AuthUser | null };
      setUser(data.user ?? null);
      if (data.user) {
        await refreshAudit();
      } else {
        setItems([]);
      }
    } catch {
      setUser(null);
      setItems([]);
    }
  }, [refreshAudit]);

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
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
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
      const savedTheme = window.localStorage.getItem(THEME_KEY);
      const initialTheme: ThemeMode = savedTheme === "dark" ? "dark" : "light";
      setTheme(initialTheme);
      applyThemeToDom(initialTheme);

      const seenOnboarding = window.localStorage.getItem(ONBOARDING_KEY);
      if (!seenOnboarding) {
        setOnboardingOpen(true);
      }

      const savedUrl = window.localStorage.getItem(BASE_URL_KEY);
      const savedMock = window.localStorage.getItem(MOCK_MODE_KEY);
      loadedConfig = {
        baseUrl:
          savedUrl && savedUrl.trim().length > 0
            ? savedUrl.trim().replace(/\/+$/, "")
            : DEFAULT_CONFIG.baseUrl,
        mockMode:
          process.env.NODE_ENV !== "production" &&
          (savedMock !== null ? savedMock === "true" : false),
      };
      setConfig(loadedConfig);
      window.localStorage.removeItem("audit_log_v1");
    } catch {
      // ignore storage errors
    }

    void Promise.all([
      refreshAudit(),
      refreshUser(),
      checkHealth(loadedConfig, false),
    ]).finally(() => {
      setIsLoaded(true);
    });
  }, [applyThemeToDom, checkHealth, refreshAudit, refreshUser]);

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
          process.env.NODE_ENV !== "production"
            ? partial.mockMode !== undefined
              ? partial.mockMode
              : config.mockMode
            : false,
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
      theme,
      toggleTheme,
      user,
      refreshUser,
      onboardingOpen,
      openOnboarding,
      closeOnboarding,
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
    theme,
    toggleTheme,
    user,
    refreshUser,
    onboardingOpen,
    openOnboarding,
    closeOnboarding,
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
