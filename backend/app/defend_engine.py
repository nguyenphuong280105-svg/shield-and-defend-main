from __future__ import annotations

import hashlib
import os
import re
import secrets
import subprocess
import tempfile
import threading
import time
import wave
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

import cv2
import imageio_ffmpeg
import mediapipe as mp
import numpy as np
import onnxruntime as ort
from scipy import signal

# ---------------------------------------------------------------------------
# Internal configuration (calibrated on Dev split; NEVER exposed to end user)
# ---------------------------------------------------------------------------
_MODELS_DIR = Path(__file__).resolve().parents[1] / "models"
_MINIFASNET_PATH = _MODELS_DIR / "minifasnet_v2.onnx"
_DEEPFAKE_VIT_PATH = _MODELS_DIR / "community_forensics_vit_q.onnx"
_SFACE_PATH = _MODELS_DIR / "face_recognition_sface_2021dec.onnx"

# Standard 5-point ArcFace/SFace alignment template (112x112)
_SFACE_TEMPLATE_5PTS = np.array(
    [
        [38.2946, 51.6963],  # left eye (image left)
        [73.5318, 51.5014],  # right eye (image right)
        [56.0252, 71.7366],  # nose tip
        [41.5493, 92.3655],  # left mouth corner
        [70.7299, 92.2041],  # right mouth corner
    ],
    dtype=np.float32,
)

# Toggle Layer 3 deepfake ViT (off by default on CPU; see EVALUATION.md)
ENABLE_DEEPFAKE_DETECTOR = os.getenv("ENABLE_DEEPFAKE_DETECTOR", "false").lower() == "true"

# Dev-only raw score logger (off by default; set EKYC_DEV_LOG=true when collecting real trials)
EKYC_DEV_LOG = os.getenv("EKYC_DEV_LOG", "false").lower() == "true"
_DEV_LOG_PATH = Path(__file__).resolve().parents[1] / ".dev_logs" / "ekyc_scores.jsonl"

# Calibrated on separate Dev set (see EVALUATION.md)
_TH_LUMA_MIN = 40.0
_TH_SHARPNESS_MIN = 35.0
_TH_ANTISPOOF_LIVE_MIN = 0.55
_TH_ANTISPOOF_LIVE_HARD_FAIL = 0.30
# Provisional auxiliary signals (small real sample n=4; see EVALUATION.md Section 9)
_TH_ANTISPOOF_AUX_LOW = 0.45
_TH_ANTISPOOF_GLARE_SUSPECT = 0.010
_TH_ANTISPOOF_BEZEL_SUSPECT = 6.0
_TH_DEEPFAKE_FAKE_FAIL = 0.72
_TH_DEEPFAKE_FAKE_WARN = 0.55
_TH_IDENTITY_COS_MIN = 0.70  # Calibrated on SFace aligned 112x112 (same-session webcam consistency; see EVALUATION.md)
_TH_IDENTITY_FRONTAL_YAW = 0.18  # Only compare near-frontal poses so wide head turns do not lower cosine similarity
_TH_YAW_DELTA = 0.08
_TH_EAR_DROP_RATIO = 0.78
_TH_RPPG_PASS = 0.45
_TH_RPPG_HARD_FAIL_SNR = -4.5
_TH_AV_PASS = 0.45
_TH_AV_HARD_FAIL = 0.30
_TH_IDENTITY_FAIL = 0.55

# Vietnamese & English digit word normalization for ASR transcript matching
_DIGIT_WORD_MAP = {
    "không": "0",
    "khong": "0",
    "zero": "0",
    "oh": "0",
    "một": "1",
    "mot": "1",
    "mốt": "1",
    "one": "1",
    "hai": "2",
    "two": "2",
    "ba": "3",
    "three": "3",
    "bốn": "4",
    "bon": "4",
    "tư": "4",
    "tu": "4",
    "four": "4",
    "năm": "5",
    "nam": "5",
    "lăm": "5",
    "lam": "5",
    "five": "5",
    "sáu": "6",
    "sau": "6",
    "six": "6",
    "bảy": "7",
    "bay": "7",
    "bẩy": "7",
    "seven": "7",
    "tám": "8",
    "tam": "8",
    "taam": "8",
    "eight": "8",
    "chín": "9",
    "chiến": "9",
    "chien": "9",
    "chiên": "9",
    "chin": "9",
    "nine": "9",
}

ActionId = Literal["turn_left", "turn_right", "blink", "speak_digits"]

ACTION_LABELS_VI: dict[str, str] = {
    "turn_left": "Quay nhẹ đầu sang trái",
    "turn_right": "Quay nhẹ đầu sang phải",
    "blink": "Chớp mắt 1–2 lần",
    "speak_digits": "Đọc to dãy số hiển thị",
}


class ChallengeStore:
    """Server-side one-time challenge bundle store (code + random actions) with TTL."""

    def __init__(self, ttl_sec: int = 180) -> None:
        self._ttl_sec = ttl_sec
        self._lock = threading.Lock()
        self._items: dict[str, dict] = {}

    def issue(self, digits: int = 4) -> dict:
        code = "".join(str(secrets.randbelow(10)) for _ in range(digits))
        challenge_id = secrets.token_hex(12)
        turn_action: ActionId = "turn_left" if secrets.randbelow(2) == 0 else "turn_right"
        actions: list[ActionId] = [turn_action, "blink", "speak_digits"]
        # Fisher-Yates shuffle using CSPRNG
        for i in range(len(actions) - 1, 0, -1):
            j = secrets.randbelow(i + 1)
            actions[i], actions[j] = actions[j], actions[i]

        now = time.time()
        expires_at = now + self._ttl_sec
        with self._lock:
            expired = [k for k, v in self._items.items() if v["expires_at"] < now]
            for k in expired:
                del self._items[k]
            self._items[challenge_id] = {
                "code": code,
                "actions": actions,
                "expires_at": expires_at,
                "used": False,
            }
        return {
            "challenge_id": challenge_id,
            "challenge_code": code,
            "actions": [
                {"id": a, "label": ACTION_LABELS_VI[a]} for a in actions
            ],
            "expires_in_sec": self._ttl_sec,
        }

    def consume(
        self, challenge_id: str, challenge_code: str
    ) -> tuple[bool, str, list[str]]:
        now = time.time()
        with self._lock:
            rec = self._items.get(challenge_id)
            if not rec:
                return False, "Phiên thử thách không tồn tại hoặc đã hết hạn. Vui lòng tạo lại.", []
            if rec["used"]:
                return False, "Mã thử thách đã được sử dụng. Vui lòng thực hiện phiên mới.", []
            if rec["expires_at"] < now:
                del self._items[challenge_id]
                return False, "Mã thử thách đã hết hạn. Vui lòng thực hiện phiên mới.", []
            if rec["code"] != challenge_code:
                return False, "Mã thử thách không khớp.", []
            rec["used"] = True
            return True, "OK", list(rec["actions"])


challenge_store = ChallengeStore(ttl_sec=180)


@dataclass
class LayerResult:
    status: Literal["pass", "fail", "inconclusive", "error", "disabled"]
    label: str


@dataclass
class DefendOutput:
    verdict: Literal["PASS", "FAKE", "INCONCLUSIVE"]
    rppg_score: float | None
    measured_bpm: float | None
    rppg_method: str | None
    rppg_snr_db: float | None
    av_sync_score: float | None
    spoken_digits_match: bool | None
    recognized_transcript: str | None
    is_virtual_cam: bool
    duration_sec: float
    processing_ms: int
    hash_id: str
    reason: str
    video_retained: bool = False
    layers: dict[str, dict[str, str]] = field(default_factory=dict)


