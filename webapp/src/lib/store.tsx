"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { randomHex } from "./challenge";
import type {
  ApiConfig,
  AuditLogItem,
  ShieldResult,
  VerificationResult,
} from "./types";

const AUDIT_STORAGE_KEY = "audit_log_v1";
const BASE_URL_KEY = "api_base_url_v1";
const MOCK_MODE_KEY = "api_mock_mode_v1";
const MAX_AUDIT_ITEMS = 100;
const MAX_IMAGE_CACHE = 24;

const DEFAULT_CONFIG: ApiConfig = {
  baseUrl: "http://localhost:8000",
  mockMode: true,
};

// In-memory session cache so protected/original DataURLs stay fast without blowing localStorage quota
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

export function buildAuditFromVerification(
  result: VerificationResult
): AuditLogItem {
  const pass = result.verdict === "PASS";
  return {
    id: result.hashId,
    type: "ekyc",
    status: pass ? "pass" : "fake",
    timestamp: result.createdAt,
    hashId: result.hashId,
    title: pass ? "Xác thực eKYC thành công" : "Phát hiện dấu hiệu giả mạo",
    subtitle: pass
      ? `rPPG ${(result.rppgScore * 100).toFixed(1)}% · Đồng bộ A/V ${(
          result.avSyncScore * 100
        ).toFixed(1)}%`
      : result.reason || "Kết quả phân tích đa lớp không đạt",
    verification: result,
  };
}

export function buildAuditFromShield(result: ShieldResult): AuditLogItem {
  const preview = result.localProtectedUrl || result.localOriginalUrl;
  if (preview && preview.startsWith("data:")) {
    cacheSessionImage(result.hashId, preview);
  }
  return {
    id: result.hashId,
    type: "shield",
    status: "protected",
    timestamp: result.createdAt,
    hashId: result.hashId,
    title: "Ảnh đã được Shield bảo vệ",
    subtitle: `FGSM ε=${result.epsilon.toFixed(2)} · Chống nhận diện ${(
      Math.min(1, Math.max(0, result.evasionScore)) * 100
    ).toFixed(1)}%`,
    shield: result,
    thumbnailUrl: preview,
  };
}

export function createSeedAuditItems(now = new Date()): AuditLogItem[] {
  const t1 = new Date(now.getTime() - (2 * 60 + 14) * 60_000).toISOString();
  const t2 = new Date(now.getTime() - (6 * 60 + 40) * 60_000).toISOString();
  const t3 = new Date(now.getTime() - (27 * 60) * 60_000).toISOString();
  const t4 = new Date(now.getTime() - (53 * 60) * 60_000).toISOString();

  const recentPass: VerificationResult = {
    verdict: "PASS",
    rppgScore: 0.913,
    avSyncScore: 0.947,
    isVirtualCam: false,
    hashId: randomHex(),
    reason: "Sinh trắc học vi mạch và đồng bộ A/V hợp lệ.",
    challengeCode: "8492",
    createdAt: t1,
  };

  const recentShield: ShieldResult = {
    protectedImageUrl: "",
    evasionScore: 0.942,
    psnr: 39.1,
    hashId: randomHex(),
    epsilon: 0.03,
    createdAt: t2,
  };

  const pastFake: VerificationResult = {
    verdict: "FAKE",
    rppgScore: 0.41,
    avSyncScore: 0.47,
    isVirtualCam: true,
    hashId: randomHex(),
    reason: "Phát hiện nguồn camera ảo.",
    challengeCode: "3057",
    createdAt: t3,
  };

  const pastShield: ShieldResult = {
    protectedImageUrl: "",
    evasionScore: 0.918,
    psnr: 40.4,
    hashId: randomHex(),
    epsilon: 0.05,
    createdAt: t4,
  };

  return [
    buildAuditFromVerification(recentPass),
    buildAuditFromShield(recentShield),
    buildAuditFromVerification(pastFake),
    buildAuditFromShield(pastShield),
  ];
}

function serializeAuditForStorage(items: AuditLogItem[]): string {
  const sanitized = items.map((item) => {
    const stripDataUrl = (val?: string) =>
      val && val.startsWith("data:") ? "" : val;
    return {
      ...item,
      thumbnailUrl: stripDataUrl(item.thumbnailUrl),
      shield: item.shield
        ? {
            ...item.shield,
            protectedImageUrl: stripDataUrl(item.shield.protectedImageUrl) ?? "",
            localOriginalUrl: stripDataUrl(item.shield.localOriginalUrl),
            localProtectedUrl: stripDataUrl(item.shield.localProtectedUrl),
          }
        : undefined,
    };
  });
  return JSON.stringify(sanitized);
}

export interface ToastMessage {
  id: number;
  text: string;
  tone: "info" | "success" | "danger" | "warning";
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
  addVerification: (result: VerificationResult) => void;
  addShield: (result: ShieldResult) => void;
  clearAudit: () => void;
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
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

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

  // Hydrate persisted config & audit logs on client mount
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
        mockMode: savedMock !== null ? savedMock === "true" : true,
      };
      setConfig(loadedConfig);
    } catch {
      // ignore storage errors
    }

    try {
      const rawAudit = window.localStorage.getItem(AUDIT_STORAGE_KEY);
      if (rawAudit) {
        const parsed = JSON.parse(rawAudit);
        if (Array.isArray(parsed)) {
          setItems(parsed as AuditLogItem[]);
        } else {
          const seeded = createSeedAuditItems();
          setItems(seeded);
          window.localStorage.setItem(
            AUDIT_STORAGE_KEY,
            serializeAuditForStorage(seeded)
          );
        }
      } else {
        const seeded = createSeedAuditItems();
        setItems(seeded);
        window.localStorage.setItem(
          AUDIT_STORAGE_KEY,
          serializeAuditForStorage(seeded)
        );
      }
    } catch {
      setItems(createSeedAuditItems());
    }

    setIsLoaded(true);
    void checkHealth(loadedConfig, false);
  }, [checkHealth]);

  // Periodic health check every 25s
  useEffect(() => {
    if (!isLoaded) return;
    const timer = setInterval(() => {
      void checkHealth(config, true);
    }, 25_000);
    return () => clearInterval(timer);
  }, [isLoaded, config, checkHealth]);

  const persistItems = useCallback((next: AuditLogItem[]) => {
    try {
      window.localStorage.setItem(
        AUDIT_STORAGE_KEY,
        serializeAuditForStorage(next)
      );
    } catch {
      // ignore quota errors
    }
  }, []);

  const addVerification = useCallback(
    (result: VerificationResult) => {
      const entry = buildAuditFromVerification(result);
      setItems((prev) => {
        const next = [entry, ...prev].slice(0, MAX_AUDIT_ITEMS);
        persistItems(next);
        return next;
      });
    },
    [persistItems]
  );

  const addShield = useCallback(
    (result: ShieldResult) => {
      const entry = buildAuditFromShield(result);
      setItems((prev) => {
        const next = [entry, ...prev].slice(0, MAX_AUDIT_ITEMS);
        persistItems(next);
        return next;
      });
    },
    [persistItems]
  );

  const clearAudit = useCallback(() => {
    setItems([]);
    persistItems([]);
    showToast("Đã xóa toàn bộ lịch sử kiểm toán.", "info");
  }, [persistItems, showToast]);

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
      addVerification,
      addShield,
      clearAudit,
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
    addVerification,
    addShield,
    clearAudit,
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
