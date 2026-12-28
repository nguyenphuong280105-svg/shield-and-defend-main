from __future__ import annotations

import base64
import hashlib
import io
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
    psnr: float
    ssim: float
    hash_id: str
    epsilon: float
    method: Literal["FGSM", "PGD"]
    surrogate_model: str
    transfer_model: str
    face_detected: bool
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

    def _detect_face_box(self, pil_img: Image.Image) -> tuple[tuple[int, int, int, int], bool]:
        assert self._mtcnn is not None
        w, h = pil_img.size
        boxes, _ = self._mtcnn.detect(pil_img)
        if boxes is not None and len(boxes) > 0:
            x1, y1, x2, y2 = [int(round(v)) for v in boxes[0]]
            pad_w = int((x2 - x1) * 0.12)
            pad_h = int((y2 - y1) * 0.12)
            x1 = max(0, x1 - pad_w)
            y1 = max(0, y1 - pad_h)
            x2 = min(w, x2 + pad_w)
            y2 = min(h, y2 + pad_h)
            if x2 - x1 >= 32 and y2 - y1 >= 32:
                return (x1, y1, x2, y2), True

        side = int(min(w, h) * 0.72)
        cx, cy = w // 2, h // 2
        half = max(16, side // 2)
        return (
            max(0, cx - half),
            max(0, cy - half),
            min(w, cx + half),
            min(h, cy + half),
        ), False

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
    def _extract_face_160(
        img_tensor: torch.Tensor, box: tuple[int, int, int, int]
    ) -> torch.Tensor:
        x1, y1, x2, y2 = box
        crop = img_tensor[:, :, y1:y2, x1:x2]
        resized = F.interpolate(
            crop, size=(160, 160), mode="bilinear", align_corners=False
        )
        # InceptionResnetV1 expects (x - 0.5) / 0.5 => [-1, 1]
        return (resized - 0.5) * 2.0

    def protect(
        self,
        image_bytes: bytes,
        epsilon: float,
        method: Literal["FGSM", "PGD"] = "FGSM",
    ) -> ShieldOutput:
        t0 = time.perf_counter()
        self._ensure_models()
        assert self._surrogate is not None and self._transfer is not None

        pil_orig = Image.open(io.BytesIO(image_bytes)).convert("RGB")
        # Cap max dimension at 1024px for responsive CPU/GPU latency
        if max(pil_orig.size) > 1024:
            pil_orig.thumbnail((1024, 1024), Image.Resampling.BILINEAR)

        box, face_detected = self._detect_face_box(pil_orig)
        x_orig = self._pil_to_tensor(pil_orig, self._device)

        with torch.no_grad():
            face_orig = self._extract_face_160(x_orig, box)
            emb_surr_orig = F.normalize(self._surrogate(face_orig), dim=1)
            emb_trans_orig = F.normalize(self._transfer(face_orig), dim=1)

        if method == "FGSM":
            x_adv = x_orig.clone().detach().requires_grad_(True)
            face_adv = self._extract_face_160(x_adv, box)
            emb_adv = F.normalize(self._surrogate(face_adv), dim=1)
            # Maximize identity embedding drift (1 - cosine_similarity)
            loss = 1.0 - F.cosine_similarity(emb_adv, emb_surr_orig).mean()
            loss.backward()
            grad = x_adv.grad.detach()
            x_adv = torch.clamp(x_orig + epsilon * grad.sign(), 0.0, 1.0).detach()
        else:
            # PGD-10 (L-infinity)
            steps = 10
            alpha = epsilon / 4.0
            delta = torch.empty_like(x_orig).uniform_(-epsilon, epsilon)
            x_adv = torch.clamp(x_orig + delta, 0.0, 1.0).detach()
            for _ in range(steps):
                x_adv.requires_grad_(True)
                face_adv = self._extract_face_160(x_adv, box)
                emb_adv = F.normalize(self._surrogate(face_adv), dim=1)
                loss = 1.0 - F.cosine_similarity(emb_adv, emb_surr_orig).mean()
                loss.backward()
                grad = x_adv.grad.detach()
                x_adv = x_adv.detach() + alpha * grad.sign()
                delta = torch.clamp(x_adv - x_orig, -epsilon, epsilon)
                x_adv = torch.clamp(x_orig + delta, 0.0, 1.0).detach()

        pil_adv = self._tensor_to_pil(x_adv)

        # Measure real PSNR & SSIM
        orig_np = np.asarray(pil_orig, dtype=np.uint8)
        adv_np = np.asarray(pil_adv, dtype=np.uint8)
        psnr_val = float(peak_signal_noise_ratio(orig_np, adv_np, data_range=255))
        ssim_val = float(
            structural_similarity(orig_np, adv_np, channel_axis=2, data_range=255)
        )

        # Cross-model transfer evaluation BEFORE JPEG compression
        with torch.no_grad():
            x_adv_clean = self._pil_to_tensor(pil_adv, self._device)
            emb_trans_adv = F.normalize(
                self._transfer(self._extract_face_160(x_adv_clean, box)), dim=1
            )
            cos_before_jpeg = float(
                F.cosine_similarity(emb_trans_orig, emb_trans_adv).item()
            )

        # Cross-model transfer evaluation AFTER JPEG compression (Q=85)
        jpeg_buf = io.BytesIO()
        pil_adv.save(jpeg_buf, format="JPEG", quality=85)
        pil_jpeg = Image.open(io.BytesIO(jpeg_buf.getvalue())).convert("RGB")
        with torch.no_grad():
            x_adv_jpeg = self._pil_to_tensor(pil_jpeg, self._device)
            emb_trans_jpeg = F.normalize(
                self._transfer(self._extract_face_160(x_adv_jpeg, box)), dim=1
            )
            cos_after_jpeg = float(
                F.cosine_similarity(emb_trans_orig, emb_trans_jpeg).item()
            )

        # Convert cosine similarity drop into bounded evasion score [0, 1]
        # (cos <= 0.35 indicates strong identity mismatch on FaceNet)
        evasion_score = float(np.clip((1.0 - cos_before_jpeg) / 1.3, 0.0, 1.0))
        jpeg_evasion_score = float(np.clip((1.0 - cos_after_jpeg) / 1.3, 0.0, 1.0))

        png_buf = io.BytesIO()
        pil_adv.save(png_buf, format="PNG", compress_level=3)
        png_bytes = png_buf.getvalue()
        digest = hashlib.sha256(png_bytes).hexdigest()
        data_url = "data:image/png;base64," + base64.b64encode(png_bytes).decode(
            "ascii"
        )
        elapsed_ms = int((time.perf_counter() - t0) * 1000)

        note = (
            f"Tạo nhiễu {method} trên InceptionResnetV1 (VGGFace2) và kiểm chứng chéo "
            f"trên InceptionResnetV1 (CASIA-WebFace) trước/sau nén JPEG Q=85."
        )
        if not face_detected:
            note += " (Không phát hiện rõ khuôn mặt bằng MTCNN, đã áp dụng trên vùng trung tâm.)"

        return ShieldOutput(
            protected_png_bytes=png_bytes,
            protected_data_url=data_url,
            evasion_score=round(evasion_score, 4),
            jpeg_evasion_score=round(jpeg_evasion_score, 4),
            psnr=round(psnr_val, 2),
            ssim=round(ssim_val, 4),
            hash_id=f"0x{digest}",
            epsilon=epsilon,
            method=method,
            surrogate_model="InceptionResnetV1 (VGGFace2 · MIT/Non-commercial)",
            transfer_model="InceptionResnetV1 (CASIA-WebFace · MIT/Non-commercial)",
            face_detected=face_detected,
            processing_ms=elapsed_ms,
            note=note,
        )


shield_engine = ShieldEngine()
