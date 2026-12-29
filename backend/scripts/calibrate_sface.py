from __future__ import annotations

import itertools
import sys
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
SFACE_PATH = ROOT / "backend" / "models" / "face_recognition_sface_2021dec.onnx"
ART_DIR = Path(
    r"C:\Users\nguye\.gemini\antigravity\brain\a4e93b27-e696-4814-a4bb-dd98474aa2e6"
)

PORTRAITS = [
    ("young_woman_studio", ROOT / "backend" / "tests" / "fixtures" / "portrait_test.png"),
    ("adult_man_studio", ART_DIR / "adult_man_studio_portrait_1798553920356.jpg"),
    ("black_woman_glasses", ART_DIR / "coffee_shop_portrait_1798557067325.jpg"),
    ("elderly_asian_man", ART_DIR / "elderly_east_asian_man_park_1798557068573.jpg"),
    ("older_euro_woman", ART_DIR / "older_european_woman_street_portrait_1798557073331.jpg"),
    ("bearded_bw_man", ART_DIR / "editorial_portrait_south_asian_man_1798557080522.jpg"),
]

_SFACE_TEMPLATE_5PTS = np.array(
    [
        [38.2946, 51.6963],
        [73.5318, 51.5014],
        [56.0252, 71.7366],
        [41.5493, 92.3655],
        [70.7299, 92.2041],
    ],
    dtype=np.float32,
)


