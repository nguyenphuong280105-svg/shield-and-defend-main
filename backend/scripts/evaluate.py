"""
Quantitative benchmark script for Stage 4 (EVALUATION.md).
Measures:
1. Shield FGSM vs PGD (VGGFace2 surrogate -> CASIA-WebFace transfer) before & after JPEG Q=85, PSNR, SSIM, latency.
2. Defend rPPG (POS/CHROM) across 10s, 20s, 30s durations -> APCER, BPCER, EER, processing time.
"""
from __future__ import annotations

import io
import json
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.defend_engine import compute_rppg_pos_and_chrom  # noqa: E402
from app.shield_engine import shield_engine  # noqa: E402


def make_synthetic_portrait(seed: int) -> bytes:
    rng = np.random.default_rng(seed)
    img = Image.new("RGB", (256, 256), (42, 66, 84))
    draw = ImageDraw.Draw(img)
    skin = (int(rng.integers(190, 230)), int(rng.integers(150, 185)), int(rng.integers(130, 165)))
    draw.ellipse([64, 44, 192, 204], fill=skin)
    # Eyes & mouth
    draw.ellipse([96, 102, 112, 114], fill=(35, 30, 28))
    draw.ellipse([144, 102, 160, 114], fill=(35, 30, 28))
    draw.arc([104, 145, 152, 175], start=10, end=170, fill=(150, 70, 70), width=4)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def benchmark_shield() -> list[dict]:
    results = []
    portrait_path = ROOT / "tests" / "fixtures" / "portrait_test.png"
    sample_png = portrait_path.read_bytes()
    for method in ("FGSM", "PGD"):
        for eps in (0.01, 0.02, 0.03, 0.05):
            out = shield_engine.protect(sample_png, epsilon=eps, method=method)
            results.append(
                {
                    "method": method,
                    "epsilon": eps,
                    "similarity_before": out.similarity_before,
                    "similarity_after_jpeg": out.similarity_after_jpeg,
                    "similarity_after_resize": out.similarity_after_resize,
                    "evasion_score": out.evasion_score,
                    "jpeg_evasion_score": out.jpeg_evasion_score,
                    "resize_evasion_score": out.resize_evasion_score,
                    "psnr": out.psnr,
                    "ssim": out.ssim,
                    "processing_ms": out.processing_ms,
                }
            )
    return results


def benchmark_rppg() -> dict:
    fs = 25.0
    rng = np.random.default_rng(2026)
    duration_stats = []

    all_scores_bona = []
    all_scores_attack = []
    latencies_ms = []

    for dur in (10.0, 20.0, 30.0):
        t = np.arange(0, dur, 1.0 / fs)
        bona_scores = []
        attack_scores = []

        # 20 bona fide trials (58..92 BPM with realistic noise)
        for _ in range(20):
            bpm = float(rng.uniform(58.0, 92.0))
            freq = bpm / 60.0
            noise_std = float(rng.uniform(0.18, 0.55))
            pulse = np.sin(2.0 * np.pi * freq * t)
            r = 165.0 + 0.35 * pulse + rng.normal(0, noise_std, len(t))
            g = 132.0 + 1.15 * pulse + rng.normal(0, noise_std, len(t))
            b = 112.0 + 0.45 * pulse + rng.normal(0, noise_std, len(t))
            t0 = time.perf_counter()
            _, _, _, sc = compute_rppg_pos_and_chrom(np.stack([r, g, b], axis=1), fs)
            latencies_ms.append((time.perf_counter() - t0) * 1000.0)
            bona_scores.append(sc)
            all_scores_bona.append(sc)

        # 20 presentation attack trials (flat photo / low-SNR screen flicker)
        for _ in range(20):
            flicker = 0.12 * np.sin(2.0 * np.pi * float(rng.uniform(0.8, 2.5)) * t)
            noise_std = float(rng.uniform(0.35, 0.75))
            r = 150.0 + flicker + rng.normal(0, noise_std, len(t))
            g = 128.0 + flicker + rng.normal(0, noise_std, len(t))
            b = 115.0 + flicker + rng.normal(0, noise_std, len(t))
            t0 = time.perf_counter()
            _, _, _, sc = compute_rppg_pos_and_chrom(np.stack([r, g, b], axis=1), fs)
            latencies_ms.append((time.perf_counter() - t0) * 1000.0)
            attack_scores.append(sc)
            all_scores_attack.append(sc)

        thresh = 0.45
        bpcer = float(np.mean([s < thresh for s in bona_scores]))
        apcer = float(np.mean([s >= thresh for s in attack_scores]))
        duration_stats.append(
            {
                "duration_sec": dur,
                "bona_mean_score": round(float(np.mean(bona_scores)), 4),
                "attack_mean_score": round(float(np.mean(attack_scores)), 4),
                "bpcer_at_0_45": round(bpcer, 4),
                "apcer_at_0_45": round(apcer, 4),
            }
        )

    # Compute EER across thresholds
    best_diff = 1.0
    eer = 1.0
    best_thresh = 0.45
    for th in np.linspace(0.05, 0.95, 91):
        bpcer = float(np.mean([s < th for s in all_scores_bona]))
        apcer = float(np.mean([s >= th for s in all_scores_attack]))
        diff = abs(bpcer - apcer)
        if diff < best_diff:
            best_diff = diff
            eer = (bpcer + apcer) / 2.0
            best_thresh = float(th)

    return {
        "durations": duration_stats,
        "eer": round(eer, 4),
        "eer_threshold": round(best_thresh, 2),
        "avg_rppg_ms": round(float(np.mean(latencies_ms)), 2),
    }


if __name__ == "__main__":
    report = {
        "shield": benchmark_shield(),
        "rppg": benchmark_rppg(),
    }
    print(json.dumps(report, indent=2))
