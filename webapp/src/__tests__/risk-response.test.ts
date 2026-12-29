// @vitest-environment node
import fs from "fs";
import os from "os";
import path from "path";
import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  checkEkycCooldown,
  listRiskOverview,
  maskIp,
  recordSuspiciousEkycEvent,
  RISK_BASE_COOLDOWN_MS,
  RISK_MAX_COOLDOWN_MS,
  RISK_SHARED_IP_THRESHOLD_COUNT,
  RISK_THRESHOLD_COUNT,
  unlockEkycCooldown,
} from "@/lib/risk-response";
import {
  GET as adminAlertsGet,
  POST as adminAlertsPost,
} from "@/app/api/admin/alerts/route";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { resetLoginFailuresForTest, updateUserAdmin } from "@/lib/auth";
import { listAdminActions } from "@/lib/admin-store";

describe("Automated Internal Risk Response (eKYC FAKE)", () => {
  beforeEach(() => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-risk-test-"));
    process.env.AUDIT_DATA_DIR = tmpDir;
    resetLoginFailuresForTest();
  });

  it("masks IPv4 and IPv6 addresses so raw IPs are never stored", () => {
    expect(maskIp("192.168.1.42")).toBe("192.168.1.x");
    expect(maskIp("2001:db8:85a3::8a2e:370:7334")).toBe("2001:db8:85a3::x");
    expect(maskIp("unknown")).toBe("unknown");
  });

  it("does NOT lock below threshold (1-2 times), locks at threshold (3 times / 10 min), and escalates on repeat", () => {
    const t0 = 1_700_000_000_000;
    const base = {
      ownerId: "user-123",
      ip: "203.0.113.55",
      deviceInfo: "Chrome Test",
      isVirtualCam: false,
      layers: {
        anti_spoof: { status: "fail", label: "Nghi phát lại màn hình" },
      },
    };

    // Event 1: under threshold
    const r1 = recordSuspiciousEkycEvent({
      ...base,
      auditId: "a1",
      hashId: "0x1",
      nowMs: t0,
    });
    expect(r1.suspectCountInWindow).toBe(1);
    expect(r1.cooldownApplied).toBe(false);
    expect(r1.alert.severity).toBe("medium");
    expect(r1.alert.flagged).toBe(true);
    expect(r1.alert.ipMasked).toBe("203.0.113.x");
    expect(r1.alert.spoofType).toBe("printed_or_screen");
    expect(checkEkycCooldown("user:user-123", t0).locked).toBe(false);

    // Event 2: still under threshold
    const r2 = recordSuspiciousEkycEvent({
      ...base,
      auditId: "a2",
      hashId: "0x2",
      nowMs: t0 + 60_000,
    });
    expect(r2.suspectCountInWindow).toBe(2);
    expect(r2.cooldownApplied).toBe(false);
    expect(checkEkycCooldown("user:user-123", t0 + 60_000).locked).toBe(false);

    // Event 3: reaches threshold -> 15 min temporary cooldown + HIGH alert
    const r3 = recordSuspiciousEkycEvent({
      ...base,
      auditId: "a3",
      hashId: "0x3",
      nowMs: t0 + 120_000,
    });
    expect(r3.suspectCountInWindow).toBe(RISK_THRESHOLD_COUNT);
    expect(r3.cooldownApplied).toBe(true);
    expect(r3.cooldownMinutes).toBe(Math.round(RISK_BASE_COOLDOWN_MS / 60_000));
    expect(r3.alert.severity).toBe("high");
    expect(checkEkycCooldown("user:user-123", t0 + 125_000).locked).toBe(true);

    // Event 4: repeat offense escalates backoff (30 min, not permanent)
    const r4 = recordSuspiciousEkycEvent({
      ...base,
      auditId: "a4",
      hashId: "0x4",
      nowMs: t0 + 180_000,
    });
    expect(r4.cooldownApplied).toBe(true);
    expect(r4.cooldownMinutes).toBe(30);
    expect(r4.cooldownMinutes! * 60_000).toBeLessThanOrEqual(RISK_MAX_COOLDOWN_MS);

    // Manual unlock clears cooldown and records who unlocked and when
    const unlocked = unlockEkycCooldown({
      subjectKey: "user:user-123",
      adminId: "admin-1",
      adminEmail: "admin@test.vn",
    });
    expect(unlocked.ok).toBe(true);
    if (unlocked.ok) {
      expect(unlocked.cooldown.unlockedBy).toBe("admin@test.vn");
      expect(unlocked.cooldown.unlockedAt).toBeTruthy();
    }
    expect(checkEkycCooldown("user:user-123", t0 + 185_000).locked).toBe(false);

    // Alert list preserves record with unlockedBy metadata (never deletes data)
    const { alerts } = listRiskOverview();
    expect(alerts.length).toBe(4);
    expect(alerts.some((a) => a.unlockedBy === "admin@test.vn")).toBe(true);
  });

  it("blocks guests from /api/admin/alerts and allows admin manual unlock with audit log", async () => {
    const adminReg = await registerPost(
      new NextRequest("http://localhost/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          email: "sec-admin@test.vn",
          password: "password123",
          displayName: "Sec Admin",
        }),
      })
    );
    const adminJson = (await adminReg.json()) as { user: { id: string } };
    updateUserAdmin(adminJson.user.id, { role: "admin" });
    const adminCookie = adminReg.cookies.get("ds_session")!.value;

    const guestReg = await registerPost(
      new NextRequest("http://localhost/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          email: "sec-guest@test.vn",
          password: "password123",
          displayName: "Sec Guest",
        }),
      })
    );
    const guestCookie = guestReg.cookies.get("ds_session")!.value;

    // Unauthenticated -> 401
    expect((await adminAlertsGet(new NextRequest("http://localhost/api/admin/alerts"))).status).toBe(401);

    // Guest -> 403 on GET & POST
    const guestGet = new NextRequest("http://localhost/api/admin/alerts");
    guestGet.cookies.set("ds_session", guestCookie);
    expect((await adminAlertsGet(guestGet)).status).toBe(403);

    const guestPost = new NextRequest("http://localhost/api/admin/alerts", {
      method: "POST",
      body: JSON.stringify({ subjectKey: "user:x" }),
    });
    guestPost.cookies.set("ds_session", guestCookie);
    expect((await adminAlertsPost(guestPost)).status).toBe(403);

    // Trigger threshold FAKE events for shared IP subject (10 for NAT safety)
    const now = Date.now();
    for (let i = 0; i < RISK_SHARED_IP_THRESHOLD_COUNT; i++) {
      recordSuspiciousEkycEvent({
        auditId: `ip-a${i}`,
        hashId: `0xip${i}`,
        ownerId: null,
        ip: "198.51.100.77",
        deviceInfo: "Mobile Safari",
        isVirtualCam: true,
        nowMs: now + i * 1000,
      });
    }

    // Admin unlocks manually -> logged in admin-actions.json
    const unlockReq = new NextRequest("http://localhost/api/admin/alerts", {
      method: "POST",
      body: JSON.stringify({ subjectKey: "ip:198.51.100.x" }),
    });
    unlockReq.cookies.set("ds_session", adminCookie);
    const unlockRes = await adminAlertsPost(unlockReq);
    expect(unlockRes.status).toBe(200);

    const actions = listAdminActions();
    expect(actions.length).toBe(1);
    expect(actions[0].adminEmail).toBe("sec-admin@test.vn");
    expect(actions[0].action).toBe("USER_UNLOCK");
  });
});