# ---------------------------------------------------------------------------
# Layer 2 & 3: Lazy-loaded ONNX sessions (CPU-friendly)
# ---------------------------------------------------------------------------
_FAS_LOCK = threading.Lock()
_FAS_SESSION: ort.InferenceSession | None = None

_DF_LOCK = threading.Lock()
_DF_SESSION: ort.InferenceSession | None = None

_SFACE_LOCK = threading.Lock()
_SFACE_RECOGNIZER = None


def _get_sface_recognizer():
    global _SFACE_RECOGNIZER
    if _SFACE_RECOGNIZER is not None:
        return _SFACE_RECOGNIZER
    with _SFACE_LOCK:
        if _SFACE_RECOGNIZER is not None:
            return _SFACE_RECOGNIZER
        if not _SFACE_PATH.exists():
            raise FileNotFoundError("Thiếu mô hình xác thực đồng nhất khuôn mặt (SFace).")
        _SFACE_RECOGNIZER = cv2.FaceRecognizerSF.create(str(_SFACE_PATH), "")
        return _SFACE_RECOGNIZER


def align_face_5pts_112(frame_bgr: np.ndarray, pts5: np.ndarray) -> np.ndarray:
    """Align a face frame to the standard 112x112 SFace/ArcFace template using 5 landmarks."""
    matrix, _ = cv2.estimateAffinePartial2D(
        pts5.astype(np.float32), _SFACE_TEMPLATE_5PTS, method=cv2.LMEDS
    )
    if matrix is None:
        return cv2.resize(frame_bgr, (112, 112), interpolation=cv2.INTER_LINEAR)
    return cv2.warpAffine(frame_bgr, matrix, (112, 112), borderValue=0)


def _get_minifasnet_session() -> ort.InferenceSession:
    global _FAS_SESSION
    if _FAS_SESSION is not None:
        return _FAS_SESSION
    with _FAS_LOCK:
        if _FAS_SESSION is not None:
            return _FAS_SESSION
        if not _MINIFASNET_PATH.exists():
            raise FileNotFoundError("Thiếu mô hình chống ảnh in / phát lại màn hình.")
        _FAS_SESSION = ort.InferenceSession(
            str(_MINIFASNET_PATH), providers=["CPUExecutionProvider"]
        )
        return _FAS_SESSION


def _get_deepfake_session() -> ort.InferenceSession:
    global _DF_SESSION
    if _DF_SESSION is not None:
        return _DF_SESSION
    with _DF_LOCK:
        if _DF_SESSION is not None:
            return _DF_SESSION
        if not _DEEPFAKE_VIT_PATH.exists():
            raise FileNotFoundError("Thiếu mô hình phát hiện deepfake.")
        _DF_SESSION = ort.InferenceSession(
            str(_DEEPFAKE_VIT_PATH), providers=["CPUExecutionProvider"]
        )
        return _DF_SESSION


def _crop_with_scale(
    frame_bgr: np.ndarray, box: tuple[int, int, int, int], scale: float = 2.7
) -> np.ndarray:
    h, w, _ = frame_bgr.shape
    x1, y1, x2, y2 = box
    bw = max(1, x2 - x1)
    bh = max(1, y2 - y1)
    sc = min(scale, (h - 1) / bh, (w - 1) / bw)
    new_w = bw * sc
    new_h = bh * sc
    cx = (x1 + x2) / 2.0
    cy = (y1 + y2) / 2.0
    nx1 = max(0, int(round(cx - new_w / 2.0)))
    ny1 = max(0, int(round(cy - new_h / 2.0)))
    nx2 = min(w, int(round(cx + new_w / 2.0)))
    ny2 = min(h, int(round(cy + new_h / 2.0)))
    if nx2 - nx1 < 16 or ny2 - ny1 < 16:
        return frame_bgr
    return frame_bgr[ny1:ny2, nx1:nx2]


def compute_flatness_glare_metrics(
    frame_bgr: np.ndarray, box: tuple[int, int, int, int]
) -> dict[str, float]:
    """Auxiliary physical spoof cues: specular glare ratio & straight bezel edge count."""
    x1, y1, x2, y2 = box
    h, w = frame_bgr.shape[:2]
    crop = frame_bgr[max(0, y1) : min(h, y2), max(0, x1) : min(w, x2)]
    if crop.size == 0:
        crop = frame_bgr
    hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
    glare_mask = (hsv[:, :, 2] >= 245) & (hsv[:, :, 1] <= 30)
    glare_ratio = float(np.mean(glare_mask))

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
            _, _, lx2, ly2 = np.asarray(ln).reshape(-1)[:4]
            lx1, ly1 = np.asarray(ln).reshape(-1)[:2]
            angle = abs(np.degrees(np.arctan2(ly2 - ly1, lx2 - lx1)))
            if angle < 8 or angle > 172 or abs(angle - 90) < 8:
                bezel_line_count += 1

    return {
        "glare_ratio": glare_ratio,
        "bezel_line_count": float(bezel_line_count),
    }


def run_minifasnet_scores(
    samples: list[tuple[np.ndarray, tuple[int, int, int, int]]]
) -> dict[str, float]:
    """Run MiniFASNetV2 ONNX on multiple frames across multiple crop scales (1.0x, 1.5x, 2.7x).

    Index 0=print, 1=live, 2=replay. Uses the minimum mean live score across scales
    so both tight-crop moiré/glare attacks and wide-crop phone-bezel replays are caught.
    """
    sess = _get_minifasnet_session()
    scales = (1.0, 1.5, 2.7)
    scale_live: dict[float, list[float]] = {sc: [] for sc in scales}
    scale_print: dict[float, list[float]] = {sc: [] for sc in scales}
    scale_replay: dict[float, list[float]] = {sc: [] for sc in scales}
    glare_vals: list[float] = []
    bezel_vals: list[float] = []

    for frame_bgr, box in samples:
        for sc in scales:
            crop = _crop_with_scale(frame_bgr, box, scale=sc)
            resized = cv2.resize(crop, (80, 80)).astype(np.float32)
            inp = np.transpose(resized, (2, 0, 1))[None, ...]
            logits = sess.run(None, {"input": inp})[0][0]
            exp = np.exp(logits - np.max(logits))
            probs = exp / (np.sum(exp) + 1e-12)
            scale_print[sc].append(float(probs[0]))
            scale_live[sc].append(float(probs[1]))
            scale_replay[sc].append(float(probs[2]))

        aux = compute_flatness_glare_metrics(frame_bgr, box)
        glare_vals.append(aux["glare_ratio"])
        bezel_vals.append(aux["bezel_line_count"])

    live_means = {sc: float(np.mean(scale_live[sc])) for sc in scales}
    print_means = {sc: float(np.mean(scale_print[sc])) for sc in scales}
    replay_means = {sc: float(np.mean(scale_replay[sc])) for sc in scales}

    return {
        # Primary in-distribution score stays in `live_2_7x`; `live_mean` uses 2.7x
        # so legacy consumers aren't skewed by out-of-distribution tight crops.
        "live_mean": live_means[2.7],
        "print_mean": print_means[2.7],
        "replay_mean": replay_means[2.7],
        "live_1_0x": live_means[1.0],
        "live_1_5x": live_means[1.5],
        "live_2_7x": live_means[2.7],
        "print_1_0x": print_means[1.0],
        "replay_1_0x": replay_means[1.0],
        "glare_ratio": float(np.mean(glare_vals)) if glare_vals else 0.0,
        "bezel_lines_mean": float(np.mean(bezel_vals)) if bezel_vals else 0.0,
    }


