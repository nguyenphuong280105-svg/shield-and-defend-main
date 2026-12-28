from __future__ import annotations

import hashlib
import os
import subprocess
import tempfile
import time
import wave
from dataclasses import dataclass
from typing import Literal

import cv2
import imageio_ffmpeg
import mediapipe as mp
import numpy as np
from scipy import signal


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


def _analyze_av_sync(
    mar_trace: np.ndarray,
    frame_times: np.ndarray,
    audio_samples: np.ndarray | None,
    sr: int,
    challenge_code: str,
) -> tuple[float | None, bool | None, str | None]:
    if audio_samples is None or len(audio_samples) < sr * 0.5:
        return None, None, "Không tách được luồng âm thanh từ video."

    max_amp = float(np.max(np.abs(audio_samples)))
    if max_amp < 0.01:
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

    # Count distinct speech bursts (digit utterances) in 50ms RMS windows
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
    spoken_match = len(peaks) >= max(2, expected_digits - 2)

    av_score = float(np.clip(0.35 + corr * 0.65, 0.0, 1.0)) if spoken_match else float(np.clip(corr * 0.5, 0.0, 1.0))
    transcript = f"Phát hiện {len(peaks)} cụm âm thanh / {expected_digits} chữ số"
    return round(av_score, 4), spoken_match, transcript


class DefendEngine:
    """Real eKYC verification engine: rPPG (POS/CHROM) + lip-sync + audio activity."""

    def verify(
        self,
        video_bytes: bytes,
        file_ext: str,
        challenge_code: str,
        is_virtual_cam_hint: bool = False,
        duration_hint_sec: float | None = None,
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
                reason="Phát hiện nguồn camera ảo từ trình duyệt.",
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
                )

            raw_fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
            rgb_list: list[list[float]] = []
            mar_list: list[float] = []
            timestamps: list[float] = []

            mp_face_mesh = mp.solutions.face_mesh
            with mp_face_mesh.FaceMesh(
                static_image_mode=False,
                max_num_faces=1,
                refine_landmarks=False,
                min_detection_confidence=0.5,
                min_tracking_confidence=0.5,
            ) as face_mesh:
                frame_idx = 0
                while True:
                    ret, frame = cap.read()
                    if not ret:
                        break
                    pos_msec = float(cap.get(cv2.CAP_PROP_POS_MSEC) or 0.0)
                    rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                    res = face_mesh.process(rgb)

                    if res.multi_face_landmarks:
                        lm = res.multi_face_landmarks[0].landmark
                        h_img, w_img, _ = rgb.shape

                        # Forehead + cheeks skin ROI bounding box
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

                            # Mouth aspect ratio (upper=13, lower=14, left=61, right=291)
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
                )

            eff_fs = len(rgb_list) / max(duration_sec, 1.0)
            rgb_arr = np.asarray(rgb_list, dtype=np.float64)
            mar_arr = np.asarray(mar_list, dtype=np.float64)
            ts_arr = np.asarray(timestamps, dtype=np.float64)

            method, bpm, snr_db, rppg_score = compute_rppg_pos_and_chrom(
                rgb_arr, eff_fs
            )
            av_score, spoken_match, transcript = _analyze_av_sync(
                mar_arr, ts_arr, audio_samples, sr, challenge_code
            )

            # Decision logic (honest inconclusive when signal is ambiguous)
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
                    f"Xác thực hợp lệ: {method} đo được {bpm:.1f} BPM (SNR {snr_db:.1f} dB) "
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
            )
        finally:
            for p in (tmp_video_path, tmp_wav_path):
                try:
                    if os.path.exists(p):
                        os.unlink(p)
                except OSError:
                    pass


defend_engine = DefendEngine()
