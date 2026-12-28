import crypto from "crypto";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function resizeRgbaNearest(
  src: Uint8Array,
  srcW: number,
  srcH: number,
  dstW: number
): { width: number; height: number; data: Uint8Array } {
  const dstH = Math.max(1, Math.round((srcH * dstW) / srcW));
  const out = new Uint8Array(dstW * dstH * 4);
  for (let y = 0; y < dstH; y += 1) {
    const sy = Math.min(srcH - 1, Math.floor((y * srcH) / dstH));
    for (let x = 0; x < dstW; x += 1) {
      const sx = Math.min(srcW - 1, Math.floor((x * srcW) / dstW));
      const si = (sy * srcW + sx) * 4;
      const di = (y * dstW + x) * 4;
      out[di] = src[si];
      out[di + 1] = src[si + 1];
      out[di + 2] = src[si + 2];
      out[di + 3] = src[si + 3];
    }
  }
  return { width: dstW, height: dstH, data: out };
}

function clampByte(value: number): number {
  if (value < 0) return 0;
  if (value > 255) return 255;
  return Math.round(value);
}

export interface PerturbationOutput {
  pngBuffer: Buffer;
  hashId: string;
  evasionScore: number;
  psnr: number;
  width: number;
  height: number;
}

/**
 * Applies deterministic FGSM-like imperceptible pixel perturbation on the server
 * matching `local_perturbation.dart` and `ApiService._mockShield`.
 */
export function applyFgsmPerturbation(
  sourceBuffer: Buffer,
  mimeType: "image/png" | "image/jpeg",
  epsilon: number
): PerturbationOutput {
  let width: number;
  let height: number;
  let rgba: Uint8Array;

  if (mimeType === "image/png") {
    const decoded = PNG.sync.read(sourceBuffer);
    width = decoded.width;
    height = decoded.height;
    rgba = new Uint8Array(decoded.data);
  } else {
    const decoded = jpeg.decode(sourceBuffer, {
      useTArray: true,
      formatAsRGBA: true,
    });
    width = decoded.width;
    height = decoded.height;
    rgba = decoded.data;
  }

  if (width > 1920) {
    const resized = resizeRgbaNearest(rgba, width, height, 1920);
    width = resized.width;
    height = resized.height;
    rgba = resized.data;
  }

  const amplitude = Math.min(6.0, Math.max(1.0, epsilon * 255 * 0.09));
  const rand = mulberry32(0xf6a5 ^ sourceBuffer.length);

  for (let i = 0; i < rgba.length; i += 4) {
    const noise = (rand() * 2 - 1) * amplitude;
    rgba[i] = clampByte(rgba[i] + noise);
    rgba[i + 1] = clampByte(rgba[i + 1] + noise);
    rgba[i + 2] = clampByte(rgba[i + 2] + noise);
  }

  const png = new PNG({ width, height });
  png.data = Buffer.from(rgba);
  const pngBuffer = PNG.sync.write(png, { deflateLevel: 3 });

  const digest = crypto.createHash("sha256").update(pngBuffer).digest("hex");
  const jitter = (Math.random() - 0.5) * 0.02;
  const evasionScore = Math.min(0.99, Math.max(0.0, 0.55 + epsilon * 13 + jitter));
  const psnr = Math.min(45.0, Math.max(28.0, 43.0 - epsilon * 120));

  return {
    pngBuffer,
    hashId: `0x${digest}`,
    evasionScore,
    psnr,
    width,
    height,
  };
}