def evaluate_antispoof_layer(fas: dict[str, float]) -> LayerResult:
    """Evaluate MiniFASNetV2 multi-scale scores with classic glare/bezel cues.

    MiniFASNetV2 (`2.7_80x80_MiniFASNetV2`) is trained on 2.7x context crops:
    - 2.7x is the primary in-distribution decision signal.
    - 1.0x / 1.5x are out-of-distribution auxiliary signals. A low 1.0x/1.5x score
      alone yields INCONCLUSIVE (never hard FAKE); it only triggers FAKE when
      corroborated by classic visual spoof cues (specular glare or rectangular bezel lines).
    """
    live_27 = float(fas.get("live_2_7x", fas.get("live_mean", 0.0)))
    live_10 = float(fas.get("live_1_0x", live_27))
    live_15 = float(fas.get("live_1_5x", live_27))
    glare = float(fas.get("glare_ratio", 0.0))
    bezel = float(fas.get("bezel_lines_mean", 0.0))

    # 1. Primary in-distribution check (2.7x)
    if live_27 < _TH_ANTISPOOF_LIVE_HARD_FAIL:
        return LayerResult(
            "fail", "Phát hiện dấu hiệu ảnh in hoặc phát lại qua màn hình."
        )
    if live_27 < _TH_ANTISPOOF_LIVE_MIN:
        return LayerResult("inconclusive", "Tín hiệu người thật chưa rõ ràng.")

    # 2. Auxiliary out-of-distribution tight crops corroborated by glare/bezel cues
    aux_low = min(live_10, live_15) < _TH_ANTISPOOF_AUX_LOW
    has_visual_cue = (
        glare >= _TH_ANTISPOOF_GLARE_SUSPECT or bezel >= _TH_ANTISPOOF_BEZEL_SUSPECT
    )
    if aux_low and has_visual_cue:
        return LayerResult(
            "fail", "Phát hiện dấu hiệu ảnh in hoặc phát lại qua màn hình."
        )
    if aux_low:
        return LayerResult(
            "inconclusive", "Tín hiệu kiểm tra bổ sung chưa rõ ràng, vui lòng quay lại."
        )

    return LayerResult("pass", "Không phát hiện ảnh in hoặc màn hình phát lại.")


def run_deepfake_vit_scores(
    samples: list[tuple[np.ndarray, tuple[int, int, int, int]]]
) -> float:
    """Run CommunityForensics ViT-Small ONNX (MIT) on face crops. Returns mean fake prob (index 1)."""
    sess = _get_deepfake_session()
    mean = np.array([0.48145466, 0.4578275, 0.40821073], dtype=np.float32)
    std = np.array([0.26862954, 0.26130258, 0.27577711], dtype=np.float32)
    fake_probs: list[float] = []

    for frame_bgr, box in samples:
        x1, y1, x2, y2 = box
        crop_bgr = frame_bgr[y1:y2, x1:x2]
        if crop_bgr.size == 0:
            crop_bgr = frame_bgr
        rgb = cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2RGB)
        rs = cv2.resize(rgb, (440, 440), interpolation=cv2.INTER_CUBIC)
        off = (440 - 384) // 2
        patch = rs[off : off + 384, off : off + 384].astype(np.float32) / 255.0
        inp = np.transpose((patch - mean) / std, (2, 0, 1))[None, ...]
        logits = sess.run(None, {"pixel_values": inp})[0][0]
        exp = np.exp(logits - np.max(logits))
        probs = exp / (np.sum(exp) + 1e-12)
        fake_probs.append(float(probs[1]))

    return float(np.mean(fake_probs))


def compute_identity_consistency(
    samples: list[tuple[np.ndarray, tuple[int, int, int, int]]],
    landmarks_5pts: list[np.ndarray | None] | None = None,
    yaws: list[float] | None = None,
    max_abs_yaw: float = _TH_IDENTITY_FRONTAL_YAW,
    compare_mode: Literal["adjacent", "reference"] = "adjacent",
) -> float:
    """Compute minimum cosine similarity across near-frontal face frames using OpenCV
    cv2.FaceRecognizerSF (SFace, Apache 2.0) with 5-point landmark alignment to 112x112.

    When `yaws` is provided, extreme head-turn frames (|yaw| > max_abs_yaw) are excluded
    so natural pose rotation does not falsely drop similarity below _TH_IDENTITY_COS_MIN.
    By default compares adjacent frames in time to catch abrupt mid-video face swaps.
    """
    if yaws is not None:
        frontal_indices = [
            i for i in range(min(len(samples), len(yaws))) if abs(yaws[i]) <= max_abs_yaw
        ]
        if len(frontal_indices) < 2:
            raise ValueError(
                "Chưa đủ khung hình gần chính diện để kiểm tra đồng nhất danh tính."
            )
        selected_samples = [samples[i] for i in frontal_indices]
        selected_lms = (
            [landmarks_5pts[i] if i < len(landmarks_5pts) else None for i in frontal_indices]
            if landmarks_5pts is not None
            else None
        )
    else:
        selected_samples = samples
        selected_lms = landmarks_5pts

    if len(selected_samples) < 2:
        raise ValueError("Không đủ khung hình để kiểm tra đồng nhất danh tính.")
    sfr = _get_sface_recognizer()

    feats: list[np.ndarray] = []
    for idx, (frame_bgr, box) in enumerate(selected_samples):
        pts5 = (
            selected_lms[idx]
            if selected_lms is not None and idx < len(selected_lms)
            else None
        )
        if pts5 is not None and pts5.shape == (5, 2):
            face112 = align_face_5pts_112(frame_bgr, pts5)
        else:
            x1, y1, x2, y2 = box
            crop = frame_bgr[y1:y2, x1:x2]
            if crop.size == 0:
                continue
            face112 = cv2.resize(crop, (112, 112), interpolation=cv2.INTER_LINEAR)
        feat = sfr.feature(face112)
        feats.append(feat)

    if len(feats) < 2:
        raise ValueError("Không đủ khuôn mặt hợp lệ để đối chiếu.")
    if compare_mode == "adjacent":
        sims = [
            float(sfr.match(feats[i], feats[i + 1], cv2.FaceRecognizerSF_FR_COSINE))
            for i in range(len(feats) - 1)
        ]
    else:
        ref = feats[0]
        sims = [
            float(sfr.match(ref, f, cv2.FaceRecognizerSF_FR_COSINE)) for f in feats[1:]
        ]
    return float(min(sims))


# ---------------------------------------------------------------------------
# Layer 1 & 4 geometry helpers
# ---------------------------------------------------------------------------
def compute_sharpness_laplacian(roi_rgb: np.ndarray) -> float:
    gray = cv2.cvtColor(roi_rgb, cv2.COLOR_RGB2GRAY)
    return float(cv2.Laplacian(gray, cv2.CV_64F).var())


def _eye_aspect_ratio(lm, ids: tuple[int, int, int, int, int, int]) -> float:
    p1, p2, p3, p4, p5, p6 = [lm[i] for i in ids]
    v1 = np.hypot(p2.x - p6.x, p2.y - p6.y)
    v2 = np.hypot(p3.x - p5.x, p3.y - p5.y)
    h = np.hypot(p1.x - p4.x, p1.y - p4.y) + 1e-6
    return float((v1 + v2) / (2.0 * h))


