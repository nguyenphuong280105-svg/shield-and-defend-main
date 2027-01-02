// @vitest-environment node
import fs from "fs";
import os from "os";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { PNG } from "pngjs";
import {
  DELETE as auditDelete,
  GET as auditGet,
  POST as auditPost,
} from "@/app/api/audit/route";
import { GET as auditVerifyGet } from "@/app/api/audit/verify/route";
import { POST as healthPost } from "@/app/api/health/route";
import { POST as shieldPost } from "@/app/api/shield/protect/route";
import { POST as defendPost } from "@/app/api/defend/verify/route";
import { GET as challengeGet } from "@/app/api/defend/challenge/route";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as changePwPost } from "@/app/api/auth/change-password/route";
import { POST as forgotPwPost } from "@/app/api/auth/forgot-password/route";
import {
  GET as adminGet,
  PATCH as adminPatch,
} from "@/app/api/admin/overview/route";
import {
  DELETE as adminReviewsDelete,
  GET as adminReviewsGet,
  PATCH as adminReviewsPatch,
  POST as adminReviewsPost,
  PUT as adminReviewsPut,
} from "@/app/api/admin/reviews/route";
import {
  DELETE as adminActionsDelete,
  GET as adminActionsGet,
  PATCH as adminActionsPatch,
  POST as adminActionsPost,
  PUT as adminActionsPut,
} from "@/app/api/admin/actions/route";
import { appendServerAudit, listServerAudit } from "@/lib/server-audit";
import { DELETE as privacyDelete } from "@/app/api/privacy/data/route";
import { resetLoginFailuresForTest, updateUserAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { resetRateLimitsForTest } from "@/lib/rate-limit";

function createTestPngFile(name = "face.png"): File {
  const png = new PNG({ width: 8, height: 8 });
  png.data.fill(128);
  const buf = PNG.sync.write(png);
  return new File([new Uint8Array(buf)], name, { type: "image/png" });
}

describe("API Route Handlers (Stage 1 Honesty & Security)", () => {
  beforeEach(() => {
    resetRateLimitsForTest();
    resetLoginFailuresForTest();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-audit-"));
    process.env.AUDIT_DATA_DIR = tmpDir;
  });

  it("blocks browser POST/DELETE mutations on /api/audit with 403", async () => {
    const postRes = await auditPost();
    expect(postRes.status).toBe(403);
    const delRes = await auditDelete();
    expect(delRes.status).toBe(403);
  });

  it("POST /api/health returns mock state when mockMode=true and rejects bad URL", async () => {
    const mockReq = new NextRequest("http://localhost/api/health", {
      method: "POST",
      body: JSON.stringify({ mockMode: true }),
    });
    const mockRes = await healthPost(mockReq);
    const mockJson = (await mockRes.json()) as {
      connected: boolean;
      mockMode: boolean;
    };
    expect(mockRes.status).toBe(200);
    expect(mockJson.mockMode).toBe(true);
    expect(mockJson.connected).toBe(false);

    const badReq = new NextRequest("http://localhost/api/health", {
      method: "POST",
      body: JSON.stringify({ mockMode: false, baseUrl: "ftp://bad" }),
    });
    const badRes = await healthPost(badReq);
    expect(badRes.status).toBe(400);
  });

  it("POST /api/shield/protect fails honestly (503) when backend is missing in real mode, and labels simulation", async () => {
    const realForm = new FormData();
    realForm.append("epsilon", "0.03");
    realForm.append("mockMode", "false");
    realForm.append("image", createTestPngFile());
    const realReq = new NextRequest("http://localhost/api/shield/protect", {
      method: "POST",
      body: realForm,
    });
    const realRes = await shieldPost(realReq);
    expect(realRes.status).toBe(503);

    const simForm = new FormData();
    simForm.append("epsilon", "0.03");
    simForm.append("mockMode", "true");
    simForm.append("image", createTestPngFile());
    const simReq = new NextRequest("http://localhost/api/shield/protect", {
      method: "POST",
      body: simForm,
    });
    const simRes = await shieldPost(simReq);
    const simJson = (await simRes.json()) as {
      isSimulated: boolean;
      evasionScore: number | null;
      psnr: number | null;
      hashId: string;
    };
    expect(simRes.status).toBe(200);
    expect(simJson.isSimulated).toBe(true);
    expect(simJson.evasionScore).toBeNull();
    expect(typeof simJson.psnr).toBe("number");
    expect(simJson.hashId).toMatch(/^0x/);
  });

  it("ignores client backendUrl and disables mock mode in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("FASTAPI_BASE_URL", "");

    const shieldForm = new FormData();
    shieldForm.append("epsilon", "0.03");
    shieldForm.append("method", "PGD");
    shieldForm.append("mockMode", "true");
    shieldForm.append("backendUrl", "http://attacker.invalid");
    shieldForm.append("image", createTestPngFile());
    const shieldRes = await shieldPost(
      new NextRequest("http://localhost/api/shield/protect", {
        method: "POST",
        body: shieldForm,
      })
    );
    expect(shieldRes.status).toBe(503);

    const defendForm = new FormData();
    defendForm.append("challenge_code", "8492");
    defendForm.append("challenge_id", "challenge-prod-test");
    defendForm.append("device_info", "Chrome");
    defendForm.append("consent_given", "true");
    defendForm.append("mockMode", "true");
    defendForm.append("backendUrl", "http://attacker.invalid");
    defendForm.append(
      "video",
      new File(
        [new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81])],
        "ekyc.webm",
        { type: "video/webm" }
      )
    );
    const defendRes = await defendPost(
      new NextRequest("http://localhost/api/defend/verify", {
        method: "POST",
        body: defendForm,
      })
    );
    expect(defendRes.status).toBe(503);

    vi.unstubAllEnvs();
  });

  it("requires a challenge_id and ignores challenge backendUrl", async () => {
    vi.stubEnv("FASTAPI_BASE_URL", "");
    const missingIdForm = new FormData();
    missingIdForm.append("challenge_code", "8492");
    missingIdForm.append("device_info", "Chrome");
    missingIdForm.append("consent_given", "true");
    const missingIdRes = await defendPost(
      new NextRequest("http://localhost/api/defend/verify", {
        method: "POST",
        body: missingIdForm,
      })
    );
    expect(missingIdRes.status).toBe(400);

    const challengeRes = await challengeGet(
      new NextRequest(
        "http://localhost/api/defend/challenge?backendUrl=http://attacker.invalid"
      )
    );
    expect(challengeRes.status).toBe(503);
    vi.unstubAllEnvs();
  });

  it("POST /api/defend/verify requires consent and never returns fake PASS when backend fails", async () => {
    const noConsentForm = new FormData();
    noConsentForm.append("challenge_code", "8492");
    noConsentForm.append("challenge_id", "challenge-no-consent");
    noConsentForm.append("device_info", "Chrome");
    noConsentForm.append("consent_given", "false");
    const noConsentReq = new NextRequest("http://localhost/api/defend/verify", {
      method: "POST",
      body: noConsentForm,
    });
    const noConsentRes = await defendPost(noConsentReq);
    expect(noConsentRes.status).toBe(400);

    // Simulation mode returns INCONCLUSIVE, never PASS
    const simForm = new FormData();
    simForm.append("challenge_code", "8492");
    simForm.append("challenge_id", "challenge-sim");
    simForm.append("device_info", "Chrome");
    simForm.append("consent_given", "true");
    simForm.append("mockMode", "true");
    const simReq = new NextRequest("http://localhost/api/defend/verify", {
      method: "POST",
      body: simForm,
    });
    const simRes = await defendPost(simReq);
    const simJson = (await simRes.json()) as {
      verdict: string;
      isSimulated: boolean;
      measuredBpm: number | null;
    };
    expect(simRes.status).toBe(200);
    expect(simJson.verdict).toBe("INCONCLUSIVE");
    expect(simJson.isSimulated).toBe(true);
    expect(simJson.measuredBpm).toBeNull();

    // Fake video magic bytes rejected with 415
    const badVideoForm = new FormData();
    badVideoForm.append("challenge_code", "8492");
    badVideoForm.append("challenge_id", "challenge-bad-video");
    badVideoForm.append("device_info", "Chrome");
    badVideoForm.append("consent_given", "true");
    badVideoForm.append("mockMode", "false");
    badVideoForm.append(
      "video",
      new File([new TextEncoder().encode("not a real mp4")], "fake.mp4", {
        type: "video/mp4",
      })
    );
    const badVideoRes = await defendPost(
      new NextRequest("http://localhost/api/defend/verify", {
        method: "POST",
        body: badVideoForm,
      })
    );
    expect(badVideoRes.status).toBe(415);

    // Real mode without backend returns 503 UNVERIFIED
    const realForm = new FormData();
    realForm.append("challenge_code", "8492");
    realForm.append("challenge_id", "challenge-real");
    realForm.append("device_info", "Chrome");
    realForm.append("consent_given", "true");
    realForm.append("mockMode", "false");
    realForm.append(
      "video",
      new File(
        [new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81])],
        "ekyc.webm",
        {
          type: "video/webm",
        }
      )
    );
    const realReq = new NextRequest("http://localhost/api/defend/verify", {
      method: "POST",
      body: realForm,
    });
    const realRes = await defendPost(realReq);
    const realJson = (await realRes.json()) as { verdict: string };
    expect(realRes.status).toBe(503);
    expect(realJson.verdict).toBe("UNVERIFIED");

    // Verify unauthenticated GET /api/audit returns 401
    const unauthListRes = await auditGet(
      new NextRequest("http://localhost/api/audit")
    );
    expect(unauthListRes.status).toBe(401);

    // Verify server hash chain integrity and tamper detection via /api/audit/verify

    const verifyRes = await auditVerifyGet(
      new NextRequest("http://localhost/api/audit/verify")
    );
    const verifyJson = (await verifyRes.json()) as {
      valid: boolean;
      totalEntries: number;
    };
    expect(verifyJson.valid).toBe(true);
    expect(verifyJson.totalEntries).toBe(2);

    // Tamper with SQLite audit_chain row and verify detection
    const db = getDb();
    db.prepare("UPDATE audit_chain SET payload_json = ? WHERE seq = 1").run(
      '{"tampered":true}'
    );

    const tamperedRes = await auditVerifyGet(
      new NextRequest("http://localhost/api/audit/verify")
    );
    const tamperedJson = (await tamperedRes.json()) as { valid: boolean };
    expect(tamperedJson.valid).toBe(false);
  });

  it("registers guests only, enforces RBAC/lockout/isolation, and supports password flows", async () => {
    const firstReg = await registerPost(
      new NextRequest("http://localhost/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          email: "admin@test.vn",
          password: "password123",
          displayName: "Admin One",
        }),
      })
    );
    expect(firstReg.status).toBe(201);
    const firstJson = (await firstReg.json()) as {
      user: { id: string; role: string };
    };
    // Registration NEVER creates admin automatically
    expect(firstJson.user.role).toBe("user");
    const adminCookie = firstReg.cookies.get("ds_session")?.value;
    expect(adminCookie).toBeTruthy();

    // Promote first user via server-side helper (same as scripts/create-admin.mjs)
    const promoted = updateUserAdmin(firstJson.user.id, { role: "admin" });
    expect(promoted.ok).toBe(true);

    const userReg = await registerPost(
      new NextRequest("http://localhost/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          email: "user@test.vn",
          password: "password123",
          displayName: "Normal User",
        }),
      })
    );
    expect(userReg.status).toBe(201);
    const userJson = (await userReg.json()) as {
      user: { id: string; role: string };
    };
    expect(userJson.user.role).toBe("user");
    const userCookie = userReg.cookies.get("ds_session")?.value;

    // Duplicate registration must NOT reveal whether email already exists
    const dupReg = await registerPost(
      new NextRequest("http://localhost/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          email: "user@test.vn",
          password: "password123",
          displayName: "Dup",
        }),
      })
    );
    expect(dupReg.status).toBe(400);
    const dupJson = (await dupReg.json()) as { error: string };
    expect(dupJson.error).not.toContain("đã được đăng ký");

    // Normal user gets 403 on admin endpoint
    const userAdminReq = new NextRequest("http://localhost/api/admin/overview");
    userAdminReq.cookies.set("ds_session", userCookie!);
    const userAdminRes = await adminGet(userAdminReq);
    expect(userAdminRes.status).toBe(403);

    // Admin gets 200 with user list & anonymized systemLogs
    const adminReq = new NextRequest("http://localhost/api/admin/overview");
    adminReq.cookies.set("ds_session", adminCookie!);
    const adminRes = await adminGet(adminReq);
    expect(adminRes.status).toBe(200);
    const adminJson = (await adminRes.json()) as {
      users: Array<{ id: string; email: string; role: string }>;
      systemLogs: Array<Record<string, unknown>>;
    };
    expect(adminJson.users.length).toBe(2);
    expect(Array.isArray(adminJson.systemLogs)).toBe(true);

    // Admin cannot self-demote
    const selfDemoteReq = new NextRequest("http://localhost/api/admin/overview", {
      method: "PATCH",
      body: JSON.stringify({
        userId: adminJson.users[0].id,
        role: "user",
      }),
    });
    selfDemoteReq.cookies.set("ds_session", adminCookie!);
    const selfDemoteRes = await adminPatch(selfDemoteReq);
    expect(selfDemoteRes.status).toBe(400);

    // Forgot password never reveals email existence
    const forgotRes = await forgotPwPost(
      new NextRequest("http://localhost/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: "nonexistent@test.vn" }),
      })
    );
    expect(forgotRes.status).toBe(200);

    // Change password works for logged-in guest
    const changeReq = new NextRequest("http://localhost/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({
        currentPassword: "password123",
        newPassword: "newpassword456",
      }),
    });
    changeReq.cookies.set("ds_session", userCookie!);
    const changeRes = await changePwPost(changeReq);
    expect(changeRes.status).toBe(200);

    // Login check with new password
    const loginRes = await loginPost(
      new NextRequest("http://localhost/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: "user@test.vn",
          password: "newpassword456",
        }),
      })
    );
    expect(loginRes.status).toBe(200);

    // Failed login lockout after 5 wrong attempts
    for (let i = 0; i < 5; i += 1) {
      await loginPost(
        new NextRequest("http://localhost/api/auth/login", {
          method: "POST",
          body: JSON.stringify({
            email: "user@test.vn",
            password: "wrongpassword",
          }),
        })
      );
    }
    const lockedOutRes = await loginPost(
      new NextRequest("http://localhost/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: "user@test.vn",
          password: "newpassword456",
        }),
      })
    );
    expect(lockedOutRes.status).toBe(429);

    // Admin locks guest account -> guest's session cookie is invalidated
    const lockUserReq = new NextRequest("http://localhost/api/admin/overview", {
      method: "PATCH",
      body: JSON.stringify({
        userId: userJson.user.id,
        locked: true,
      }),
    });
    lockUserReq.cookies.set("ds_session", adminCookie!);
    const lockUserRes = await adminPatch(lockUserReq);
    expect(lockUserRes.status).toBe(200);

    const lockedUserAuditReq = new NextRequest("http://localhost/api/audit");
    lockedUserAuditReq.cookies.set("ds_session", userCookie!);
    const lockedUserAuditRes = await auditGet(lockedUserAuditReq);
    expect(lockedUserAuditRes.status).toBe(401);

    // Admin unlocks guest account
    const unlockUserReq = new NextRequest("http://localhost/api/admin/overview", {
      method: "PATCH",
      body: JSON.stringify({
        userId: userJson.user.id,
        locked: false,
      }),
    });
    unlockUserReq.cookies.set("ds_session", adminCookie!);
    expect((await adminPatch(unlockUserReq)).status).toBe(200);

    // User A creates a simulated shield entry; User B cannot see it, Admin can
    const shieldFormA = new FormData();
    shieldFormA.append("epsilon", "0.03");
    shieldFormA.append("mockMode", "true");
    shieldFormA.append("image", createTestPngFile("a.png"));
    const shieldReqA = new NextRequest("http://localhost/api/shield/protect", {
      method: "POST",
      body: shieldFormA,
    });
    shieldReqA.cookies.set("ds_session", adminCookie!);
    const shieldResA = await shieldPost(shieldReqA);
    expect(shieldResA.status).toBe(200);

    const userAuditReq = new NextRequest("http://localhost/api/audit");
    userAuditReq.cookies.set("ds_session", userCookie!);
    const userAuditRes = await auditGet(userAuditReq);
    expect(userAuditRes.status).toBe(200);
    const userAuditJson = (await userAuditRes.json()) as { items: unknown[] };
    expect(userAuditJson.items.length).toBe(0);

    const adminAuditReq = new NextRequest("http://localhost/api/audit");
    adminAuditReq.cookies.set("ds_session", adminCookie!);
    const adminAuditRes = await auditGet(adminAuditReq);
    expect(adminAuditRes.status).toBe(200);
    const adminAuditJson = (await adminAuditRes.json()) as { items: unknown[] };
    expect(adminAuditJson.items.length).toBe(1);

    // Unauthenticated DELETE /api/privacy/data is rejected with 401; authenticated succeeds
    const unauthPrivacyRes = await privacyDelete(
      new NextRequest("http://localhost/api/privacy/data", { method: "DELETE" })
    );
    expect(unauthPrivacyRes.status).toBe(401);

    const authPrivacyReq = new NextRequest("http://localhost/api/privacy/data", {
      method: "DELETE",
    });
    authPrivacyReq.cookies.set("ds_session", userCookie!);
    const authPrivacyRes = await privacyDelete(authPrivacyReq);
    expect(authPrivacyRes.status).toBe(200);
  });

  it("blocks guests from all admin APIs, preserves original verdict on review, and makes admin logs immutable", async () => {
    const adminReg = await registerPost(
      new NextRequest("http://localhost/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          email: "ops-admin@test.vn",
          password: "password123",
          displayName: "Ops Admin",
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
          email: "guest-check@test.vn",
          password: "password123",
          displayName: "Guest Check",
        }),
      })
    );
    const guestJson = (await guestReg.json()) as { user: { id: string } };
    const guestCookie = guestReg.cookies.get("ds_session")!.value;

    // Seed an INCONCLUSIVE eKYC audit entry
    const caseEntry = appendServerAudit({
      ownerId: guestJson.user.id,
      type: "ekyc",
      status: "inconclusive",
      title: "Cần kiểm tra lại eKYC",
      subtitle: "Thiếu tín hiệu phụ",
      verification: {
        verdict: "INCONCLUSIVE",
        rppgScore: null,
        measuredBpm: null,
        avSyncScore: null,
        isVirtualCam: false,
        hashId: "",
        reason: "Thiếu tín hiệu phụ",
        challengeCode: "1234",
        createdAt: new Date().toISOString(),
        isSimulated: false,
        layers: {
          quality: { status: "pass", label: "Đủ sáng" },
          rppg: { status: "warn", label: "Tín hiệu yếu" },
        },
      },
    });

    // Unauthenticated requests get 401
    expect((await adminGet(new NextRequest("http://localhost/api/admin/overview"))).status).toBe(401);
    expect((await adminReviewsGet(new NextRequest("http://localhost/api/admin/reviews"))).status).toBe(401);
    expect((await adminActionsGet(new NextRequest("http://localhost/api/admin/actions"))).status).toBe(401);

    // Guest requests get 403 on ALL admin endpoints
    const guestReviewsReq = new NextRequest("http://localhost/api/admin/reviews");
    guestReviewsReq.cookies.set("ds_session", guestCookie);
    expect((await adminReviewsGet(guestReviewsReq)).status).toBe(403);

    const guestReviewsPostReq = new NextRequest("http://localhost/api/admin/reviews", {
      method: "POST",
      body: JSON.stringify({
        caseAuditId: caseEntry.id,
        decision: "PASS",
        note: "Khách tự duyệt",
      }),
    });
    guestReviewsPostReq.cookies.set("ds_session", guestCookie);
    expect((await adminReviewsPost(guestReviewsPostReq)).status).toBe(403);

    const guestActionsReq = new NextRequest("http://localhost/api/admin/actions");
    guestActionsReq.cookies.set("ds_session", guestCookie);
    expect((await adminActionsGet(guestActionsReq)).status).toBe(403);

    // Admin adds a NEW review record; original machine verdict must stay INCONCLUSIVE
    const reviewPostReq = new NextRequest("http://localhost/api/admin/reviews", {
      method: "POST",
      body: JSON.stringify({
        caseAuditId: caseEntry.id,
        decision: "FAKE",
        note: "Ghi nhận nghi ngờ phát lại sau kiểm tra chéo.",
      }),
    });
    reviewPostReq.cookies.set("ds_session", adminCookie);
    expect((await adminReviewsPost(reviewPostReq)).status).toBe(201);

    const afterAudit = listServerAudit("ekyc").find((i) => i.id === caseEntry.id);
    expect(afterAudit?.status).toBe("inconclusive");
    expect(afterAudit?.verification?.verdict).toBe("INCONCLUSIVE");

    // Admin locks guest user -> must be recorded in immutable admin-actions log
    const lockReq = new NextRequest("http://localhost/api/admin/overview", {
      method: "PATCH",
      body: JSON.stringify({ userId: guestJson.user.id, locked: true }),
    });
    lockReq.cookies.set("ds_session", adminCookie);
    expect((await adminPatch(lockReq)).status).toBe(200);

    const actionsReq = new NextRequest("http://localhost/api/admin/actions");
    actionsReq.cookies.set("ds_session", adminCookie);
    const actionsRes = await adminActionsGet(actionsReq);
    expect(actionsRes.status).toBe(200);
    const actionsJson = (await actionsRes.json()) as {
      actions: Array<{ action: string }>;
      chainReport: { valid: boolean; totalEntries: number };
    };
    expect(actionsJson.chainReport.valid).toBe(true);
    expect(actionsJson.chainReport.totalEntries).toBe(2);
    expect(actionsJson.actions.map((a) => a.action)).toContain("CASE_REVIEW_ADDED");
    expect(actionsJson.actions.map((a) => a.action)).toContain("USER_LOCK");

    // Edit / delete attempts from web are blocked with 405
    expect(adminReviewsPut().status).toBe(405);
    expect(adminReviewsPatch().status).toBe(405);
    expect(adminReviewsDelete().status).toBe(405);
    expect(adminActionsPost().status).toBe(405);
    expect(adminActionsPut().status).toBe(405);
    expect(adminActionsPatch().status).toBe(405);
    expect(adminActionsDelete().status).toBe(405);
  });
});
