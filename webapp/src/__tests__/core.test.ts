import { describe, expect, it } from "vitest";
import { PNG } from "pngjs";
import { generateChallengeCode, randomHex } from "@/lib/challenge";
import {
  estimateBpm,
  formatDateTime,
  formatPercent,
  formatRelativeTime,
  formatSpacedCode,
  truncateHash,
} from "@/lib/formatters";
import { applyFgsmPerturbation } from "@/lib/perturbation";
import {
  detectImageSignature,
  detectVirtualCameraLabel,
  validateBackendUrl,
} from "@/lib/validation";

describe("formatters & challenge", () => {
  it("generates 4-6 digit challenge codes and valid hex hashes", () => {
    for (let i = 0; i < 20; i += 1) {
      const code = generateChallengeCode();
      expect(code).toMatch(/^\d{4,6}$/);
    }
    const hex = randomHex(20);
    expect(hex).toMatch(/^0x[0-9a-f]{40}$/);
  });

  it("formats hashes, percentages, spaced codes, BPM, and dates", () => {
    expect(truncateHash("0x1234567890abcdef", 8, 4)).toBe("0x123456…cdef");
    expect(truncateHash("0x1234", 8, 4)).toBe("0x1234");
    expect(formatPercent(0.942)).toBe("94.2%");
    expect(formatPercent(1.5)).toBe("100.0%");
    expect(formatSpacedCode("8492")).toBe("8 4 9 2");
    expect(estimateBpm(0.5)).toBe(73);
    const dt = new Date(2026, 4, 16, 14, 5);
    expect(formatDateTime(dt)).toBe("16/05/2026 14:05");
    expect(formatRelativeTime(dt, new Date(dt.getTime() + 10_000))).toBe("Vừa xong");
    expect(formatRelativeTime(dt, new Date(dt.getTime() + 5 * 60_000))).toBe(
      "5 phút trước"
    );
  });
});

describe("validation helpers", () => {
  it("accepts valid http/https URLs and rejects unsafe or malformed URLs", () => {
    expect(validateBackendUrl("http://localhost:8000/").normalized).toBe(
      "http://localhost:8000"
    );
    expect(validateBackendUrl("https://api.example.com").valid).toBe(true);
    expect(validateBackendUrl("ftp://example.com").valid).toBe(false);
    expect(validateBackendUrl("http://user:pass@localhost:8000").valid).toBe(
      false
    );
    expect(validateBackendUrl("http://169.254.169.254/latest").valid).toBe(
      false
    );
    expect(validateBackendUrl("not-a-url").valid).toBe(false);
  });

  it("detects image magic bytes and virtual camera labels", () => {
    expect(
      detectImageSignature(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
      )
    ).toBe("image/png");
    expect(
      detectImageSignature(
        new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])
      )
    ).toBe("image/jpeg");
    expect(detectImageSignature(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]))).toBeNull();

    expect(detectVirtualCameraLabel("OBS Virtual Camera")).toBe(true);
    expect(detectVirtualCameraLabel("Integrated Webcam (04f2:b6d9)")).toBe(false);
  });
});

describe("FGSM perturbation", () => {
  it("perturbs PNG pixels and produces valid hashId, evasionScore, and PSNR", () => {
    const png = new PNG({ width: 16, height: 16 });
    for (let i = 0; i < png.data.length; i += 4) {
      png.data[i] = 120;
      png.data[i + 1] = 130;
      png.data[i + 2] = 140;
      png.data[i + 3] = 255;
    }
    const source = PNG.sync.write(png);
    const out = applyFgsmPerturbation(source, "image/png", 0.03);

    expect(out.hashId).toMatch(/^0x[0-9a-f]{64}$/);
    expect(out.evasionScore).toBeGreaterThanOrEqual(0.5);
    expect(out.evasionScore).toBeLessThanOrEqual(0.99);
    expect(out.psnr).toBeCloseTo(39.4, 1);

    const decodedOut = PNG.sync.read(out.pngBuffer);
    expect(decodedOut.width).toBe(16);
    expect(decodedOut.height).toBe(16);
    // At least some pixels should differ from original flat 120/130/140
    let changed = false;
    for (let i = 0; i < decodedOut.data.length; i += 4) {
      if (decodedOut.data[i] !== 120) {
        changed = true;
        break;
      }
    }
    expect(changed).toBe(true);
  });
});