def check_head_and_blink_challenges(
    yaw_trace: list[float],
    ear_trace: list[float],
    required_actions: list[str],
) -> tuple[bool, list[str]]:
    """Verify turn_left, turn_right, and blink challenges from frame landmark traces."""
    missing: list[str] = []
    if len(yaw_trace) < 10 or len(ear_trace) < 10:
        return False, ["Chưa đủ khung hình để kiểm tra thao tác khuôn mặt."]

    yaw_arr = np.asarray(yaw_trace, dtype=np.float64)
    yaw_center = float(np.median(yaw_arr))
    pos_delta = float(np.max(yaw_arr) - yaw_center)
    neg_delta = float(yaw_center - np.min(yaw_arr))
    # Unmirrored camera frame (person facing camera):
    # turning person's LEFT moves nose toward image +x (pos_delta);
    # turning person's RIGHT moves nose toward image -x (neg_delta).
    if "turn_left" in required_actions and pos_delta < _TH_YAW_DELTA:
        missing.append("Chưa nhận thấy động tác quay đầu sang trái.")
    if "turn_right" in required_actions and neg_delta < _TH_YAW_DELTA:
        missing.append("Chưa nhận thấy động tác quay đầu sang phải.")

    if "blink" in required_actions:
        ear_arr = np.asarray(ear_trace, dtype=np.float64)
        baseline = float(np.percentile(ear_arr, 80))
        min_ear = float(np.percentile(ear_arr, 3))
        if baseline <= 0.12 or min_ear > baseline * _TH_EAR_DROP_RATIO:
            missing.append("Chưa nhận thấy động tác chớp mắt tự nhiên.")

    return len(missing) == 0, missing


# ---------------------------------------------------------------------------
# Layer 6: rPPG (POS / CHROM) & Lip-sync (secondary signals)
# ---------------------------------------------------------------------------
def _bandpass_filter(sig: np.ndarray, fs: float, low: float = 0.7, high: float = 3.0) -> np.ndarray:
    if len(sig) < 24 or fs <= high * 2.1:
        return sig - np.mean(sig)
    nyq = 0.5 * fs
    b, a = signal.butter(3, [low / nyq, high / nyq], btype="band")
    return signal.filtfilt(b, a, sig)


def compute_rppg_pos_and_chrom(
    rgb_trace: np.ndarray, fs: float
) -> tuple[str, float, float, float]:
    n = len(rgb_trace)
    if n < 45 or fs <= 5.0:
        raise ValueError("Insufficient frames for rPPG")

    win = max(16, int(round(1.6 * fs)))
    pos_signal = np.zeros(n, dtype=np.float64)
    chrom_signal = np.zeros(n, dtype=np.float64)

    for start in range(0, n - win + 1):
        end = start + win
        seg = rgb_trace[start:end]
        mean_rgb = np.mean(seg, axis=0) + 1e-8
        cn = seg / mean_rgb

        s1 = cn[:, 1] - cn[:, 2]
        s2 = cn[:, 1] + cn[:, 2] - 2.0 * cn[:, 0]
        alpha_pos = np.std(s1) / (np.std(s2) + 1e-8)
        h_pos = s1 + alpha_pos * s2
        pos_signal[start:end] += h_pos - np.mean(h_pos)

        xs = 3.0 * cn[:, 0] - 2.0 * cn[:, 1]
        ys = 1.5 * cn[:, 0] + cn[:, 1] - 1.5 * cn[:, 2]
        alpha_chrom = np.std(xs) / (np.std(ys) + 1e-8)
        h_chrom = xs - alpha_chrom * ys
        chrom_signal[start:end] += h_chrom - np.mean(h_chrom)

    best_method = "POS"
    best_snr = -99.0
    best_bpm = 72.0

    for name, raw in (("POS", pos_signal), ("CHROM", chrom_signal)):
        filtered = _bandpass_filter(raw, fs)
        nperseg = min(len(filtered), max(64, int(round(fs * 8))))
        freqs, psd = signal.welch(filtered, fs=fs, nperseg=nperseg, nfft=max(256, nperseg * 2))
        mask = (freqs >= 0.75) & (freqs <= 2.8)
        if not np.any(mask):
            continue
        band_freqs = freqs[mask]
        band_psd = psd[mask]
        peak_idx = int(np.argmax(band_psd))
        f_peak = float(band_freqs[peak_idx])
        sig_mask = np.abs(band_freqs - f_peak) <= 0.16
        p_sig = float(np.sum(band_psd[sig_mask]))
        p_noise = float(np.sum(band_psd[~sig_mask])) + 1e-12
        snr_db = float(10.0 * np.log10(max(p_sig, 1e-12) / p_noise))
        if snr_db > best_snr:
            best_snr = snr_db
            best_method = name
            best_bpm = f_peak * 60.0

    score = float(np.clip((best_snr + 6.0) / 12.0, 0.0, 1.0))
    return best_method, round(best_bpm, 1), round(best_snr, 2), round(score, 4)


def _extract_wav_16k(video_path: str, wav_path: str) -> bool:
    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    cmd = [
        ffmpeg_exe,
        "-y",
        "-i",
        video_path,
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-af",
        "highpass=f=80,lowpass=f=4000,dynaudnorm=f=150:g=11:p=0.90",
        "-f",
        "wav",
        wav_path,
    ]
    proc = subprocess.run(
        cmd,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        timeout=25,
        check=False,
    )
    return proc.returncode == 0 and os.path.exists(wav_path) and os.path.getsize(wav_path) > 44


def _read_wav_samples(wav_path: str) -> tuple[np.ndarray, int]:
    with wave.open(wav_path, "rb") as wf:
        sr = wf.getframerate()
        n_frames = wf.getnframes()
        raw = wf.readframes(n_frames)
    samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    return samples, sr


def _extract_digits_from_text(text: str) -> str:
    tokens = re.findall(r"[0-9a-zA-ZÀ-ỹ]+", text.lower())
    out: list[str] = []
    for tok in tokens:
        if tok.isdigit():
            out.append(tok)
        elif tok in _DIGIT_WORD_MAP:
            out.append(_DIGIT_WORD_MAP[tok])
    return "".join(out)


def _lcs_len(a: str, b: str) -> int:
    m, n = len(a), len(b)
    dp = [[0] * (n + 1) for _ in range(m + 1)]
    for i in range(1, m + 1):
        for j in range(1, n + 1):
            if a[i - 1] == b[j - 1]:
                dp[i][j] = dp[i - 1][j - 1] + 1
            else:
                dp[i][j] = max(dp[i - 1][j], dp[i][j - 1])
    return dp[m][n]


_WHISPER_LOCK = threading.Lock()
_WHISPER_MODEL = None


def _get_whisper_model():
    global _WHISPER_MODEL
    if _WHISPER_MODEL is not None:
        return _WHISPER_MODEL
    with _WHISPER_LOCK:
        if _WHISPER_MODEL is not None:
            return _WHISPER_MODEL
        from faster_whisper import WhisperModel  # type: ignore

        _WHISPER_MODEL = WhisperModel("tiny", device="cpu", compute_type="int8")
        return _WHISPER_MODEL


