// @vitest-environment node
import fs from "fs";
import os from "os";
import path from "path";
import { beforeEach, describe, expect, it } from "vitest";
import { appendServerAudit, listServerAudit, verifyServerAuditChain } from "@/lib/server-audit";
import { appendAdminAction, verifyAdminActionChain } from "@/lib/admin-store";
import { listAllUsers } from "@/lib/auth";
import {
  buildSubjectKey,
  checkEkycCooldown,
  recordSuspiciousEkycEvent,
  RISK_SHARED_IP_THRESHOLD_COUNT,
} from "@/lib/risk-response";

describe("SQLite WAL Concurrency, Legacy Migration & NAT Safety", () => {
  beforeEach(() => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-conc-test-"));
    process.env.AUDIT_DATA_DIR = tmpDir;
  });

  it("maintains unbroken SHA-256 hash chain under 25 concurrent appends", async () => {
    await Promise.all(
      Array.from({ length: 25 }, (_, i) =>
        Promise.resolve().then(() =>
          appendServerAudit({
            ownerId: `user-${i}`,
            type: i % 2 === 0 ? "ekyc" : "shield",
            status: "pass",
            title: `Entry ${i}`,
            subtitle: `Concurrent test ${i}`,
          })
        )
      )
    );

    const items = listServerAudit();
    expect(items.length).toBe(25);
    const report = verifyServerAuditChain();
    expect(report.valid).toBe(true);
    expect(report.totalEntries).toBe(25);

    await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        Promise.resolve().then(() =>
          appendAdminAction({
            action: "CASE_REVIEW_ADDED",
            adminId: "admin-1",
            adminEmail: "admin@test.vn",
            targetId: `case-${i}`,
            targetLabel: `Case ${i}`,
            detail: `Review ${i}`,
          })
        )
      )
    );
    const actReport = verifyAdminActionChain();
    expect(actReport.valid).toBe(true);
    expect(actReport.totalEntries).toBe(10);
  });

  it("automatically migrates legacy JSON files into SQLite without losing history", () => {
    const dir = process.env.AUDIT_DATA_DIR!;
    fs.writeFileSync(
      path.join(dir, "users.json"),
      JSON.stringify([
        {
          id: "u-legacy-1",
          email: "legacy@test.vn",
          displayName: "Legacy User",
          role: "user",
          locked: false,
          passwordHash: "aa:bb",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ]),
      "utf8"
    );

    const users = listAllUsers();
    expect(users.length).toBe(1);
    expect(users[0].email).toBe("legacy@test.vn");
  });

  it("isolates devices behind shared NAT/4G IP so one abuser does not lock neighbors", () => {
    const sharedIp = "203.0.113.88";
    const ipMasked = "203.0.113.x";
    const abuser = buildSubjectKey(null, ipMasked, "BotAgent/1.0 Linux");
    const neighbor = buildSubjectKey(null, ipMasked, "iPhone Safari 18");
    expect(abuser.subjectKey).not.toBe(neighbor.subjectKey);

    const now = Date.now();
    for (let i = 0; i < RISK_SHARED_IP_THRESHOLD_COUNT; i++) {
      recordSuspiciousEkycEvent({
        auditId: `nat-${i}`,
        hashId: `0xnat${i}`,
        ownerId: null,
        ip: sharedIp,
        deviceInfo: "BotAgent/1.0 Linux",
        isVirtualCam: true,
        nowMs: now + i * 1000,
        subjectKeyOverride: abuser.subjectKey,
      });
    }

    expect(checkEkycCooldown(abuser.subjectKey, now + 20_000).locked).toBe(true);
    expect(checkEkycCooldown(neighbor.subjectKey, now + 20_000).locked).toBe(false);
  });
});
