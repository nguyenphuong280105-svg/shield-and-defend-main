// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { PNG } from "pngjs";
import { POST as healthPost } from "@/app/api/health/route";
import { POST as shieldPost } from "@/app/api/shield/protect/route";
import { POST as defendPost } from "@/app/api/defend/verify/route";

function createTestPngFile(name = "face.png"): File {
  const png = new PNG({ width: 8, height: 8 });
  png.data.fill(128);
  const buf = PNG.sync.write(png);
  return new File([new Uint8Array(buf)], name, { type: "image/png" });
}

describe("API Route Handlers", () => {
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

  it("POST /api/shield/protect validates epsilon and image signature, and protects PNG", async () => {
    const invalidForm = new FormData();
    invalidForm.append("epsilon", "0.25"); // out of 0.01..0.05 range
    invalidForm.append("image", createTestPngFile());
    const badReq = new NextRequest("http://localhost/api/shield/protect", {
      method: "POST",
      body: invalidForm,
    });
    const badRes = await shieldPost(badReq);
    expect(badRes.status).toBe(400);

    const fakeBytesForm = new FormData();
    fakeBytesForm.append("epsilon", "0.03");
    fakeBytesForm.append(
      "image",
      new File([new Uint8Array([1, 2, 3, 4])], "fake.png", {
        type: "image/png",
      })
    );
    const fakeReq = new NextRequest("http://localhost/api/shield/protect", {
      method: "POST",
      body: fakeBytesForm,
    });
    const fakeRes = await shieldPost(fakeReq);
    expect(fakeRes.status).toBe(415);

    const okForm = new FormData();
    okForm.append("epsilon", "0.03");
    okForm.append("mockMode", "true");
    okForm.append("image", createTestPngFile());
    const okReq = new NextRequest("http://localhost/api/shield/protect", {
      method: "POST",
      body: okForm,
    });
    const okRes = await shieldPost(okReq);
    const okJson = (await okRes.json()) as {
      hashId: string;
      epsilon: number;
      protectedImageUrl: string;
      usedMock: boolean;
    };
    expect(okRes.status).toBe(200);
    expect(okJson.epsilon).toBe(0.03);
    expect(okJson.usedMock).toBe(true);
    expect(okJson.hashId).toMatch(/^0x/);
    expect(okJson.protectedImageUrl).toMatch(/^data:image\/png;base64,/);
  });

  it("POST /api/defend/verify validates challenge_code and returns VerificationResult", async () => {
    const badForm = new FormData();
    badForm.append("challenge_code", "abc");
    badForm.append("device_info", "Test");
    const badReq = new NextRequest("http://localhost/api/defend/verify", {
      method: "POST",
      body: badForm,
    });
    const badRes = await defendPost(badReq);
    expect(badRes.status).toBe(400);

    const vcamForm = new FormData();
    vcamForm.append("challenge_code", "8492");
    vcamForm.append("device_info", "Chrome");
    vcamForm.append("mockMode", "true");
    vcamForm.append("is_virtual_cam_hint", "true");
    const vcamReq = new NextRequest("http://localhost/api/defend/verify", {
      method: "POST",
      body: vcamForm,
    });
    const vcamRes = await defendPost(vcamReq);
    const vcamJson = (await vcamRes.json()) as {
      verdict: string;
      isVirtualCam: boolean;
      challengeCode: string;
    };
    expect(vcamRes.status).toBe(200);
    expect(vcamJson.verdict).toBe("FAKE");
    expect(vcamJson.isVirtualCam).toBe(true);
    expect(vcamJson.challengeCode).toBe("8492");
  });
});
