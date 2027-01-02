from __future__ import annotations

import csv
import io
import json
import sys
import time
import argparse
from collections import defaultdict
from pathlib import Path

import cv2
import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image, ImageFilter
from skimage.metrics import peak_signal_noise_ratio, structural_similarity
from sklearn.datasets import fetch_lfw_people

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"
sys.path.insert(0, str(BACKEND))

from app.defend_engine import align_face_5pts_112  # noqa: E402
from app.shield_engine import shield_engine  # noqa: E402


def load_config(path: Path | None = None) -> dict:
    path = path or (BACKEND / "shield_benchmark.json")
    return json.loads(path.read_text(encoding="utf-8"))


def cosine(a: np.ndarray, b: np.ndarray) -> float:
    denominator = (np.linalg.norm(a) * np.linalg.norm(b)) + 1e-12
    return float(np.dot(a, b) / denominator)


def transform_image(pil: Image.Image, name: str, config: dict) -> Image.Image:
    image = pil.convert("RGB")
    if name == "original":
        return image
    if name == "jpeg85":
        buf = io.BytesIO()
        image.save(buf, format="JPEG", quality=int(config["jpeg_quality"]))
        return Image.open(io.BytesIO(buf.getvalue())).convert("RGB")
    if name == "resize50":
        size = (
            max(32, int(round(image.width * float(config["resize_scale"])))),
            max(32, int(round(image.height * float(config["resize_scale"])))),
        )
        restored = image.resize(size, Image.Resampling.BILINEAR)
        return restored.resize(image.size, Image.Resampling.BILINEAR)
    if name == "blur":
        return image.filter(
            ImageFilter.GaussianBlur(float(config["blur_radius"]))
        )
    if name == "crop":
        fraction = float(config["crop_fraction"])
        width = max(16, int(round(image.width * fraction)))
        height = max(16, int(round(image.height * fraction)))
        left = (image.width - width) // 2
        top = (image.height - height) // 2
        cropped = image.crop((left, top, left + width, top + height))
        return cropped.resize(image.size, Image.Resampling.BILINEAR)
    raise ValueError(f"Unknown transform: {name}")


def facenet_embedder(model, device: torch.device):
    def embed(pil: Image.Image) -> np.ndarray | None:
        try:
            box, angle = shield_engine._detect_face_and_angle(pil)
            roi = shield_engine._pil_to_tensor(pil.crop(box), device)
            face = shield_engine._align_roi_to_160(roi, angle)
            with torch.no_grad():
                embedding = F.normalize(model(face), dim=1).squeeze(0)
            return embedding.detach().cpu().numpy()
        except Exception:
            return None

    return embed


def sface_embedder():
    model_path = BACKEND / "models" / "face_recognition_sface_2021dec.onnx"
    if not model_path.exists():
        return None
    recognizer = cv2.FaceRecognizerSF.create(str(model_path), "")
    def embed(pil: Image.Image) -> np.ndarray | None:
        rgb = cv2.cvtColor(np.asarray(pil.convert("RGB")), cv2.COLOR_RGB2BGR)
        boxes, probs, landmarks = shield_engine._mtcnn.detect(
            pil, landmarks=True
        )
        if (
            boxes is None
            or len(boxes) == 0
            or probs is None
            or float(probs[0]) < 0.80
            or landmarks is None
            or len(landmarks) == 0
        ):
            return None
        pts5 = np.asarray(landmarks[0], dtype=np.float32)
        if pts5.shape != (5, 2):
            return None
        face112 = align_face_5pts_112(rgb, pts5)
        return recognizer.feature(face112).reshape(-1).astype(np.float32)

    return embed


def select_threshold(
    positive_scores: list[float],
    negative_scores: list[float],
    target_far: float,
) -> tuple[float | None, float, float]:
    if not positive_scores or not negative_scores:
        return None, float("nan"), float("nan")

    best_threshold = None
    best_frr = float("inf")
    best_far = float("inf")
    best_tpr = 0.0
    for threshold in np.linspace(-1.0, 1.0, 2001):
        far = float(np.mean([score >= threshold for score in negative_scores]))
        frr = float(np.mean([score < threshold for score in positive_scores]))
        tpr = 1.0 - frr
        if far <= target_far and tpr >= best_tpr:
            best_threshold = float(threshold)
            best_frr = frr
            best_far = far
            best_tpr = tpr
    if best_threshold is None:
        threshold = float(np.percentile(negative_scores, target_far * 100.0))
        far = float(np.mean([score >= threshold for score in negative_scores]))
        frr = float(np.mean([score < threshold for score in positive_scores]))
        best_threshold = threshold
        best_far = far
        best_frr = frr
    return best_threshold, best_far, best_frr