def _transcribe_digits(wav_path: str, challenge_code: str) -> tuple[bool | None, str | None, dict[str, str]]:
    """Transcribe spoken digits with faster-whisper.

    Returns (matched, message, diag):
    - matched=True: heard digits match challenge code (LCS check).
    - matched=False: Whisper clearly heard WRONG digits (fail / mismatch).
    - matched=None: No clear speech / digits extracted (inconclusive — never PASS, never false FAKE).
    """
    diag = {"raw_transcript": "", "heard_digits": "", "asr_status": "error"}
    try:
        model = _get_whisper_model()
        segments, _ = model.transcribe(
            wav_path,
            beam_size=1,
            language="vi",
            vad_filter=True,
            condition_on_previous_text=False,
            vad_parameters={
                "threshold": 0.30,
                "min_speech_duration_ms": 120,
                "min_silence_duration_ms": 250,
            },
            initial_prompt="0 1 2 3 4 5 6 7 8 9 không một hai ba bốn năm sáu bảy tám chín",
        )
        raw_text = " ".join(seg.text.strip() for seg in segments).strip()
        diag["raw_transcript"] = raw_text[:120]
        if not raw_text:
            diag["asr_status"] = "empty_transcript"
            return (
                None,
                "Không nghe rõ giọng đọc (có thể do tiếng ồn nền hoặc micro nhỏ). Vui lòng nói rõ hơn gần micro.",
                diag,
            )
        heard_digits = _extract_digits_from_text(raw_text)
        diag["heard_digits"] = heard_digits[:32]
        if not heard_digits:
            diag["asr_status"] = "no_digits_detected"
            return (
                None,
                f"Không nhận diện được chữ số rõ ràng trong giọng đọc. Whisper nghe: {raw_text[:80]}",
                diag,
            )
        # Require the complete digit sequence. LCS-only matching caused short
        # transcripts such as "000" to be accepted for a four-digit challenge.
        matched = heard_digits == challenge_code
        diag["asr_status"] = "matched" if matched else "mismatch"
        return matched, "Khớp dãy số đọc." if matched else "Dãy số đọc chưa khớp.", diag
    except Exception:
        diag["asr_status"] = "exception"
        return None, None, diag


def _compute_mar_audio_corr(
    mar_trace: np.ndarray,
    audio_env: np.ndarray,
) -> float:
    """Compute best lag-compensated correlation between mouth opening (MAR) and audio RMS envelope.

    Focuses on active speech windows (when available) so long silent head-turn segments
    do not dilute genuine lip-sync correlation.
    """
    if len(mar_trace) < 10 or len(audio_env) < 10:
        return 0.0

    # Active-window mask around segments with speech energy
    env_p85 = float(np.percentile(audio_env, 85))
    env_p20 = float(np.percentile(audio_env, 20))
    act_thresh = max(0.010, env_p20 + 0.25 * (env_p85 - env_p20))
    active = audio_env >= act_thresh
    if int(np.sum(active)) >= 6:
        # Dilate by +/- 3 frames to include lip opening slightly before sound onset
        kernel = np.ones(7, dtype=np.int32)
        active = np.convolve(active.astype(np.int32), kernel, mode="same") > 0
    if int(np.sum(active)) >= 12:
        m = mar_trace[active] - np.mean(mar_trace[active])
        a = audio_env[active] - np.mean(audio_env[active])
    else:
        m = mar_trace - np.mean(mar_trace)
        a = audio_env - np.mean(audio_env)

    if np.std(m) < 1e-6 or np.std(a) < 1e-6:
        return 0.0

    best_c = -1.0
    for lag in range(-4, 5):
        if lag == 0:
            mm, aa = m, a
        elif lag > 0:
            mm, aa = m[lag:], a[:-lag]
        else:
            mm, aa = m[:lag], a[-lag:]
        if len(mm) < 10:
            continue
        c = float(
            np.dot(mm, aa)
            / (len(mm) * (np.std(mm) + 1e-8) * (np.std(aa) + 1e-8))
        )
        if c > best_c:
            best_c = c
    return max(0.0, best_c)


def _analyze_av_sync(
    mar_trace: np.ndarray,
    frame_times: np.ndarray,
    audio_samples: np.ndarray | None,
    sr: int,
    wav_path: str,
    challenge_code: str,
) -> tuple[float | None, bool | None, str | None, dict[str, object]]:
    diag: dict[str, object] = {
        "audio_max_amp": 0.0,
        "audio_rms": 0.0,
        "mar_audio_corr": 0.0,
        "raw_transcript": "",
        "heard_digits": "",
        "asr_status": "missing_audio",
    }
    if audio_samples is None or len(audio_samples) < sr * 0.5:
        return None, None, "Không tách được âm thanh từ video.", diag

    max_amp = float(np.max(np.abs(audio_samples)))
    rms_all = float(np.sqrt(np.mean(audio_samples ** 2)))
    diag["audio_max_amp"] = round(max_amp, 4)
    diag["audio_rms"] = round(rms_all, 4)
    if max_amp < 0.008:
        diag["asr_status"] = "mic_too_quiet"
        return 0.0, None, "Âm thanh quá nhỏ hoặc micro chưa bật.", diag

    half_win = int(0.04 * sr)
    audio_env = np.zeros(len(frame_times), dtype=np.float64)
    for i, t in enumerate(frame_times):
        center = int(t * sr)
        lo = max(0, center - half_win)
        hi = min(len(audio_samples), center + half_win)
        if hi > lo:
            audio_env[i] = float(np.sqrt(np.mean(audio_samples[lo:hi] ** 2)))

    corr = _compute_mar_audio_corr(mar_trace, audio_env)
    diag["mar_audio_corr"] = round(corr, 4)

    asr_match, asr_msg, asr_diag = _transcribe_digits(wav_path, challenge_code)
    diag.update(asr_diag)

    if asr_match is True:
        spoken_match: bool | None = True
        transcript = asr_msg or "Khớp dãy số đọc."
        av_score = float(np.clip(0.35 + corr * 0.65, 0.0, 1.0))
    elif asr_match is False:
        spoken_match = False
        transcript = asr_msg or "Dãy số đọc chưa khớp."
        av_score = float(np.clip(corr * 0.5, 0.0, 1.0))
    else:
        # ASR heard nothing clear (noise/quiet mic) OR raised an error -> inconclusive (never PASS, never false FAKE)
        spoken_match = None
        transcript = asr_msg or "Chưa nghe rõ các chữ số cần đọc."
        av_score = float(np.clip(corr * 0.5, 0.0, 1.0))

    return round(av_score, 4), spoken_match, transcript, diag


def aggregate_ekyc_verdict(
    layer_results: dict[str, LayerResult],
) -> tuple[Literal["PASS", "FAKE", "INCONCLUSIVE"], str]:
    """Aggregate layer statuses into final verdict without exposing numeric thresholds.

    Rule: ONLY a measured layer with status=='fail' may trigger FAKE.
    Any missing/unmeasured/error/inconclusive layer blocks PASS and yields INCONCLUSIVE
    when no measured layer explicitly failed.
    """
    active_statuses = {
        k: v.status for k, v in layer_results.items() if v.status != "disabled"
    }
    fail_reasons = [v.label for v in layer_results.values() if v.status == "fail"]
    error_reasons = [v.label for v in layer_results.values() if v.status == "error"]
    inc_reasons = [
        v.label for v in layer_results.values() if v.status == "inconclusive"
    ]

    if fail_reasons:
        return "FAKE", "Không đạt: " + " ".join(fail_reasons)
    if error_reasons or inc_reasons:
        return "INCONCLUSIVE", "Cần kiểm tra lại: " + " ".join(
            error_reasons + inc_reasons
        )
    if active_statuses and all(st == "pass" for st in active_statuses.values()):
        return "PASS", "Đạt: tất cả các lớp kiểm tra đều hợp lệ."
    return "INCONCLUSIVE", "Cần kiểm tra lại: chưa đủ bằng chứng để xác nhận."


def _pack_layers(layer_map: dict[str, LayerResult]) -> dict[str, dict[str, str]]:
    return {k: {"status": v.status, "label": v.label} for k, v in layer_map.items()}


def _write_dev_score_log(record: dict) -> None:
    if not EKYC_DEV_LOG:
        return
    try:
        import json

        _DEV_LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
        with _DEV_LOG_PATH.open("a", encoding="utf-8") as f:
            f.write(json.dumps(record, ensure_ascii=False) + "\n")
    except OSError:
        pass


