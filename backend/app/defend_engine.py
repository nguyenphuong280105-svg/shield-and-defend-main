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
from dataclasses import dataclass
from typing import Literal

import cv2
import imageio_ffmpeg
import mediapipe as mp
import numpy as np
from scipy import signal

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
    "eight": "8",
    "chín": "9",
    "chin": "9",
    "nine": "9",
}


class ChallengeStore:
    """Server-side one-time challenge code store with TTL (180s)."""

    def __init__(self, ttl_sec: int = 180) -> None:
        self._ttl_sec = ttl_sec
        self._lock = threading.Lock()
        self._items: dict[str, dict] = {}

    def issue(self, digits: int = 4) -> dict:
        code = "".join(str(secrets.randbelow(10)) for _ in range(digits))
        challenge_id = secrets.token_hex(12)
        now = time.time()
        expires_at = now + self._ttl_sec
        with self._lock:
            # Prune expired entries
            expired = [k for k, v in self._items.items() if v["expires_at"] < now]
            for k in expired:
                del self._items[k]
            self._items[challenge_id] = {
                "code": code,
                "expires_at": expires_at,
                "used": False,
            }
        return {
            "challenge_id": challenge_id,
            "challenge_code": code,
            "expires_in_sec": self._ttl_sec,
        }

    def consume(self, challenge_id: str, challenge_code: str) -> tuple[bool, str]:
        now = time.time()
        with self._lock:
            rec = self._items.get(challenge_id)
            if not rec:
                return False, "Mã thử thách không tồn tại hoặc đã hết hạn."
            if rec["used"]:
                return False, "Mã thử thách đã được sử dụng (chống phát lại)."
            if rec["expires_at"] < now:
                del self._items[challenge_id]
                return False, "Mã thử thách đã hết hạn."
            if rec["code"] != challenge_code:
                return False, "Mã thử thách không khớp."
            rec["used"] = True
            return True, "OK"


challenge_store = ChallengeStore(ttl_sec=180)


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


def _bandpass_filter(sig: np.ndarray, fs: float, low: float = 0.7, high: float = 3.0) -> np.ndarray:
    if len(sig) < 24 or fs <= high * 2.1:
        return sig - np.mean(sig)
    nyq = 0.5 * fs
    b, a = signal.butter(3, [low / nyq, high / nyq], btype="band")
    return signal.filtfilt(b, a, sig)


def compute_rppg_pos_and_chrom(
    rgb_trace: np.ndarray, fs: float
) -> tuple[str, float, float, float]:
    """
    Computes heart rate (BPM), SNR (dB), and normalized liveness score [0, 1]
    using POS (Wang et al. 2017) and CHROM (De Haan & Jeanne 2013), selecting
    the method with higher spectral SNR.
    """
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

        # POS projection
        s1 = cn[:, 1] - cn[:, 2]
        s2 = cn[:, 1] + cn[:, 2] - 2.0 * cn[:, 0]
        alpha_pos = np.std(s1) / (np.std(s2) + 1e-8)
        h_pos = s1 + alpha_pos * s2
        pos_signal[start:end] += h_pos - np.mean(h_pos)

        # CHROM projection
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

    # Map SNR [-6 dB .. +6 dB] -> [0.0 .. 1.0]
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


def _transcribe_digits(wav_path: str, challenge_code: str) -> tuple[bool | None, str | None]:
    """Run local faster-whisper (tiny, int8) to verify spoken challenge digits."""
    try:
        model = _get_whisper_model()
        segments, _ = model.transcribe(
            wav_path,
            beam_size=1,
            vad_filter=True,
            initial_prompt="0 1 2 3 4 5 6 7 8 9 không một hai ba bốn năm sáu bảy tám chín",
        )
        raw_text = " ".join(seg.text.strip() for seg in segments).strip()
        if not raw_text:
            return False, "ASR không nghe thấy chữ số rõ ràng."
        heard_digits = _extract_digits_from_text(raw_text)
        if not heard_digits:
            return False, f'ASR nghe: "{raw_text}" (không có chữ số).'
        lcs = _lcs_len(challenge_code, heard_digits)
        matched = lcs >= max(2, len(challenge_code) - 1)
        return matched, f'ASR: "{raw_text}" -> [{heard_digits}]'
    except Exception:
        return None, None


