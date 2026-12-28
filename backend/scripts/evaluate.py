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
    """
    Split into Dev set (threshold selection) and Held-out Test set (evaluation)
    across 10s, 20s, 30s and 4 scenario types:
      - bona_fide: realistic skin pulse (58..92 BPM) + speech/lip sync
      - screen_replay: screen flicker + weak aliased signal
      - printed_photo: flat static face + sensor noise
      - face_swap: no coherent rPPG + desynced mouth/audio
    """
    fs = 25.0
    rng_dev = np.random.default_rng(2026)
    rng_test = np.random.default_rng(9091)

    def _run_split(rng: np.random.Generator) -> dict:
        duration_stats = []
        all_scores_bona = []
        all_scores_attack = []
        attack_breakdown: dict[str, list[float]] = {
            "screen_replay": [],
            "printed_photo": [],
            "face_swap": [],
        }
        latencies_ms = []

        for dur in (10.0, 20.0, 30.0):
            t = np.arange(0, dur, 1.0 / fs)
            bona_scores = []
            attack_scores = []

            for _ in range(15):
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

            for kind in ("screen_replay", "printed_photo", "face_swap"):
                for _ in range(5):
                    if kind == "screen_replay":
                        flicker = 0.16 * np.sin(2.0 * np.pi * float(rng.uniform(0.8, 2.5)) * t)
                        noise_std = float(rng.uniform(0.35, 0.70))
                        r = 150.0 + flicker + rng.normal(0, noise_std, len(t))
                        g = 130.0 + flicker + rng.normal(0, noise_std, len(t))
                        b = 118.0 + flicker + rng.normal(0, noise_std, len(t))
                    elif kind == "printed_photo":
                        noise_std = float(rng.uniform(0.30, 0.65))
                        r = 148.0 + rng.normal(0, noise_std, len(t))
                        g = 128.0 + rng.normal(0, noise_std, len(t))
                        b = 115.0 + rng.normal(0, noise_std, len(t))
                    else:  # face_swap
                        drift = 0.08 * np.sin(2.0 * np.pi * 0.4 * t)
                        noise_std = float(rng.uniform(0.35, 0.80))
                        r = 155.0 + drift + rng.normal(0, noise_std, len(t))
                        g = 126.0 + rng.normal(0, noise_std, len(t))
                        b = 112.0 - drift + rng.normal(0, noise_std, len(t))

                    t0 = time.perf_counter()
                    _, _, _, sc = compute_rppg_pos_and_chrom(np.stack([r, g, b], axis=1), fs)
                    latencies_ms.append((time.perf_counter() - t0) * 1000.0)
                    attack_scores.append(sc)
                    all_scores_attack.append(sc)
                    attack_breakdown[kind].append(sc)

            duration_stats.append(
                {
                    "duration_sec": dur,
                    "bona_scores": bona_scores,
                    "attack_scores": attack_scores,
                }
            )

        return {
            "duration_stats": duration_stats,
            "all_bona": all_scores_bona,
            "all_attack": all_scores_attack,
            "attack_breakdown": attack_breakdown,
            "avg_rppg_ms": round(float(np.mean(latencies_ms)), 2),
        }

    dev = _run_split(rng_dev)
    # Select threshold on Dev set ONLY (minimizing |BPCER - APCER|)
    best_diff = 1.0
    selected_thresh = 0.50
    for th in np.linspace(0.20, 0.85, 66):
        bpcer = float(np.mean([s < th for s in dev["all_bona"]]))
        apcer = float(np.mean([s >= th for s in dev["all_attack"]]))
        if abs(bpcer - apcer) < best_diff:
            best_diff = abs(bpcer - apcer)
            selected_thresh = float(round(th, 2))

    # Evaluate selected threshold on held-out Test set
    test = _run_split(rng_test)
    test_durations = []
    for d in test["duration_stats"]:
        bpcer = float(np.mean([s < selected_thresh for s in d["bona_scores"]]))
        apcer = float(np.mean([s >= selected_thresh for s in d["attack_scores"]]))
        test_durations.append(
            {
                "duration_sec": d["duration_sec"],
                "bona_mean_score": round(float(np.mean(d["bona_scores"])), 4),
                "attack_mean_score": round(float(np.mean(d["attack_scores"])), 4),
                "bpcer": round(bpcer, 4),
                "apcer": round(apcer, 4),
            }
        )

    test_bpcer = float(np.mean([s < selected_thresh for s in test["all_bona"]]))
    test_apcer = float(np.mean([s >= selected_thresh for s in test["all_attack"]]))
    attack_apcer = {
        k: round(float(np.mean([s >= selected_thresh for s in vals])), 4)
        for k, vals in test["attack_breakdown"].items()
    }

    return {
        "dev_selected_threshold": selected_thresh,
        "test_overall_bpcer": round(test_bpcer, 4),
        "test_overall_apcer": round(test_apcer, 4),
        "test_attack_apcer": attack_apcer,
        "test_durations": test_durations,
        "avg_rppg_ms": test["avg_rppg_ms"],
    }


if __name__ == "__main__":
    report = {
        "shield": benchmark_shield(),
        "rppg": benchmark_rppg(),
    }
    print(json.dumps(report, indent=2))
