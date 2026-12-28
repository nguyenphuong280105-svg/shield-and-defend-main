import asyncio

import httpx
import numpy as np

from app.defend_engine import compute_rppg_pos_and_chrom
from app.main import app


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