def _analyze_av_sync(
    mar_trace: np.ndarray,
    frame_times: np.ndarray,
    audio_samples: np.ndarray | None,
    sr: int,
    wav_path: str,
    challenge_code: str,
) -> tuple[float | None, bool | None, str | None]:
    if audio_samples is None or len(audio_samples) < sr * 0.5:
        return None, None, "Không tách được luồng âm thanh từ video."

    max_amp = float(np.max(np.abs(audio_samples)))
    if max_amp < 0.008:
        return 0.0, False, "Âm thanh quá nhỏ hoặc micro bị tắt."

    # Compute frame-aligned audio RMS envelope
    half_win = int(0.04 * sr)
    audio_env = np.zeros(len(frame_times), dtype=np.float64)
    for i, t in enumerate(frame_times):
        center = int(t * sr)
        lo = max(0, center - half_win)
        hi = min(len(audio_samples), center + half_win)
        if hi > lo:
            audio_env[i] = float(np.sqrt(np.mean(audio_samples[lo:hi] ** 2)))

    # Lag-tolerant Pearson correlation between mouth aperture & audio envelope
    m = mar_trace - np.mean(mar_trace)
    a = audio_env - np.mean(audio_env)
    m_std = np.std(m)
    a_std = np.std(a)
    if m_std < 1e-6 or a_std < 1e-6:
        corr = 0.0
    else:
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
            c = float(np.dot(mm, aa) / (len(mm) * (np.std(mm) + 1e-8) * (np.std(aa) + 1e-8)))
            if c > best_c:
                best_c = c
        corr = max(0.0, best_c)

    # Layer 2 speech recognition (faster-whisper); fall back to burst count if ASR unavailable
    asr_match, asr_transcript = _transcribe_digits(wav_path, challenge_code)

    hop = int(0.05 * sr)
    rms_50ms = np.array(
        [
            float(np.sqrt(np.mean(audio_samples[i : i + hop] ** 2)))
            for i in range(0, len(audio_samples) - hop, hop)
        ],
        dtype=np.float64,
    )
    thresh = max(0.015, float(np.percentile(rms_50ms, 85)) * 0.25)
    peaks, _ = signal.find_peaks(rms_50ms, height=thresh, distance=4)
    expected_digits = len(challenge_code)

    if asr_match is not None and asr_transcript is not None:
        spoken_match = asr_match
        transcript = asr_transcript
    else:
        spoken_match = len(peaks) >= max(2, expected_digits - 2)
        transcript = f"Phát hiện {len(peaks)} cụm âm thanh / {expected_digits} chữ số"

    av_score = (
        float(np.clip(0.35 + corr * 0.65, 0.0, 1.0))
        if spoken_match
        else float(np.clip(corr * 0.5, 0.0, 1.0))
    )
    return round(av_score, 4), spoken_match, transcript


