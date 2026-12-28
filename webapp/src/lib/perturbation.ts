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
  psnr: number;
  width: number;
  height: number;
}

/**
 * Simulation-only fallback perturbation (NOT gradient-based FGSM/PGD).
 * Measures real pixel PSNR between original and perturbed buffers; does NOT
 * fabricate evasion scores.
 */
export function applySimulatedPerturbation(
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

  const original = new Uint8Array(rgba);
  const amplitude = Math.min(6.0, Math.max(1.0, epsilon * 255 * 0.09));
  const rand = mulberry32(0xf6a5 ^ sourceBuffer.length);

  let squaredErrorSum = 0;
  let channelCount = 0;

  for (let i = 0; i < rgba.length; i += 4) {
    const noise = (rand() * 2 - 1) * amplitude;
    for (let c = 0; c < 3; c += 1) {
      const perturbed = clampByte(original[i + c] + noise);
      rgba[i + c] = perturbed;
      const diff = perturbed - original[i + c];
      squaredErrorSum += diff * diff;
      channelCount += 1;
    }
  }

  const mse = channelCount > 0 ? squaredErrorSum / channelCount : 0;
  const psnr =
    mse > 0 ? 10 * Math.log10((255 * 255) / mse) : 99.0;

  const png = new PNG({ width, height });
  png.data = Buffer.from(rgba);
  const pngBuffer = PNG.sync.write(png, { deflateLevel: 3 });
  const digest = crypto.createHash("sha256").update(pngBuffer).digest("hex");

  return {
    pngBuffer,
    hashId: `0x${digest}`,
    psnr: Number(psnr.toFixed(2)),
    width,
    height,
  };
}
