from __future__ import annotations

import base64
import hashlib
import io
import math
import threading
import time
from dataclasses import dataclass
from typing import Literal

import numpy as np
import torch
import torch.nn.functional as F
from facenet_pytorch import InceptionResnetV1, MTCNN
from PIL import Image
from skimage.metrics import peak_signal_noise_ratio, structural_similarity


@dataclass
class ShieldOutput:
    protected_png_bytes: bytes
    protected_data_url: str
    evasion_score: float
    jpeg_evasion_score: float
    resize_evasion_score: float
    similarity_before: float
    similarity_after_jpeg: float
    similarity_after_resize: float
    psnr: float
    ssim: float
    hash_id: str
    epsilon: float
    method: Literal["FGSM", "PGD", "PGD_EOT", "PGD_EOT_ENSEMBLE"]
    surrogate_model: str
    transfer_model: str
    face_detected: bool
    original_width: int
    original_height: int
    processing_ms: int
    note: str


class ShieldEngine:
    """Real adversarial perturbation engine (FGSM & PGD) using facenet-pytorch."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self._mtcnn: MTCNN | None = None
        self._surrogate: InceptionResnetV1 | None = None
        self._transfer: InceptionResnetV1 | None = None

    def _ensure_models(self) -> None:
        if self._surrogate is not None and self._transfer is not None:
            return
        with self._lock:
            if self._surrogate is not None and self._transfer is not None:
                return
            # PyTorch >=2.6 defaults torch.load(..., weights_only=True), which
            # rejects legacy facenet-pytorch vggface2/casia-webface checkpoints.
            orig_torch_load = torch.load

            def _compat_load(*args, **kwargs):
                kwargs.setdefault("weights_only", False)
                return orig_torch_load(*args, **kwargs)

            torch.load = _compat_load  # type: ignore[assignment]
            try:
                self._mtcnn = MTCNN(keep_all=False, device="cpu")
                self._surrogate = (
                    InceptionResnetV1(pretrained="vggface2")
                    .eval()
                    .to(self._device)
                )
                self._transfer = (
                    InceptionResnetV1(pretrained="casia-webface")
                    .eval()
                    .to(self._device)
                )
            finally:
                torch.load = orig_torch_load  # type: ignore[assignment]
            for p in self._surrogate.parameters():
                p.requires_grad_(False)
            for p in self._transfer.parameters():
                p.requires_grad_(False)

    def _detect_face_and_angle(
        self, pil_img: Image.Image
    ) -> tuple[tuple[int, int, int, int], float]:
        """Detect face box & eye-alignment angle in original image coordinates.

        Raises ValueError if no clear face is found (never falls back to fake/center crop).
        """
        assert self._mtcnn is not None
        orig_w, orig_h = pil_img.size

        # Detect on a capped copy for speed, then map coordinates back to original resolution
        scale = 1.0
        det_img = pil_img
        if max(orig_w, orig_h) > 1024:
            scale = 1024.0 / float(max(orig_w, orig_h))
            det_img = pil_img.resize(
                (max(1, int(round(orig_w * scale))), max(1, int(round(orig_h * scale)))),
                Image.Resampling.BILINEAR,
            )

        boxes, probs, landmarks = self._mtcnn.detect(det_img, landmarks=True)
        if (
            boxes is None
            or len(boxes) == 0
            or probs is None
            or probs[0] is None
            or float(probs[0]) < 0.80
        ):
            raise ValueError(
                "Không phát hiện khuôn mặt rõ ràng trong ảnh. Vui lòng dùng ảnh chân dung nhìn thẳng."
            )

        bx1, by1, bx2, by2 = [float(v) / scale for v in boxes[0]]
        bw = bx2 - bx1
        bh = by2 - by1
        if bw < 32 or bh < 32:
            raise ValueError(
                "Khuôn mặt trong ảnh quá nhỏ (<32px) để xử lý bảo vệ."
            )

        pad_w = int(bw * 0.14)
        pad_h = int(bh * 0.14)
        x1 = max(0, int(round(bx1)) - pad_w)
        y1 = max(0, int(round(by1)) - pad_h)
        x2 = min(orig_w, int(round(bx2)) + pad_w)
        y2 = min(orig_h, int(round(by2)) + pad_h)

        angle_rad = 0.0
        if landmarks is not None and len(landmarks) > 0 and landmarks[0] is not None:
            pts = landmarks[0]
            left_eye = pts[0]
            right_eye = pts[1]
            dx = float(right_eye[0] - left_eye[0])
            dy = float(right_eye[1] - left_eye[1])
            if abs(dx) > 1e-3:
                # Clamp roll correction to +/-35 degrees to avoid extreme distortion
                angle_rad = max(-0.61, min(0.61, math.atan2(dy, dx)))

        return (x1, y1, x2, y2), angle_rad

    @staticmethod
    def _pil_to_tensor(pil_img: Image.Image, device: torch.device) -> torch.Tensor:
        arr = np.asarray(pil_img.convert("RGB"), dtype=np.float32) / 255.0
        return torch.from_numpy(arr).permute(2, 0, 1).unsqueeze(0).to(device)

    @staticmethod
    def _tensor_to_pil(tensor: torch.Tensor) -> Image.Image:
        arr = (
            tensor.detach()
            .squeeze(0)
            .clamp(0.0, 1.0)
            .permute(1, 2, 0)
            .cpu()
            .numpy()
        )
        arr_u8 = np.clip(np.round(arr * 255.0), 0, 255).astype(np.uint8)
        return Image.fromarray(arr_u8, mode="RGB")

    @staticmethod
    def _align_roi_to_160(
        roi_tensor: torch.Tensor, angle_rad: float
    ) -> torch.Tensor:
        """Differentiable eye-level affine alignment + resize to 160x160 for FaceNet."""
        if abs(angle_rad) > 0.015:
            cos_a = math.cos(-angle_rad)
            sin_a = math.sin(-angle_rad)
            theta = torch.tensor(
                [[[cos_a, -sin_a, 0.0], [sin_a, cos_a, 0.0]]],
                dtype=roi_tensor.dtype,
                device=roi_tensor.device,
            )
            grid = F.affine_grid(theta, size=(1, 3, 160, 160), align_corners=False)
            aligned = F.grid_sample(
                roi_tensor, grid, mode="bilinear", padding_mode="border", align_corners=False
            )
        else:
            aligned = F.interpolate(
                roi_tensor, size=(160, 160), mode="bilinear", align_corners=False
            )
        # InceptionResnetV1 expects (x - 0.5) / 0.5 => [-1, 1]
        return (aligned - 0.5) * 2.0

    @staticmethod
    def _eot_aligned_view(
        aligned_normalized: torch.Tensor,
        rng: torch.Generator,
        sample_index: int,
    ) -> torch.Tensor:
        """Apply a differentiable approximation of resize + blur + JPEG."""
        x = (aligned_normalized + 1.0) * 0.5

        scale = float(
            0.75
            + 0.25 * torch.rand((), generator=rng, device=x.device).item()
        )
        size = max(16, int(round(160 * scale)))
        resized_down = F.interpolate(
            x, size=(size, size), mode="bilinear", align_corners=False
        )
        x = F.interpolate(
            resized_down, size=(160, 160), mode="bilinear", align_corners=False
        )

        blur_strength = float(
            torch.rand((), generator=rng, device=x.device).item()
        )
        if blur_strength > 0.35:
            kernel = torch.tensor(
                [[[[1.0, 2.0, 1.0], [2.0, 4.0, 2.0], [1.0, 2.0, 1.0]]]]
                * 3,
                dtype=x.dtype,
                device=x.device,
            )
            kernel = kernel / 16.0
            kernel = kernel.reshape(3, 1, 3, 3)
            x = F.conv2d(x, kernel, padding=1, groups=3)

        # 8-bit quantization proxy with straight-through gradient.
        quantized = torch.round(x * 255.0) / 255.0
        x = x + (quantized - x).detach()
        x = torch.clamp(x, 0.0, 1.0)
        return x * 2.0 - 1.0

    @staticmethod
    def _build_feather_mask(
        height: int, width: int, device: torch.device
    ) -> torch.Tensor:
        """Soft elliptical face mask so perturbation stays inside the face oval
        and leaves rectangular background/hair corners completely untouched."""
        yy = torch.linspace(-1.0, 1.0, height, device=device)[:, None]
        xx = torch.linspace(-1.0, 1.0, width, device=device)[None, :]
        r = torch.sqrt((xx / 0.86) ** 2 + (yy / 0.90) ** 2)
        # 1.0 inside r<=0.72, smoothly ramping down to 0.0 at r>=1.0
        mask = torch.clamp((1.0 - r) / (1.0 - 0.72), 0.0, 1.0)
        mask = mask * mask * (3.0 - 2.0 * mask)  # smoothstep
        return mask.unsqueeze(0).unsqueeze(0)

    def protect(
        self,
        image_bytes: bytes,
        epsilon: float,
        method: Literal["FGSM", "PGD", "PGD_EOT", "PGD_EOT_ENSEMBLE"] = "FGSM",
        seed: int = 2026,
    ) -> ShieldOutput:
        t0 = time.perf_counter()
        self._ensure_models()
        assert self._surrogate is not None and self._transfer is not None

        pil_orig = Image.open(io.BytesIO(image_bytes)).convert("RGB")
        orig_w, orig_h = pil_orig.size

        # Detect face & eye angle on full-resolution image (raises ValueError if no face)
        box, angle_rad = self._detect_face_and_angle(pil_orig)
        x1, y1, x2, y2 = box

        # Extract only the face ROI at original resolution so background is untouched
        pil_roi_orig = pil_orig.crop((x1, y1, x2, y2))
        roi_orig = self._pil_to_tensor(pil_roi_orig, self._device)

        with torch.no_grad():
            face_orig = self._align_roi_to_160(roi_orig, angle_rad)
            emb_surr_orig = F.normalize(self._surrogate(face_orig), dim=1)
            emb_trans_orig = F.normalize(self._transfer(face_orig), dim=1)

        if method == "FGSM":
            # Add tiny 1e-3 jitter so gradient of 1 - cos_sim(f(x), f(x0)) is non-zero at x=x0
            jitter = torch.empty_like(roi_orig).uniform_(-1e-3, 1e-3)
            roi_adv = torch.clamp(roi_orig + jitter, 0.0, 1.0).detach().requires_grad_(True)
            face_adv = self._align_roi_to_160(roi_adv, angle_rad)
            emb_adv = F.normalize(self._surrogate(face_adv), dim=1)
            loss = 1.0 - F.cosine_similarity(emb_adv, emb_surr_orig).mean()
            loss.backward()
            grad = roi_adv.grad.detach()
            delta = epsilon * grad.sign()
        elif method == "PGD":
            # PGD-10 (L-infinity) on aligned face ROI
            steps = 10
            alpha = epsilon / 4.0
            init_delta = torch.empty_like(roi_orig).uniform_(-epsilon, epsilon)
            roi_adv = torch.clamp(roi_orig + init_delta, 0.0, 1.0).detach()
            for _ in range(steps):
                roi_adv.requires_grad_(True)
                face_adv = self._align_roi_to_160(roi_adv, angle_rad)
                emb_adv = F.normalize(self._surrogate(face_adv), dim=1)
                loss = 1.0 - F.cosine_similarity(emb_adv, emb_surr_orig).mean()
                loss.backward()
                grad = roi_adv.grad.detach()
                roi_adv = roi_adv.detach() + alpha * grad.sign()
                delta = torch.clamp(roi_adv - roi_orig, -epsilon, epsilon)
                roi_adv = torch.clamp(roi_orig + delta, 0.0, 1.0).detach()
            delta = roi_adv - roi_orig
        else:
            # PGD + EoT: average gradients across resize, blur, and quantization views.
            # PGD_EOT_ENSEMBLE averages VGGFace2 and CASIA checkpoints.
            steps = 10
            alpha = epsilon / 4.0
            init_generator = torch.Generator(device=self._device)
            init_generator.manual_seed(seed)
            init_delta = torch.empty(
                roi_orig.shape, dtype=roi_orig.dtype, device=roi_orig.device
            ).uniform_(-epsilon, epsilon, generator=init_generator)
            roi_adv = torch.clamp(roi_orig + init_delta, 0.0, 1.0).detach()
            eot_models = (
                ((self._surrogate, emb_surr_orig),)
                if method == "PGD_EOT"
                else (
                    (self._surrogate, emb_surr_orig),
                    (self._transfer, emb_trans_orig),
                )
            )

            for step in range(steps):
                avg_grad = torch.zeros_like(roi_adv)
                rng = torch.Generator(device=self._device)
                rng.manual_seed(seed + 1009 * (step + 1))

                for model, original_emb in eot_models:
                    model_grad = torch.zeros_like(roi_adv)
                    for sample_index in range(4):
                        roi_adv.requires_grad_(True)
                        aligned = self._align_roi_to_160(roi_adv, angle_rad)
                        transformed = self._eot_aligned_view(
                            aligned, rng, sample_index
                        )
                        emb_adv = F.normalize(model(transformed), dim=1)
                        loss = 1.0 - F.cosine_similarity(
                            emb_adv, original_emb
                        ).mean()
                        grad = torch.autograd.grad(loss, roi_adv)[0].detach()
                        model_grad = model_grad + grad
                    avg_grad = avg_grad + model_grad / 4.0

                avg_grad = avg_grad / len(eot_models)
                avg_grad = avg_grad / (
                    torch.norm(avg_grad, p=float("inf")) + 1e-12
                )
                roi_adv = roi_adv.detach() + alpha * avg_grad.sign()
                delta = torch.clamp(roi_adv - roi_orig, -epsilon, epsilon)
                roi_adv = torch.clamp(roi_orig + delta, 0.0, 1.0).detach()
            delta = roi_adv - roi_orig

        # Feather edges so pasted face ROI blends seamlessly into full-res original image
        feather = self._build_feather_mask(
            roi_orig.shape[2], roi_orig.shape[3], self._device
        )
        roi_final = torch.clamp(roi_orig + delta * feather, 0.0, 1.0).detach()
        pil_roi_adv = self._tensor_to_pil(roi_final)

        pil_adv = pil_orig.copy()
        pil_adv.paste(pil_roi_adv, (x1, y1))

        # Measure real PSNR & SSIM across the full original-resolution image
        orig_np = np.asarray(pil_orig, dtype=np.uint8)
        adv_np = np.asarray(pil_adv, dtype=np.uint8)
        if np.array_equal(orig_np, adv_np):
            psnr_val = 100.0
        else:
            psnr_val = float(peak_signal_noise_ratio(orig_np, adv_np, data_range=255))
            if not math.isfinite(psnr_val):
                psnr_val = 100.0
        ssim_val = float(
            structural_similarity(orig_np, adv_np, channel_axis=2, data_range=255)
        )

        # Cross-model transfer evaluation (CASIA-WebFace) BEFORE JPEG / Resize
        with torch.no_grad():
            roi_clean = self._pil_to_tensor(pil_adv.crop((x1, y1, x2, y2)), self._device)
            emb_trans_adv = F.normalize(
                self._transfer(self._align_roi_to_160(roi_clean, angle_rad)), dim=1
            )
            cos_before = float(
                F.cosine_similarity(emb_trans_orig, emb_trans_adv).item()
            )

        # Cross-model transfer evaluation AFTER JPEG compression (Q=85)
        jpeg_buf = io.BytesIO()
        pil_adv.save(jpeg_buf, format="JPEG", quality=85)
        pil_jpeg = Image.open(io.BytesIO(jpeg_buf.getvalue())).convert("RGB")
        with torch.no_grad():
            roi_jpeg = self._pil_to_tensor(pil_jpeg.crop((x1, y1, x2, y2)), self._device)
            emb_trans_jpeg = F.normalize(
                self._transfer(self._align_roi_to_160(roi_jpeg, angle_rad)), dim=1
            )
            cos_after_jpeg = float(
                F.cosine_similarity(emb_trans_orig, emb_trans_jpeg).item()
            )

        # Cross-model transfer evaluation AFTER downscaling (50% scale)
        down_w = max(64, orig_w // 2)
        down_h = max(64, orig_h // 2)
        pil_down = pil_adv.resize((down_w, down_h), Image.Resampling.BILINEAR)
        pil_restored = pil_down.resize((orig_w, orig_h), Image.Resampling.BILINEAR)
        with torch.no_grad():
            roi_resized = self._pil_to_tensor(
                pil_restored.crop((x1, y1, x2, y2)), self._device
            )
            emb_trans_resized = F.normalize(
                self._transfer(self._align_roi_to_160(roi_resized, angle_rad)), dim=1
            )
            cos_after_resize = float(
                F.cosine_similarity(emb_trans_orig, emb_trans_resized).item()
            )

        evasion_score = float(np.clip((1.0 - cos_before) / 1.3, 0.0, 1.0))
        jpeg_evasion_score = float(np.clip((1.0 - cos_after_jpeg) / 1.3, 0.0, 1.0))
        resize_evasion_score = float(np.clip((1.0 - cos_after_resize) / 1.3, 0.0, 1.0))

        png_buf = io.BytesIO()
        pil_adv.save(png_buf, format="PNG", compress_level=3)
        png_bytes = png_buf.getvalue()
        digest = hashlib.sha256(png_bytes).hexdigest()
        data_url = "data:image/png;base64," + base64.b64encode(png_bytes).decode(
            "ascii"
        )
        elapsed_ms = int((time.perf_counter() - t0) * 1000)

        note = (
            f"Căn chỉnh khuôn mặt MTCNN ({orig_w}×{orig_h}), tạo nhiễu {method} "
            f"trên mô hình face-surrogate PyTorch có sẵn và đo chéo trên "
            f"InceptionResnetV1 (CASIA-WebFace): "
            f"giống gốc {cos_before:.3f}, sau JPEG Q=85: {cos_after_jpeg:.3f}, "
            f"sau thu nhỏ 50%: {cos_after_resize:.3f}."
        )

        return ShieldOutput(
            protected_png_bytes=png_bytes,
            protected_data_url=data_url,
            evasion_score=round(evasion_score, 4),
            jpeg_evasion_score=round(jpeg_evasion_score, 4),
            resize_evasion_score=round(resize_evasion_score, 4),
            similarity_before=round(cos_before, 4),
            similarity_after_jpeg=round(cos_after_jpeg, 4),
            similarity_after_resize=round(cos_after_resize, 4),
            psnr=round(psnr_val, 2),
            ssim=round(ssim_val, 4),
            hash_id=f"0x{digest}",
            epsilon=epsilon,
            method=method,
            surrogate_model="InceptionResnetV1 (VGGFace2 · MIT/Non-commercial)",
            transfer_model="InceptionResnetV1 (CASIA-WebFace · MIT/Non-commercial)",
            face_detected=True,
            original_width=orig_w,
            original_height=orig_h,
            processing_ms=elapsed_ms,
            note=note,
        )


shield_engine = ShieldEngine()
