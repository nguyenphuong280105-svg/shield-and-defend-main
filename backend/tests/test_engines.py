import asyncio
import base64
import io
from pathlib import Path

import httpx
import numpy as np
from PIL import Image

from app.defend_engine import (
    _extract_digits_from_text,
    _lcs_len,
    check_head_and_blink_challenges,
    compute_rppg_pos_and_chrom,
    compute_sharpness_laplacian,
)
from app.main import app

FIXTURE_PORTRAIT = Path(__file__).resolve().parent / "fixtures" / "portrait_test.png"


def _request(method: str, url: str, **kwargs) -> httpx.Response:
    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(
            transport=transport, base_url="http://test"
        ) as client:
            return await client.request(method, url, **kwargs)

    return asyncio.run(_run())


def test_health_endpoint():
    res = _request("GET", "/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_rppg_pos_and_chrom_detects_synthetic_72bpm_pulse():
    fs = 25.0
    duration = 15.0
    t = np.arange(0, duration, 1.0 / fs)
    # 72 BPM = 1.2 Hz pulse with realistic skin channel weights (strongest in Green)
    pulse = np.sin(2.0 * np.pi * 1.2 * t)
    rng = np.random.default_rng(42)
    r = 160.0 + 0.35 * pulse + rng.normal(0, 0.08, len(t))
    g = 128.0 + 1.15 * pulse + rng.normal(0, 0.08, len(t))
    b = 110.0 + 0.45 * pulse + rng.normal(0, 0.08, len(t))
    rgb = np.stack([r, g, b], axis=1)

    method, bpm, snr_db, score = compute_rppg_pos_and_chrom(rgb, fs)
    assert method in ("POS", "CHROM")
    assert 66.0 <= bpm <= 78.0
    assert snr_db > 2.0
    assert score >= 0.65


def test_rppg_rejects_flat_spoof_signal():
    fs = 25.0
    duration = 15.0
    t = np.arange(0, duration, 1.0 / fs)
    rng = np.random.default_rng(7)
    rgb = 140.0 + rng.normal(0, 0.4, (len(t), 3))

    _, _, snr_db, score = compute_rppg_pos_and_chrom(rgb, fs)
    assert snr_db < 1.0
    assert score < 0.6


def test_defend_challenge_one_time_use():
    c_res = _request("GET", "/api/defend/challenge")
    assert c_res.status_code == 200
    ch = c_res.json()
    assert len(ch["challenge_code"]) == 4
    assert ch["expires_in_sec"] == 180

    # First use consumes challenge (returns INCONCLUSIVE on dummy video, not 400)
    first = _request(
        "POST",
        "/api/defend/verify",
        data={
            "challenge_code": ch["challenge_code"],
            "challenge_id": ch["challenge_id"],
            "device_info": "pytest",
        },
        files={"video": ("test.webm", b"\x1a\x45\xdf\xa3dummy", "video/webm")},
    )
    assert first.status_code == 200
    assert first.json()["video_retained"] is False

    # Replay with same challenge_id is rejected with 400
    replay = _request(
        "POST",
        "/api/defend/verify",
        data={
            "challenge_code": ch["challenge_code"],
            "challenge_id": ch["challenge_id"],
            "device_info": "pytest",
        },
        files={"video": ("test.webm", b"\x1a\x45\xdf\xa3dummy", "video/webm")},
    )
    assert replay.status_code == 400


def test_speech_digit_extraction_vietnamese_and_english():
    assert _extract_digits_from_text("tám bốn chín hai") == "8492"
    assert _extract_digits_from_text("one two 3 four") == "1234"
    assert _lcs_len("8492", "8492") == 4


def test_ekyc_quality_and_challenge_helpers():
    # Flat blurred image has very low Laplacian variance
    flat = np.full((64, 64, 3), 120, dtype=np.uint8)
    assert compute_sharpness_laplacian(flat) < 1.0

    # Random challenge bundle includes 1 turn + blink + speak_digits
    c_res = _request("GET", "/api/defend/challenge")
    assert c_res.status_code == 200
    ch = c_res.json()
    action_ids = {a["id"] for a in ch["actions"]}
    assert "blink" in action_ids
    assert "speak_digits" in action_ids
    assert ("turn_left" in action_ids) or ("turn_right" in action_ids)

    # Static face (no yaw change, no blink) fails action challenge
    ok_static, msgs_static = check_head_and_blink_challenges(
        yaw_trace=[0.0] * 25,
        ear_trace=[0.30] * 25,
        required_actions=["turn_left", "blink"],
    )
    assert ok_static is False
    assert len(msgs_static) == 2

    # Valid turn + blink passes action challenge
    yaw = [0.0] * 10 + [0.18, 0.22, 0.20, 0.14] + [0.0] * 11
    ear = [0.30] * 12 + [0.12, 0.10] + [0.30] * 11
    ok_valid, msgs_valid = check_head_and_blink_challenges(
        yaw_trace=yaw,
        ear_trace=ear,
        required_actions=["turn_left", "blink"],
    )
    assert ok_valid is True
    assert msgs_valid == []


def test_ekyc_response_hides_numeric_thresholds():
    res = _request(
        "POST",
        "/api/defend/verify",
        data={"challenge_code": "1234", "device_info": "pytest"},
        files={"video": ("bad.webm", b"\x1a\x45\xdf\xa3dummy", "video/webm")},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["verdict"] == "INCONCLUSIVE"
    assert "SNR" not in body["reason"]
    assert "<" not in body["reason"]
    assert ">=" not in body["reason"]


def test_defend_rejects_invalid_challenge_code():
    res = _request(
        "POST",
        "/api/defend/verify",
        data={"challenge_code": "abc", "device_info": "pytest"},
        files={"video": ("test.webm", b"dummy", "video/webm")},
    )
    assert res.status_code == 400


def test_shield_rejects_invalid_epsilon():
    res = _request(
        "POST",
        "/api/shield/protect",
        data={"epsilon": "0.25", "method": "FGSM"},
        files={"image": ("test.png", b"dummy", "image/png")},
    )
    assert res.status_code == 400


def test_shield_rejects_image_without_face():
    blank = Image.new("RGB", (256, 256), (120, 120, 120))
    buf = io.BytesIO()
    blank.save(buf, format="PNG")

    res = _request(
        "POST",
        "/api/shield/protect",
        data={"epsilon": "0.03", "method": "FGSM"},
        files={"image": ("blank.png", buf.getvalue(), "image/png")},
    )
    assert res.status_code == 422
    body = res.json()
    assert "khuôn mặt" in body["detail"].lower()
    assert "protected_image_url" not in body


def test_shield_fgsm_preserves_resolution_and_measures_cross_model():
    img_bytes = FIXTURE_PORTRAIT.read_bytes()
    orig_im = Image.open(io.BytesIO(img_bytes))

    res = _request(
        "POST",
        "/api/shield/protect",
        data={"epsilon": "0.03", "method": "FGSM"},
        files={"image": ("portrait.png", img_bytes, "image/png")},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["face_detected"] is True
    assert body["method"] == "FGSM"
    assert body["original_width"] == orig_im.width
    assert body["original_height"] == orig_im.height
    assert 0.0 <= body["evasion_score"] <= 1.0
    assert 0.0 <= body["jpeg_evasion_score"] <= 1.0
    assert 0.0 <= body["resize_evasion_score"] <= 1.0
    assert -1.0 <= body["similarity_before"] <= 1.0
    assert -1.0 <= body["similarity_after_jpeg"] <= 1.0
    assert -1.0 <= body["similarity_after_resize"] <= 1.0
    assert body["psnr"] > 25.0
    assert 0.0 < body["ssim"] <= 1.0

    b64 = body["protected_image_url"].split(",", 1)[1]
    out_im = Image.open(io.BytesIO(base64.b64decode(b64)))
    assert out_im.size == orig_im.size


def test_shield_pgd_runs_and_returns_valid_metrics():
    img_bytes = FIXTURE_PORTRAIT.read_bytes()
    res = _request(
        "POST",
        "/api/shield/protect",
        data={"epsilon": "0.03", "method": "PGD"},
        files={"image": ("portrait.png", img_bytes, "image/png")},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["method"] == "PGD"
    assert body["face_detected"] is True
    assert body["psnr"] > 25.0
    assert 0.0 <= body["resize_evasion_score"] <= 1.0