class DefendEngine:
    """Enhanced 6-layer eKYC verification engine (no numeric thresholds exposed to users)."""

    def verify(
        self,
        video_bytes: bytes,
        file_ext: str,
        challenge_code: str,
        required_actions: list[str] | None = None,
        is_virtual_cam_hint: bool = False,
        duration_hint_sec: float | None = None,
        save_video_consent: bool = False,
        dev_label: str | None = None,
    ) -> DefendOutput:
        t0 = time.perf_counter()
        digest = hashlib.sha256(video_bytes).hexdigest()
        actions = required_actions if required_actions is not None else ["speak_digits"]

        if is_virtual_cam_hint:
            layers = {
                "quality": LayerResult("fail", "Phát hiện nguồn camera ảo từ trình duyệt."),
            }
            return DefendOutput(
                verdict="FAKE",
                rppg_score=None,
                measured_bpm=None,
                rppg_method=None,
                rppg_snr_db=None,
                av_sync_score=None,
                spoken_digits_match=False,
                recognized_transcript=None,
                is_virtual_cam=True,
                duration_sec=duration_hint_sec or 0.0,
                processing_ms=int((time.perf_counter() - t0) * 1000),
                hash_id=f"0x{digest}",
                reason="Không đạt: phát hiện nguồn camera không hợp lệ.",
                video_retained=False,
                layers=_pack_layers(layers),
            )

        suffix = ".mp4" if "mp4" in file_ext.lower() else ".webm"
        tmp_video = tempfile.NamedTemporaryFile(delete=False, suffix=suffix)
        tmp_wav = tempfile.NamedTemporaryFile(delete=False, suffix=".wav")
        tmp_video_path = tmp_video.name
        tmp_wav_path = tmp_wav.name
        tmp_video.close()
        tmp_wav.close()

        try:
            with open(tmp_video_path, "wb") as f:
                f.write(video_bytes)

            has_audio = _extract_wav_16k(tmp_video_path, tmp_wav_path)
            audio_samples, sr = (
                _read_wav_samples(tmp_wav_path) if has_audio else (None, 16000)
            )

            cap = cv2.VideoCapture(tmp_video_path)
            if not cap.isOpened():
                return DefendOutput(
                    verdict="INCONCLUSIVE",
                    rppg_score=None,
                    measured_bpm=None,
                    rppg_method=None,
                    rppg_snr_db=None,
                    av_sync_score=None,
                    spoken_digits_match=None,
                    recognized_transcript=None,
                    is_virtual_cam=False,
                    duration_sec=0.0,
                    processing_ms=int((time.perf_counter() - t0) * 1000),
                    hash_id=f"0x{digest}",
                    reason="Cần kiểm tra lại: không thể đọc tệp video đã gửi. Vui lòng quay lại.",
                    video_retained=False,
                    layers=_pack_layers({"quality": LayerResult("error", "Lỗi giải mã video.")}),
                )

            raw_fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
            rgb_list: list[list[float]] = []
            mar_list: list[float] = []
            yaw_list: list[float] = []
            ear_list: list[float] = []
            timestamps: list[float] = []
            luma_list: list[float] = []
            sharpness_list: list[float] = []
            key_samples: list[tuple[np.ndarray, tuple[int, int, int, int]]] = []
            key_landmarks: list[np.ndarray | None] = []
            key_yaws: list[float] = []
            multi_face_frames = 0
            total_frames = 0

            mp_face_mesh = mp.solutions.face_mesh
            with mp_face_mesh.FaceMesh(
                static_image_mode=False,
                max_num_faces=3,
                refine_landmarks=False,
                min_detection_confidence=0.5,
                min_tracking_confidence=0.5,
            ) as face_mesh:
                frame_idx = 0
                while True:
                    ret, frame = cap.read()
                    if not ret:
                        break
                    total_frames += 1
                    pos_msec = float(cap.get(cv2.CAP_PROP_POS_MSEC) or 0.0)
                    rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                    res = face_mesh.process(rgb)

                    if res.multi_face_landmarks:
                        if len(res.multi_face_landmarks) > 1:
                            multi_face_frames += 1
                        lm = res.multi_face_landmarks[0].landmark
                        h_img, w_img, _ = rgb.shape

                        xs = [int(lm[idx].x * w_img) for idx in (10, 234, 454, 152)]
                        ys = [int(lm[idx].y * h_img) for idx in (10, 234, 454, 152)]
                        x1 = max(0, min(xs))
                        x2 = min(w_img, max(xs))
                        y1 = max(0, min(ys))
                        y2 = min(h_img, max(ys))
                        if x2 - x1 >= 24 and y2 - y1 >= 24:
                            roi = rgb[y1:y2, x1:x2]
                            mean_rgb = np.mean(roi, axis=(0, 1))
                            rgb_list.append(mean_rgb.tolist())
                            luma = float(0.299 * mean_rgb[0] + 0.587 * mean_rgb[1] + 0.114 * mean_rgb[2])
                            luma_list.append(luma)
                            if frame_idx % 5 == 0:
                                sharpness_list.append(compute_sharpness_laplacian(roi))
                            # Head yaw ratio (nose relative to cheeks midpoint)
                            cheek_mid = 0.5 * (lm[234].x + lm[454].x)
                            face_w = abs(lm[454].x - lm[234].x) + 1e-6
                            yaw_val = float((lm[1].x - cheek_mid) / face_w)
                            yaw_list.append(yaw_val)

                            if frame_idx % 10 == 0 and len(key_samples) < 24:
                                key_samples.append((frame.copy(), (x1, y1, x2, y2)))
                                le = [
                                    (lm[33].x + lm[133].x) * 0.5 * w_img,
                                    (lm[33].y + lm[133].y) * 0.5 * h_img,
                                ]
                                re = [
                                    (lm[362].x + lm[263].x) * 0.5 * w_img,
                                    (lm[362].y + lm[263].y) * 0.5 * h_img,
                                ]
                                nose = [lm[1].x * w_img, lm[1].y * h_img]
                                lmc = [lm[61].x * w_img, lm[61].y * h_img]
                                rmc = [lm[291].x * w_img, lm[291].y * h_img]
                                key_landmarks.append(
                                    np.array([le, re, nose, lmc, rmc], dtype=np.float32)
                                )
                                key_yaws.append(yaw_val)

                            # Mouth aspect ratio
                            mw = abs(lm[291].x - lm[61].x) + 1e-6
                            mh = abs(lm[14].y - lm[13].y)
                            mar_list.append(float(mh / mw))

                            # Eye aspect ratio (average left & right)
                            ear_l = _eye_aspect_ratio(lm, (33, 160, 158, 133, 153, 144))
                            ear_r = _eye_aspect_ratio(lm, (362, 385, 387, 263, 373, 380))
                            ear_list.append(0.5 * (ear_l + ear_r))

                            t_sec = (
                                pos_msec / 1000.0
                                if pos_msec > 0
                                else (
                                    frame_idx / raw_fps
                                    if 5.0 <= raw_fps <= 120.0
                                    else float(frame_idx) / 25.0
                                )
                            )
                            timestamps.append(t_sec)
                    frame_idx += 1
            cap.release()

            if len(timestamps) >= 2 and timestamps[-1] > timestamps[0] + 1.0:
                duration_sec = float(timestamps[-1] - timestamps[0])
            elif duration_hint_sec and duration_hint_sec > 1.0:
                duration_sec = float(duration_hint_sec)
                if len(timestamps) > 1:
                    timestamps = np.linspace(0.0, duration_sec, len(timestamps)).tolist()
            elif audio_samples is not None and len(audio_samples) > sr:
                duration_sec = float(len(audio_samples) / sr)
                if len(timestamps) > 1:
                    timestamps = np.linspace(0.0, duration_sec, len(timestamps)).tolist()
            else:
                duration_sec = float(len(timestamps) / 25.0)

            layer_results: dict[str, LayerResult] = {}

            # ---------------------------------------------------------------
            # Layer 1: Input Quality (single face, brightness, sharpness)
            # ---------------------------------------------------------------
            avg_luma = float(np.mean(luma_list)) if luma_list else 0.0
            avg_sharp = float(np.mean(sharpness_list)) if sharpness_list else 0.0

            if total_frames > 0 and multi_face_frames > max(3, int(0.10 * total_frames)):
                layer_results["quality"] = LayerResult("inconclusive", "Phát hiện nhiều khuôn mặt trong khung hình.")
                return DefendOutput(
                    verdict="INCONCLUSIVE",
                    rppg_score=None,
                    measured_bpm=None,
                    rppg_method=None,
                    rppg_snr_db=None,
                    av_sync_score=None,
                    spoken_digits_match=None,
                    recognized_transcript=None,
                    is_virtual_cam=False,
                    duration_sec=round(duration_sec, 1),
                    processing_ms=int((time.perf_counter() - t0) * 1000),
                    hash_id=f"0x{digest}",
                    reason="Cần kiểm tra lại: chỉ nên có một người trong khung hình. Vui lòng quay lại.",
                    video_retained=False,
                    layers=_pack_layers(layer_results),
                )

            if luma_list and avg_luma < _TH_LUMA_MIN:
                layer_results["quality"] = LayerResult("inconclusive", "Ánh sáng chưa đủ rõ.")
                return DefendOutput(
                    verdict="INCONCLUSIVE",
                    rppg_score=None,
                    measured_bpm=None,
                    rppg_method=None,
                    rppg_snr_db=None,
                    av_sync_score=None,
                    spoken_digits_match=None,
                    recognized_transcript=None,
                    is_virtual_cam=False,
                    duration_sec=round(duration_sec, 1),
                    processing_ms=int((time.perf_counter() - t0) * 1000),
                    hash_id=f"0x{digest}",
                    reason="Cần kiểm tra lại: môi trường quá tối. Vui lòng quay lại ở nơi đủ sáng.",
                    video_retained=False,
                    layers=_pack_layers(layer_results),
                )

            if sharpness_list and avg_sharp < _TH_SHARPNESS_MIN:
                layer_results["quality"] = LayerResult("inconclusive", "Hình ảnh bị mờ hoặc rung.")
                return DefendOutput(
                    verdict="INCONCLUSIVE",
                    rppg_score=None,
                    measured_bpm=None,
                    rppg_method=None,
                    rppg_snr_db=None,
                    av_sync_score=None,
                    spoken_digits_match=None,
                    recognized_transcript=None,
                    is_virtual_cam=False,
                    duration_sec=round(duration_sec, 1),
                    processing_ms=int((time.perf_counter() - t0) * 1000),
                    hash_id=f"0x{digest}",
                    reason="Cần kiểm tra lại: hình ảnh bị mờ hoặc rung. Vui lòng giữ camera ổn định và quay lại.",
                    video_retained=False,
                    layers=_pack_layers(layer_results),
                )

            if len(rgb_list) < 90 or duration_sec < 6.0 or len(key_samples) < 2:
                layer_results["quality"] = LayerResult("inconclusive", "Video quá ngắn hoặc không rõ khuôn mặt.")
                return DefendOutput(
                    verdict="INCONCLUSIVE",
                    rppg_score=None,
                    measured_bpm=None,
                    rppg_method=None,
                    rppg_snr_db=None,
                    av_sync_score=None,
                    spoken_digits_match=None,
                    recognized_transcript=None,
                    is_virtual_cam=False,
                    duration_sec=round(duration_sec, 1),
                    processing_ms=int((time.perf_counter() - t0) * 1000),
                    hash_id=f"0x{digest}",
                    reason="Cần kiểm tra lại: không đủ dữ liệu khuôn mặt rõ nét để xác thực. Vui lòng nhìn thẳng và quay lại.",
                    video_retained=False,
                    layers=_pack_layers(layer_results),
                )

            layer_results["quality"] = LayerResult("pass", "Chất lượng hình ảnh đạt yêu cầu.")

            # Helper to pick evenly-spaced key samples
            def _pick_samples(k: int) -> list[tuple[np.ndarray, tuple[int, int, int, int]]]:
                if len(key_samples) <= k:
                    return key_samples
                idxs = np.linspace(0, len(key_samples) - 1, k, dtype=int)
                return [key_samples[i] for i in idxs]

            # ---------------------------------------------------------------
            # Layer 2: Print & Screen Replay Anti-Spoofing (MiniFASNetV2 ONNX)
            # ---------------------------------------------------------------
            fas_scores: dict[str, float] | None = None
            try:
                fas = run_minifasnet_scores(_pick_samples(8))
                fas_scores = fas
                layer_results["anti_spoof"] = evaluate_antispoof_layer(fas)
            except Exception:
                layer_results["anti_spoof"] = LayerResult("error", "Bộ kiểm tra ảnh in / màn hình gặp lỗi.")

            # ---------------------------------------------------------------
            # Layer 3: Deepfake Detection (CommunityForensics ViT ONNX, MIT)
            # ---------------------------------------------------------------
            df_fake_prob: float | None = None
            if ENABLE_DEEPFAKE_DETECTOR:
                try:
                    fake_prob = run_deepfake_vit_scores(_pick_samples(3))
                    df_fake_prob = fake_prob
                    if fake_prob >= _TH_DEEPFAKE_FAKE_FAIL:
                        layer_results["deepfake"] = LayerResult("fail", "Phát hiện dấu hiệu khuôn mặt tổng hợp / ghép mặt.")
                    elif fake_prob >= _TH_DEEPFAKE_FAKE_WARN:
                        layer_results["deepfake"] = LayerResult("inconclusive", "Cần kiểm tra thêm dấu hiệu hình ảnh tổng hợp.")
                    else:
                        layer_results["deepfake"] = LayerResult("pass", "Không phát hiện dấu hiệu ghép mặt AI.")
                except Exception:
                    layer_results["deepfake"] = LayerResult("error", "Bộ phát hiện deepfake gặp lỗi.")
            else:
                layer_results["deepfake"] = LayerResult("disabled", "Đang tắt qua cấu hình đánh giá.")

            # ---------------------------------------------------------------
            # Layer 4: Random Action Challenges (head turn, blink)
            # ---------------------------------------------------------------
            if any(a in ("turn_left", "turn_right", "blink") for a in actions):
                ok_act, missing_msgs = check_head_and_blink_challenges(
                    yaw_list, ear_list, actions
                )
                if ok_act:
                    layer_results["challenge"] = LayerResult("pass", "Đã hoàn thành các thao tác yêu cầu.")
                else:
                    layer_results["challenge"] = LayerResult("inconclusive", " ".join(missing_msgs))
            else:
                layer_results["challenge"] = LayerResult("pass", "Không yêu cầu thao tác xoay mặt / chớp mắt.")

            # ---------------------------------------------------------------
            # Layer 5: Identity Consistency across near-frontal frames (SFace ONNX, Apache 2.0)
            # Filters out extreme head-turn frames (|yaw| > _TH_IDENTITY_FRONTAL_YAW) and
            # compares adjacent near-frontal frames while keeping _TH_IDENTITY_COS_MIN = 0.70.
            # ---------------------------------------------------------------
            identity_min_sim: float | None = None
            identity_frontal_count = 0
            identity_used_count = 0
            try:
                frontal_idxs = [
                    i for i, y in enumerate(key_yaws) if abs(y) <= _TH_IDENTITY_FRONTAL_YAW
                ]
                identity_frontal_count = len(frontal_idxs)
                if identity_frontal_count < 2:
                    layer_results["identity"] = LayerResult(
                        "inconclusive",
                        "Chưa đủ khung hình nhìn thẳng để kiểm tra đồng nhất danh tính.",
                    )
                else:
                    if len(frontal_idxs) <= 6:
                        sel_idxs = frontal_idxs
                    else:
                        pick = np.linspace(0, len(frontal_idxs) - 1, 6, dtype=int)
                        sel_idxs = [frontal_idxs[j] for j in pick]
                    identity_used_count = len(sel_idxs)
                    id_samples = [key_samples[i] for i in sel_idxs]
                    id_lms = [key_landmarks[i] for i in sel_idxs]
                    id_yaws = [key_yaws[i] for i in sel_idxs]
                    min_sim = compute_identity_consistency(
                        id_samples,
                        id_lms,
                        yaws=id_yaws,
                        max_abs_yaw=_TH_IDENTITY_FRONTAL_YAW,
                        compare_mode="adjacent",
                    )
                    identity_min_sim = min_sim
                    if min_sim < _TH_IDENTITY_FAIL:
                        layer_results["identity"] = LayerResult("fail", "Phát hiện khuôn mặt thay đổi trong quá trình quay.")
                    elif min_sim < _TH_IDENTITY_COS_MIN:
                        layer_results["identity"] = LayerResult("inconclusive", "Đồng nhất danh tính cần kiểm tra thêm.")
                    else:
                        layer_results["identity"] = LayerResult("pass", "Cùng một người xuyên suốt video.")
            except ValueError as exc:
                layer_results["identity"] = LayerResult("inconclusive", str(exc))
            except Exception:
                layer_results["identity"] = LayerResult("error", "Bộ kiểm tra đồng nhất danh tính gặp lỗi.")

            # ---------------------------------------------------------------
            # Layer 6: Secondary Signals (rPPG POS/CHROM + Lip-sync & Digits)
            # ---------------------------------------------------------------
            eff_fs = len(rgb_list) / max(duration_sec, 1.0)
            rgb_arr = np.asarray(rgb_list, dtype=np.float64)
            mar_arr = np.asarray(mar_list, dtype=np.float64)
            ts_arr = np.asarray(timestamps, dtype=np.float64)

            try:
                method, bpm, snr_db, rppg_score = compute_rppg_pos_and_chrom(
                    rgb_arr, eff_fs
                )
                if snr_db < _TH_RPPG_HARD_FAIL_SNR:
                    layer_results["rppg"] = LayerResult("fail", "Tín hiệu sinh học không tự nhiên.")
                elif rppg_score >= _TH_RPPG_PASS:
                    layer_results["rppg"] = LayerResult("pass", "Ghi nhận tín hiệu sinh học ổn định.")
                else:
                    layer_results["rppg"] = LayerResult("inconclusive", "Tín hiệu sinh học chưa đủ rõ.")
            except Exception:
                method, bpm, snr_db, rppg_score = None, None, None, None
                layer_results["rppg"] = LayerResult("error", "Không thể phân tích tín hiệu sinh học.")

            av_score, spoken_match, transcript, av_diag = _analyze_av_sync(
                mar_arr, ts_arr, audio_samples, sr, tmp_wav_path, challenge_code
            )
            if av_score is None:
                layer_results["lip_sync"] = LayerResult("inconclusive", "Không đọc được luồng âm thanh.")
            elif spoken_match is False:
                layer_results["lip_sync"] = LayerResult("fail", transcript or "Dãy số đọc chưa khớp.")
            elif spoken_match is None:
                layer_results["lip_sync"] = LayerResult("inconclusive", transcript or "Chưa nghe rõ giọng đọc. Vui lòng nói rõ hơn gần micro.")
            elif av_score < _TH_AV_HARD_FAIL:
                # Digits matched but correlation unmeasurable/low -> inconclusive rather than hard FAKE
                layer_results["lip_sync"] = LayerResult("inconclusive", "Độ đồng bộ khẩu hình chưa rõ ràng.")
            elif av_score >= _TH_AV_PASS:
                layer_results["lip_sync"] = LayerResult("pass", "Khẩu hình và giọng đọc phù hợp.")
            else:
                layer_results["lip_sync"] = LayerResult("inconclusive", "Độ đồng bộ khẩu hình chưa rõ ràng.")

            verdict, reason = aggregate_ekyc_verdict(layer_results)

            elapsed_ms = int((time.perf_counter() - t0) * 1000)
            _write_dev_score_log(
                {
                    "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    "dev_label": dev_label or "unlabeled",
                    "duration_sec": round(duration_sec, 2),
                    "processing_ms": elapsed_ms,
                    "verdict": verdict,
                    "required_actions": actions,
                    "quality": {
                        "avg_luma": round(avg_luma, 2),
                        "avg_sharpness": round(avg_sharp, 2),
                        "multi_face_frames": multi_face_frames,
                        "total_frames": total_frames,
                    },
                    "minifasnet": (
                        {k: round(v, 4) for k, v in fas_scores.items()}
                        if fas_scores
                        else None
                    ),
                    "deepfake_fake_prob": round(df_fake_prob, 4)
                    if df_fake_prob is not None
                    else None,
                    "identity_min_cos": round(identity_min_sim, 4)
                    if identity_min_sim is not None
                    else None,
                    "identity_frontal_candidates": identity_frontal_count,
                    "identity_used_count": identity_used_count,
                    "rppg": {
                        "method": method,
                        "bpm": bpm,
                        "snr_db": snr_db,
                        "score": rppg_score,
                    },
                    "lip_sync": {
                        "av_sync_score": av_score,
                        "spoken_digits_match": spoken_match,
                        **av_diag,
                    },
                    "challenge_geometry": {
                        "yaw_pos_delta": round(float(np.max(yaw_list) - np.median(yaw_list)), 4)
                        if yaw_list
                        else None,
                        "yaw_neg_delta": round(float(np.median(yaw_list) - np.min(yaw_list)), 4)
                        if yaw_list
                        else None,
                        "ear_ratio_p03_p80": round(
                            float(np.percentile(ear_list, 3) / (np.percentile(ear_list, 80) + 1e-6)),
                            4,
                        )
                        if ear_list
                        else None,
                    },
                    "layer_statuses": {k: v.status for k, v in layer_results.items()},
                }
            )

            return DefendOutput(
                verdict=verdict,
                rppg_score=rppg_score,
                measured_bpm=bpm,
                rppg_method=method,
                rppg_snr_db=snr_db,
                av_sync_score=av_score,
                spoken_digits_match=spoken_match,
                recognized_transcript=transcript,
                is_virtual_cam=False,
                duration_sec=round(duration_sec, 1),
                processing_ms=elapsed_ms,
                hash_id=f"0x{digest}",
                reason=reason,
                video_retained=bool(save_video_consent),
                layers=_pack_layers(layer_results),
            )
        finally:
            try:
                if os.path.exists(tmp_wav_path):
                    os.unlink(tmp_wav_path)
            except OSError:
                pass
            if not save_video_consent:
                try:
                    if os.path.exists(tmp_video_path):
                        os.unlink(tmp_video_path)
                except OSError:
                    pass


defend_engine = DefendEngine()