def mean_std(values: list[float]) -> tuple[float | None, float | None]:
    if not values:
        return None, None
    return float(np.mean(values)), float(np.std(values))


def create_pairs(names: np.ndarray) -> tuple[list[int], list[int], list[tuple[int, int]], list[tuple[int, int]]]:
    positive: list[tuple[int, int]] = []
    negative: list[tuple[int, int]] = []
    by_name: dict[str, list[int]] = defaultdict(list)
    for index, name in enumerate(names.tolist()):
        by_name[str(name)].append(index)

    for indices in by_name.values():
        for i in range(len(indices)):
            for j in range(i + 1, len(indices)):
                positive.append((indices[i], indices[j]))

    indices = list(range(len(names)))
    for i in indices:
        for j in indices:
            if i < j and names[i] != names[j]:
                negative.append((i, j))
                if len(negative) >= max(100, len(positive) * 2):
                    break
        if len(negative) >= max(100, len(positive) * 2):
            break
    return [], [], positive, negative


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--config",
        type=Path,
        default=BACKEND / "shield_benchmark.json",
    )
    args = parser.parse_args()
    config = load_config(args.config)
    np.random.seed(int(config["seed"]))
    torch.manual_seed(int(config["seed"]))

    data_home = ROOT / config["lfw_data_home"]
    data_home.mkdir(parents=True, exist_ok=True)
    try:
        lfw = fetch_lfw_people(
            min_faces_per_person=2,
            resize=1.0,
            color=True,
            funneled=True,
            data_home=str(data_home),
        )
    except Exception as exc:
        print(f"Không tải được LFW: {exc}")
        print("CSV: chưa đo")
        return

    count = min(int(config["lfw_images"]), len(lfw.images))
    indices_by_name: dict[str, list[int]] = defaultdict(list)
    for index, target in enumerate(lfw.target.tolist()):
        name = str(lfw.target_names[target])
        indices_by_name[name].append(index)

    selected_indices = []
    for name in lfw.target_names:
        name_indices = indices_by_name[str(name)]
        for index in name_indices[:2]:
            if len(selected_indices) >= count:
                break
            selected_indices.append(index)
        if len(selected_indices) >= count:
            break

    if len(selected_indices) < count:
        remaining = [i for i in range(len(lfw.images)) if i not in selected_indices]
        selected_indices.extend(remaining[: count - len(selected_indices)])

    images = []
    names = []
    for index in selected_indices:
        arr = lfw.images[index]
        images.append(Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), mode="RGB"))
        names.append(str(lfw.target_names[lfw.target[index]]))
    names_array = np.asarray(names)

    shield_engine._ensure_models()
    assert shield_engine._surrogate is not None
    assert shield_engine._transfer is not None
    if shield_engine._mtcnn is None:
        raise RuntimeError("MTCNN chưa được khởi tạo")

    models = {
        "facenet_vggface2": facenet_embedder(shield_engine._surrogate, shield_engine._device),
        "facenet_casia": facenet_embedder(shield_engine._transfer, shield_engine._device),
    }
    sface_embed = sface_embedder()
    if sface_embed is not None:
        models["sface"] = sface_embed

    threshold_rows = []
    thresholds: dict[str, float] = {}
    _, _, positive_pairs, negative_pairs = create_pairs(names_array)

    for model_name, embed in models.items():
        positive_scores = []
        negative_scores = []
        for i, j in positive_pairs:
            a = embed(images[i])
            b = embed(images[j])
            if a is not None and b is not None:
                positive_scores.append(cosine(a, b))
        for i, j in negative_pairs:
            a = embed(images[i])
            b = embed(images[j])
            if a is not None and b is not None:
                negative_scores.append(cosine(a, b))
        threshold, far, frr = select_threshold(
            positive_scores, negative_scores, float(config["far"])
        )
        if threshold is not None:
            thresholds[model_name] = threshold
        threshold_rows.append(
            {
                "model": model_name,
                "target_far": float(config["far"]),
                "threshold": threshold if threshold is not None else "chưa đo",
                "measured_far": far if np.isfinite(far) else "chưa đo",
                "measured_frr": frr if np.isfinite(frr) else "chưa đo",
                "positive_pairs": len(positive_scores),
                "negative_pairs": len(negative_scores),
            }
        )

    lpips_fn = None
    try:
        import lpips
        original_torch_load = torch.load

        def compat_lpips_load(*args, **kwargs):
            kwargs.setdefault("weights_only", False)
            return original_torch_load(*args, **kwargs)

        torch.load = compat_lpips_load
        try:
            lpips_fn = lpips.LPIPS(net="alex").to(
                shield_engine._device
            ).eval()
        finally:
            torch.load = original_torch_load
    except Exception:
        lpips_fn = None

    output_dir = ROOT / config["output_dir"]
    output_dir.mkdir(parents=True, exist_ok=True)
    rows = []
    timing = []

    for method in config["methods"]:
        for epsilon in config["epsilons"]:
            for image_index, source in enumerate(images):
                buf = io.BytesIO()
                source.save(buf, format="PNG")
                started = time.perf_counter()
                try:
                    protected = shield_engine.protect(
                        buf.getvalue(),
                        epsilon=float(epsilon),
                        method=method,
                        seed=int(config["seed"]) + image_index,
                    )
                    protected_pil = Image.open(
                        io.BytesIO(protected.protected_png_bytes)
                    ).convert("RGB")
                except Exception as exc:
                    for model_name in models:
                        rows.append(
                            {
                                "seed": int(config["seed"]),
                                "lfw_images": count,
                                "sample": image_index,
                                "method": method,
                                "epsilon": float(epsilon),
                                "transform": "all",
                                "model": model_name,
                                "cosine": "chưa đo",
                                "evasion": "chưa đo",
                                "threshold": thresholds.get(model_name, "chưa đo"),
                                "psnr": "chưa đo",
                                "ssim": "chưa đo",
                                "lpips": "chưa đo",
                                "processing_ms": "chưa đo",
                                "error": str(exc),
                            }
                        )
                    continue
                timing.append((time.perf_counter() - started) * 1000.0)

                orig_np = np.asarray(source, dtype=np.uint8)
                adv_np = np.asarray(protected_pil, dtype=np.uint8)
                psnr = float(
                    peak_signal_noise_ratio(orig_np, adv_np, data_range=255)
                )
                ssim = float(
                    structural_similarity(
                        orig_np, adv_np, channel_axis=2, data_range=255
                    )
                )
                lpips_score = "chưa đo"
                if lpips_fn is not None:
                    try:
                        import lpips as lpips_module

                        a = torch.from_numpy(
                            np.asarray(source, dtype=np.float32).copy()
                        ).permute(2, 0, 1).unsqueeze(0)
                        b = torch.from_numpy(
                            np.asarray(protected_pil, dtype=np.float32).copy()
                        ).permute(2, 0, 1).unsqueeze(0)
                        a = (a / 127.5 - 1.0).to(shield_engine._device)
                        b = (b / 127.5 - 1.0).to(shield_engine._device)
                        lpips_score = float(lpips_fn(a, b).item())
                    except Exception:
                        lpips_score = "chưa đo"

                for transform_name in config["transform_names"]:
                    protected_view = transform_image(
                        protected_pil, transform_name, config
                    )
                    source_view = transform_image(
                        source, transform_name, config
                    )
                    for model_name, embed in models.items():
                        before = embed(source_view)
                        after = embed(protected_view)
                        if before is None or after is None:
                            cosine_value = "chưa đo"
                            evasion = "chưa đo"
                        else:
                            cosine_value = cosine(before, after)
                            threshold = thresholds.get(model_name)
                            evasion = (
                                cosine_value < threshold
                                if threshold is not None
                                else "chưa đo"
                            )
                        rows.append(
                            {
                                "seed": int(config["seed"]),
                                "lfw_images": count,
                                "sample": image_index,
                                "method": method,
                                "epsilon": float(epsilon),
                                "transform": transform_name,
                                "model": model_name,
                                "cosine": cosine_value,
                                "evasion": evasion,
                                "threshold": thresholds.get(
                                    model_name, "chưa đo"
                                ),
                                "psnr": psnr,
                                "ssim": ssim,
                                "lpips": lpips_score,
                                "processing_ms": protected.processing_ms,
                                "error": "",
                            }
                        )

    csv_path = output_dir / "shield_benchmark.csv"
    if rows:
        fieldnames = list(rows[0].keys())
        with csv_path.open("w", newline="", encoding="utf-8") as file:
            writer = csv.DictWriter(file, fieldnames=fieldnames)
            writer.writeheader()
            writer.writerows(rows)

    summary = {}
    for method in config["methods"]:
        for epsilon in config["epsilons"]:
            key = f"{method}@{epsilon}"
            summary[key] = {}
            for model_name in models:
                evasion_values = [
                    float(row["evasion"])
                    for row in rows
                    if row["method"] == method
                    and float(row["epsilon"]) == float(epsilon)
                    and row["model"] == model_name
                    and isinstance(row["evasion"], (bool, np.bool_))
                ]
                cosine_values = [
                    float(row["cosine"])
                    for row in rows
                    if row["method"] == method
                    and float(row["epsilon"]) == float(epsilon)
                    and row["model"] == model_name
                    and isinstance(row["cosine"], (float, np.floating))
                ]
                evasion_mean = (
                    float(np.mean(evasion_values)) if evasion_values else None
                )
                cosine_mean, cosine_std = mean_std(cosine_values)
                summary[key][model_name] = {
                    "evasion_mean": evasion_mean,
                    "cosine_mean": cosine_mean,
                    "cosine_std": cosine_std,
                }

    md_path = output_dir / "shield_benchmark.md"
    lines = [
        "# Shield benchmark",
        "",
        f"- Seed: `{config['seed']}`",
        f"- LFW images: `{count}`",
        f"- Target FAR: `{config['far']}`",
        "- Methods: `" + "`, `".join(config["methods"]) + "`",
        "- Epsilons: `" + "`, `".join(str(x) for x in config["epsilons"]) + "`",
        "",
        "| Method | epsilon | Model | Evasion mean | Cosine mean | Cosine std |",
        "|---|---:|---|---:|---:|---:|",
    ]
    for key, model_summary in summary.items():
        method, epsilon = key.rsplit("@", 1)
        for model_name, stats in model_summary.items():
            evasion = stats["evasion_mean"]
            cosine_mean = stats["cosine_mean"]
            cosine_std = stats["cosine_std"]
            lines.append(
                "| "
                + " | ".join(
                    [
                        method,
                        epsilon,
                        model_name,
                        "chưa đo" if evasion is None else f"{evasion:.4f}",
                        "chưa đo"
                        if cosine_mean is None
                        else f"{cosine_mean:.4f}",
                        "chưa đo"
                        if cosine_std is None
                        else f"{cosine_std:.4f}",
                    ]
                )
                + " |"
            )
    md_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    threshold_path = output_dir / "thresholds.json"
    threshold_path.write_text(
        json.dumps(threshold_rows, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    try:
        import matplotlib.pyplot as plt

        fig, axes = plt.subplots(
            len(models), 1, figsize=(10, 4 * len(models)), squeeze=False
        )
        for row_index, model_name in enumerate(models):
            axis = axes[row_index, 0]
            for method in config["methods"]:
                means = []
                for epsilon in config["epsilons"]:
                    stats = summary[f"{method}@{epsilon}"][model_name]
                    means.append(
                        stats["evasion_mean"]
                        if stats["evasion_mean"] is not None
                        else 0.0
                    )
                axis.plot(config["epsilons"], means, marker="o", label=method)
            axis.set_title(model_name)
            axis.set_xlabel("epsilon")
            axis.set_ylabel("Evasion mean")
            axis.grid(True, alpha=0.25)
            axis.legend()
        fig.tight_layout()
        fig.savefig(output_dir / "shield_benchmark.png", dpi=160)
        plt.close(fig)
    except Exception as exc:
        print(f"Không tạo được biểu đồ: {exc}")

    print(
        json.dumps(
            {
                "csv": str(csv_path),
                "markdown": str(md_path),
                "thresholds": str(threshold_path),
                "chart": str(output_dir / "shield_benchmark.png"),
                "lfw_images": count,
                "rows": len(rows),
                "average_processing_ms": (
                    round(float(np.mean(timing)), 2) if timing else "chưa đo"
                ),
            },
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
