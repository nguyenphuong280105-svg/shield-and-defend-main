from __future__ import annotations

import io
import math
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from skimage.metrics import peak_signal_noise_ratio, structural_similarity

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app.defend_engine import _crop_with_scale, _get_minifasnet_session  # noqa: E402
from app.shield_engine import shield_engine  # noqa: E402


def compute_flatness_glare_metrics(frame_bgr: np.ndarray, box: tuple[int, int, int, int]) -> dict[str, float]:
    """Auxiliary physical spoof cues: specular glare ratio, straight bezel edge density, Laplacian texture variance."""
    x1, y1, x2, y2 = box
    h, w = frame_bgr.shape[:2]
    crop = frame_bgr[max(0, y1):min(h, y2), max(0, x1):min(w, x2)]
    if crop.size == 0:
        crop = frame_bgr
    hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
    # Specular screen/glossy paper reflection: very high value + low saturation
    glare_mask = (hsv[:, :, 2] >= 245) & (hsv[:, :, 1] <= 30)
    glare_ratio = float(np.mean(glare_mask))

    # Straight rectangular edge density on wider context around the face (phone/paper border)
    wide = _crop_with_scale(frame_bgr, box, scale=1.9)
    gray_wide = cv2.cvtColor(wide, cv2.COLOR_BGR2GRAY)
    edges = cv2.Canny(gray_wide, 60, 160)
    lines = cv2.HoughLinesP(
        edges,
        rho=1,
        theta=np.pi / 180.0,
        threshold=max(40, min(gray_wide.shape) // 4),
        minLineLength=max(40, min(gray_wide.shape) // 3),
        maxLineGap=10,
    )
    bezel_line_count = 0
    if lines is not None:
        for ln in lines:
            lx1, ly1, lx2, ly2 = np.asarray(ln).reshape(-1)[:4]
            angle = abs(math.degrees(math.atan2(ly2 - ly1, lx2 - lx1)))
            if angle < 8 or angle > 172 or abs(angle - 90) < 8:
                bezel_line_count += 1

    # High-frequency FFT ratio (moiré / halftone indicator)
    gray = cv2.cvtColor(cv2.resize(crop, (128, 128)), cv2.COLOR_BGR2GRAY).astype(np.float32)
    f = np.fft.fftshift(np.fft.fft2(gray))
    mag = np.log1p(np.abs(f))
    yy, xx = np.ogrid[:128, :128]
    dist = np.hypot(yy - 64, xx - 64)
    hf_energy = float(np.mean(mag[dist > 36]))
    lf_energy = float(np.mean(mag[(dist > 4) & (dist <= 36)])) + 1e-6
    hf_ratio = hf_energy / lf_energy

    return {
        "glare_ratio": round(glare_ratio, 4),
        "bezel_line_count": bezel_line_count,
        "hf_fft_ratio": round(hf_ratio, 4),
    }


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    img_path = ROOT / "backend" / "tests" / "fixtures" / "portrait_test.png"
    pil_orig = Image.open(img_path).convert("RGB")
    bgr = cv2.cvtColor(np.asarray(pil_orig), cv2.COLOR_RGB2BGR)
    h, w = bgr.shape[:2]

    # Detect face box with MTCNN
    shield_engine._ensure_models()
    box, angle = shield_engine._detect_face_and_angle(pil_orig)
    x1, y1, x2, y2 = box
    print(f"Fixture: {w}x{h}, face box: {box}, angle: {angle:.4f} rad")

    # Build 2D spoof variants
    # 1) Printed 2D: washed contrast, slight blur, paper grain
    printed = cv2.GaussianBlur(bgr, (5, 5), 1.2)
    printed = np.clip(printed.astype(np.float32) * 0.85 + 28.0, 0, 255).astype(np.uint8)
    # 2) Replay 2D: moiré horizontal stripes + specular glare bar + slight blue cast
    replay = bgr.copy().astype(np.float32)
    rows = np.arange(h)[:, None, None]
    replay += (np.sin(rows * 0.9) * 14.0)
    replay[:, :, 0] *= 1.08
    replay[int(h * 0.15):int(h * 0.25), int(w * 0.2):int(w * 0.7)] += 65.0
    replay = np.clip(replay, 0, 255).astype(np.uint8)
    # 3) Phone bezel replay 2D: face placed inside dark phone screen rectangle
    bezel = np.full_like(bgr, 22)
    pad = 80
    inner = cv2.resize(bgr, (w - 2 * pad, h - 2 * pad))
    bezel[pad:h - pad, pad:w - pad] = inner
    cv2.rectangle(bezel, (pad - 12, pad - 12), (w - pad + 12, h - pad + 12), (210, 210, 210), 4)
    # 4) Blank / dark
    blank = np.full_like(bgr, 235)
    dark = np.clip(bgr.astype(np.float32) * 0.18, 0, 255).astype(np.uint8)

    variants = {
        "clean": bgr,
        "printed_2d": printed,
        "replay_2d": replay,
        "bezel_phone_2d": bezel,
        "blank": blank,
        "dark": dark,
    }

    print("\n=== STEP 2: MiniFASNetV2 Multi-Scale Crop Comparison (index 0=print, 1=live, 2=replay) ===")
    sess = _get_minifasnet_session()
    scales = [1.0, 1.5, 2.0, 2.7]
    for name, frame in variants.items():
        scores = []
        for sc in scales:
            crop = _crop_with_scale(frame, box, scale=sc)
            resized = cv2.resize(crop, (80, 80)).astype(np.float32)
            inp = np.transpose(resized, (2, 0, 1))[None, ...]
            logits = sess.run(None, {"input": inp})[0][0]
            exp = np.exp(logits - np.max(logits))
            p = exp / (np.sum(exp) + 1e-12)
            scores.append((sc, float(p[1]), float(p[0]), float(p[2])))
        min_live = min(s[1] for s in scores)
        aux = compute_flatness_glare_metrics(frame, box)
        detail = " | ".join(f"{sc}x: live={lv:.4f}(p={pr:.3f},r={rp:.3f})" for sc, lv, pr, rp in scores)
        print(f"[{name:14s}] {detail} | MIN_live={min_live:.4f} | aux={aux}")

    print("\n=== STEP 3: Shield Face-Crop SSIM vs Full-Image SSIM (PGD-10) ===")
    img_bytes = img_path.read_bytes()
    orig_np = np.asarray(pil_orig, dtype=np.uint8)
    orig_face = orig_np[y1:y2, x1:x2]
    for eps in [0.008, 0.01, 0.015, 0.02, 0.03]:
        out = shield_engine.protect(img_bytes, epsilon=eps, method="PGD")
        adv_pil = Image.open(io.BytesIO(out.protected_png_bytes)).convert("RGB")
        adv_np = np.asarray(adv_pil, dtype=np.uint8)
        adv_face = adv_np[y1:y2, x1:x2]
        face_ssim = float(structural_similarity(orig_face, adv_face, channel_axis=2, data_range=255))
        face_psnr = float(peak_signal_noise_ratio(orig_face, adv_face, data_range=255))
        max_diff = int(np.max(np.abs(adv_np.astype(np.int16) - orig_np.astype(np.int16))))
        print(
            f"PGD eps={eps:.3f} | full_PSNR={out.psnr:.2f}dB full_SSIM={out.ssim:.4f} | "
            f"face_PSNR={face_psnr:.2f}dB face_SSIM={face_ssim:.4f} max_diff={max_diff} | "
            f"cos_before={out.similarity_before:.4f} cos_jpeg={out.similarity_after_jpeg:.4f} cos_resize={out.similarity_after_resize:.4f} | "
            f"evasion={out.evasion_score*100:.2f}% jpeg={out.jpeg_evasion_score*100:.2f}%"
        )


if __name__ == "__main__":
    main()