class DefendEngine:
    """Real eKYC verification engine: input checks + ASR + lip-sync + rPPG (POS/CHROM)."""

    def verify(
        self,
        video_bytes: bytes,
        file_ext: str,
        challenge_code: str,
        is_virtual_cam_hint: bool = False,
        duration_hint_sec: float | None = None,
        save_video_consent: bool = False,
    ) -> DefendOutput:
        t0 = time.perf_counter()
        digest = hashlib.sha256(video_bytes).hexdigest()

        if is_virtual_cam_hint:
            return DefendOutput(
                verdict="FAKE",
                rppg_score=0.0,
                measured_bpm=None,
                rppg_method=None,
                rppg_snr_db=None,
                av_sync_score=0.0,
                spoken_digits_match=False,
                recognized_transcript=None,
                is_virtual_cam=True,
                duration_sec=duration_hint_sec or 0.0,
                processing_ms=int((time.perf_counter() - t0) * 1000),
                hash_id=f"0x{digest}",
                reason="Phát hiện nguồn camera ảo từ nhãn thiết bị trình duyệt.",
                video_retained=False,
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
                    reason="Chưa kết luận được: không thể giải mã tệp video.",
                    video_retained=False,
                )

            raw_fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
            rgb_list: list[list[float]] = []
            mar_list: list[float] = []
            timestamps: list[float] = []
            luma_list: list[float] = []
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
                        if x2 - x1 >= 20 and y2 - y1 >= 20:
                            roi = rgb[y1:y2, x1:x2]
                            mean_rgb = np.mean(roi, axis=(0, 1))
                            rgb_list.append(mean_rgb.tolist())
                            luma = float(0.299 * mean_rgb[0] + 0.587 * mean_rgb[1] + 0.114 * mean_rgb[2])
                            luma_list.append(luma)

                            mw = abs(lm[291].x - lm[61].x) + 1e-6
                            mh = abs(lm[14].y - lm[13].y)
                            mar_list.append(float(mh / mw))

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

            # Compute effective duration & FPS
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

            # Layer 1 checks: single face, sufficient lighting, sufficient frames
            if total_frames > 0 and multi_face_frames > max(3, int(0.10 * total_frames)):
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
                    reason=(
                        f"Chưa kết luận được: phát hiện nhiều hơn 1 khuôn mặt ở "
                        f"{multi_face_frames}/{total_frames} khung hình."
                    ),
                    video_retained=False,
                )

            avg_luma = float(np.mean(luma_list)) if luma_list else 0.0
            if luma_list and avg_luma < 40.0:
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
                    reason=(
                        f"Chưa kết luận được: ánh sáng khuôn mặt quá yếu "
                        f"(độ sáng TB {avg_luma:.0f}/255 < 40)."
                    ),
                    video_retained=False,
                )

            if len(rgb_list) < 90 or duration_sec < 6.0:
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
                    reason=(
                        f"Chưa kết luận được: chỉ thu được {len(rgb_list)} khung hình có khuôn mặt "
                        f"({duration_sec:.1f}s), chưa đủ dài để đo rPPG ổn định (cần >= 10s)."
                    ),
                    video_retained=False,
                )

            eff_fs = len(rgb_list) / max(duration_sec, 1.0)
            rgb_arr = np.asarray(rgb_list, dtype=np.float64)
            mar_arr = np.asarray(mar_list, dtype=np.float64)
            ts_arr = np.asarray(timestamps, dtype=np.float64)

            method, bpm, snr_db, rppg_score = compute_rppg_pos_and_chrom(
                rgb_arr, eff_fs
            )
            av_score, spoken_match, transcript = _analyze_av_sync(
                mar_arr, ts_arr, audio_samples, sr, tmp_wav_path, challenge_code
            )

            # Layer 5 verdict (never return PASS when audio/rPPG signal is missing or weak)
            if av_score is None:
                verdict: Literal["PASS", "FAKE", "INCONCLUSIVE"] = "INCONCLUSIVE"
                reason = "Chưa kết luận được: không đọc được luồng âm thanh micro."
            elif snr_db < -4.5:
                verdict = "FAKE"
                reason = (
                    f"Không phát hiện nhịp sống rPPG ({method} SNR={snr_db:.1f} dB) — "
                    "nghi ngờ ảnh/video giả mạo."
                )
            elif spoken_match is False or av_score < 0.35:
                verdict = "FAKE"
                reason = (
                    f"Giọng đọc hoặc khẩu hình không khớp với mã thử thách ({transcript})."
                )
            elif rppg_score >= 0.45 and av_score >= 0.5:
                verdict = "PASS"
                reason = (
                    f"Đạt: {method} đo được {bpm:.1f} BPM (SNR {snr_db:.1f} dB) "
                    f"và đồng bộ A/V {(av_score * 100):.0f}%."
                )
            else:
                verdict = "INCONCLUSIVE"
                reason = (
                    f"Chưa kết luận được: tín hiệu rPPG ({method} SNR={snr_db:.1f} dB) "
                    "hoặc đồng bộ A/V chưa đủ rõ nét. Vui lòng thử lại nơi đủ sáng."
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
                processing_ms=int((time.perf_counter() - t0) * 1000),
                hash_id=f"0x{digest}",
                reason=reason,
                video_retained=bool(save_video_consent),
            )
        finally:
            # Always delete temporary audio; delete video unless explicit retention consent was given
            for p in (tmp_wav_path,):
                try:
                    if os.path.exists(p):
                        os.unlink(p)
                except OSError:
                    pass
            if not save_video_consent:
                try:
                    if os.path.exists(tmp_video_path):
                        os.unlink(tmp_video_path)
                except OSError:
                    pass


defend_engine = DefendEngine()