def align_112(bgr: np.ndarray, fm) -> np.ndarray | None:
    h, w = bgr.shape[:2]
    res = fm.process(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
    if not res.multi_face_landmarks:
        return None
    lm = res.multi_face_landmarks[0].landmark
    pts5 = np.array(
        [
            [(lm[33].x + lm[133].x) * 0.5 * w, (lm[33].y + lm[133].y) * 0.5 * h],
            [(lm[362].x + lm[263].x) * 0.5 * w, (lm[362].y + lm[263].y) * 0.5 * h],
            [lm[1].x * w, lm[1].y * h],
            [lm[61].x * w, lm[61].y * h],
            [lm[291].x * w, lm[291].y * h],
        ],
        dtype=np.float32,
    )
    m, _ = cv2.estimateAffinePartial2D(pts5, _SFACE_TEMPLATE_5PTS, method=cv2.LMEDS)
    if m is None:
        return None
    return cv2.warpAffine(bgr, m, (112, 112), borderValue=0)


def make_same_person_variants(bgr: np.ndarray) -> list[tuple[str, np.ndarray]]:
    h, w = bgr.shape[:2]
    out: list[tuple[str, np.ndarray]] = []

    # 1) JPEG Q=40
    _, enc = cv2.imencode(".jpg", bgr, [int(cv2.IMWRITE_JPEG_QUALITY), 40])
    out.append(("jpeg_q40", cv2.imdecode(enc, cv2.IMREAD_COLOR)))

    # 2) Bright +25% / warm shift
    warm = bgr.astype(np.float32)
    warm[:, :, 2] *= 1.18
    warm[:, :, 1] *= 1.05
    warm += 18.0
    out.append(("warm_bright", np.clip(warm, 0, 255).astype(np.uint8)))

    # 3) Dim / cool shift (low light)
    dim = bgr.astype(np.float32) * 0.55
    dim[:, :, 0] *= 1.15
    out.append(("dim_cool", np.clip(dim, 0, 255).astype(np.uint8)))

    # 4) Slight blur (motion/defocus)
    out.append(("blur_sigma1.8", cv2.GaussianBlur(bgr, (5, 5), 1.8)))

    # 5) Roll tilt +12 degrees
    rot_m = cv2.getRotationMatrix2D((w * 0.5, h * 0.5), 12.0, 1.0)
    out.append(("tilt_12deg", cv2.warpAffine(bgr, rot_m, (w, h), borderMode=cv2.BORDER_REPLICATE)))

    # 6) Horizontal perspective warp (simulates mild head turn / yaw)
    src = np.float32([[0, 0], [w, 0], [0, h], [w, h]])
    dst = np.float32([[w * 0.08, h * 0.04], [w * 0.94, 0], [w * 0.06, h * 0.96], [w * 0.96, h]])
    pm = cv2.getPerspectiveTransform(src, dst)
    out.append(("yaw_warp", cv2.warpPerspective(bgr, pm, (w, h), borderMode=cv2.BORDER_REPLICATE)))

    # 7) Downscale 30% + upscale (low-res webcam)
    small = cv2.resize(bgr, (max(64, int(w * 0.3)), max(64, int(h * 0.3))))
    out.append(("low_res_30pct", cv2.resize(small, (w, h))))

    return out


def stats(vals: list[float]) -> str:
    arr = np.asarray(vals, dtype=np.float64)
    return (
        f"n={len(arr)} | min={arr.min():.4f} | mean={arr.mean():.4f} | "
        f"max={arr.max():.4f} | std={arr.std():.4f}"
    )


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    sfr = cv2.FaceRecognizerSF.create(str(SFACE_PATH), "")
    embs: dict[str, np.ndarray] = {}
    same_scores: list[float] = []
    same_details: list[str] = []

    with mp.solutions.face_mesh.FaceMesh(static_image_mode=True, max_num_faces=1) as fm:
        for name, path in PORTRAITS:
            bgr = cv2.imread(str(path))
            if bgr is None:
                print(f"[SKIP] Missing {path}")
                continue
            aligned = align_112(bgr, fm)
            if aligned is None:
                print(f"[SKIP] No face in {name}")
                continue
            feat = sfr.feature(aligned)
            embs[name] = feat

            # Generate same-person variants for the first 3 portraits (21 same-person pairs total)
            if name in ("young_woman_studio", "adult_man_studio", "black_woman_glasses"):
                for vname, vbgr in make_same_person_variants(bgr):
                    val = align_112(vbgr, fm)
                    if val is None:
                        continue
                    vfeat = sfr.feature(val)
                    sc = float(sfr.match(feat, vfeat, cv2.FaceRecognizerSF_FR_COSINE))
                    same_scores.append(sc)
                    same_details.append(f"  {name:20s} <-> {vname:14s}: {sc:.4f}")

    diff_scores: list[float] = []
    diff_details: list[str] = []
    for (n1, f1), (n2, f2) in itertools.combinations(embs.items(), 2):
        sc = float(sfr.match(f1, f2, cv2.FaceRecognizerSF_FR_COSINE))
        diff_scores.append(sc)
        diff_details.append(f"  {n1:20s} <-> {n2:20s}: {sc:.4f}")

    print("=== SAME-PERSON SCORES (cv2.FaceRecognizerSF, 5-pt aligned 112x112) ===")
    for line in same_details:
        print(line)
    print("SUMMARY:", stats(same_scores))

    print("\n=== DIFFERENT-PERSON SCORES (15 pairs across 6 diverse portraits) ===")
    for line in diff_details:
        print(line)
    print("SUMMARY:", stats(diff_scores))

    same_min = min(same_scores)
    diff_max = max(diff_scores)
    diff_p95 = float(np.percentile(diff_scores, 95))
    midpoint = (same_min + diff_max) / 2.0
    print("\n=== SEPARATION ANALYSIS ===")
    print(f"OpenCV Zoo LFW ref threshold : 0.3630")
    print(f"Max diff-person score        : {diff_max:.4f} (p95={diff_p95:.4f})")
    print(f"Min same-person score        : {same_min:.4f}")
    print(f"Gap (same_min - diff_max)    : {same_min - diff_max:.4f}")
    print(f"Midpoint (same_min+diff_max)/2: {midpoint:.4f}")

    # Sweep thresholds for TAR/FAR on this sample
    print("\n=== THRESHOLD SWEEP (sample only, NOT full LFW) ===")
    for th in [0.363, 0.45, 0.50, 0.55, 0.60, 0.65, 0.70]:
        frr = sum(1 for s in same_scores if s < th) / len(same_scores)
        far = sum(1 for d in diff_scores if d >= th) / len(diff_scores)
        print(f"  th={th:.3f} | FRR (reject same)={frr*100:5.1f}% | FAR (accept diff)={far*100:5.1f}%")


if __name__ == "__main__":
    main()
