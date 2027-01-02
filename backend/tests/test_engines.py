import asyncio
import base64
import io
from pathlib import Path

import cv2
import httpx
import numpy as np
import torch
from PIL import Image

from app.defend_engine import (
    _extract_digits_from_text,
    _lcs_len,
    check_head_and_blink_challenges,
    compute_rppg_pos_and_chrom,
    compute_sharpness_laplacian,
    run_minifasnet_scores,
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
    body = res.json()
    assert body["status"] == "ok"
    assert isinstance(body["dev_log_enabled"], bool)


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


def test_defend_verify_requires_challenge_id():
    res = _request(
        "POST",
        "/api/defend/verify",
        data={"challenge_code": "1234", "device_info": "pytest"},
        files={"video": ("test.webm", b"\x1a\x45\xdf\xa3dummy", "video/webm")},
    )
    assert res.status_code == 422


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
    assert _extract_digits_from_text("chiến chiến không năm") == "9905"
    assert _lcs_len("8492", "8492") == 4


def test_pgd_eot_differentiable_view_is_deterministic_and_valid():
    from app.shield_engine import ShieldEngine

    aligned = torch.rand((1, 3, 160, 160), dtype=torch.float32) * 2.0 - 1.0
    rng_a = torch.Generator(device="cpu")
    rng_a.manual_seed(2026)
    rng_b = torch.Generator(device="cpu")
    rng_b.manual_seed(2026)

    view_a = ShieldEngine._eot_aligned_view(aligned, rng_a, sample_index=0)
    view_b = ShieldEngine._eot_aligned_view(aligned, rng_b, sample_index=0)

    assert view_a.shape == (1, 3, 160, 160)
    assert torch.isfinite(view_a).all()
    assert torch.all((view_a >= -1.0) & (view_a <= 1.0))
    assert torch.allclose(view_a, view_b, atol=1e-7)


def test_pgd_eot_ensemble_protects_fixture_with_fixed_seed():
    from app.shield_engine import shield_engine

    image_bytes = FIXTURE_PORTRAIT.read_bytes()
    single_output = shield_engine.protect(
        image_bytes=image_bytes,
        epsilon=0.01,
        method="PGD_EOT",
        seed=2026,
    )
    output = shield_engine.protect(
        image_bytes=image_bytes,
        epsilon=0.01,
        method="PGD_EOT_ENSEMBLE",
        seed=2026,
    )

    assert single_output.method == "PGD_EOT"
    assert single_output.protected_png_bytes.startswith(b"\x89PNG")
    assert output.face_detected is True
    assert output.method == "PGD_EOT_ENSEMBLE"
    assert output.protected_png_bytes.startswith(b"\x89PNG")
    assert 0.0 <= output.psnr <= 100.0
    assert 0.0 <= output.ssim <= 1.0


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


def test_minifasnet_class_order_and_preprocessing():
    img = cv2.imread(str(FIXTURE_PORTRAIT))
    h, w, _ = img.shape
    box = (int(w * 0.22), int(h * 0.16), int(w * 0.78), int(h * 0.72))

    # Probabilities must sum to 1 (softmax over raw logits)
    clean = run_minifasnet_scores([(img, box)])
    assert abs((clean["print_mean"] + clean["live_mean"] + clean["replay_mean"]) - 1.0) < 1e-4
    # Index 1 is live for a clear portrait under BGR [0, 255] scale=2.7
    assert clean["live_mean"] > 0.9

    # Dark blank frame must NOT be classified as live
    dark = np.full_like(img, 20)
    dark_scores = run_minifasnet_scores([(dark, box)])
    assert dark_scores["live_mean"] < 0.3
    assert dark_scores["replay_mean"] > 0.5


def test_head_turn_direction_is_strictly_enforced():
    # Moving ONLY in negative direction (user turning RIGHT) must FAIL turn_left
    yaw_right_only = [0.0] * 10 + [-0.18, -0.22, -0.20, -0.14] + [0.0] * 11
    ear_blink = [0.30] * 12 + [0.12, 0.10] + [0.30] * 11
    ok_lr, msgs_lr = check_head_and_blink_challenges(
        yaw_trace=yaw_right_only,
        ear_trace=ear_blink,
        required_actions=["turn_left", "blink"],
    )
    assert ok_lr is False
    assert any("trái" in m for m in msgs_lr)

    # Moving ONLY in positive direction (user turning LEFT) must FAIL turn_right
    yaw_left_only = [0.0] * 10 + [0.18, 0.22, 0.20, 0.14] + [0.0] * 11
    ok_rl, msgs_rl = check_head_and_blink_challenges(
        yaw_trace=yaw_left_only,
        ear_trace=ear_blink,
        required_actions=["turn_right", "blink"],
    )
    assert ok_rl is False
    assert any("phải" in m for m in msgs_rl)

    # Missing blink must FAIL even when turn direction is right
    ear_no_blink = [0.30] * 25
    ok_nb, msgs_nb = check_head_and_blink_challenges(
        yaw_trace=yaw_left_only,
        ear_trace=ear_no_blink,
        required_actions=["turn_left", "blink"],
    )
    assert ok_nb is False
    assert any("chớp mắt" in m for m in msgs_nb)


def test_ekyc_response_hides_numeric_thresholds():
    challenge = _request("GET", "/api/defend/challenge").json()
    res = _request(
        "POST",
        "/api/defend/verify",
        data={
            "challenge_code": challenge["challenge_code"],
            "challenge_id": challenge["challenge_id"],
            "device_info": "pytest",
        },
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
        data={
            "challenge_code": "abc",
            "challenge_id": "missing-or-invalid",
            "device_info": "pytest",
        },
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


def test_lip_sync_empty_asr_returns_inconclusive_not_fake(monkeypatch):
    """Regression test: when Whisper/VAD returns empty transcript on noisy/quiet audio,
    lip_sync must return spoken_match=None (INCONCLUSIVE), never False (FAKE) and never True (PASS).
    """
    from app import defend_engine as de

    class _EmptyWhisper:
        def transcribe(self, *args, **kwargs):
            return iter([]), None

    monkeypatch.setattr(de, "_get_whisper_model", lambda: _EmptyWhisper())
    sr = 16000
    # 2s noisy low-amplitude audio above mic_too_quiet floor (0.008)
    rng = np.random.default_rng(7)
    audio = rng.normal(0.0, 0.015, 2 * sr).astype(np.float32)
    mar = np.full(50, 0.25, dtype=np.float64)
    ts = np.linspace(0.0, 2.0, 50)
    score, match, msg, diag = de._analyze_av_sync(mar, ts, audio, sr, "dummy.wav", "4829")
    assert match is None
    assert diag["asr_status"] == "empty_transcript"
    assert score is not None and score < 0.5
    assert "không nghe rõ" in (msg or "").lower()


def test_lip_sync_wrong_digits_still_fails(monkeypatch):
    """Regression test: when Whisper clearly hears WRONG digits, spoken_match must be False (FAKE)."""
    from app import defend_engine as de

    class _Seg:
        text = "1 2 3 4"

    class _WrongWhisper:
        def transcribe(self, *args, **kwargs):
            return iter([_Seg()]), None

    monkeypatch.setattr(de, "_get_whisper_model", lambda: _WrongWhisper())
    sr = 16000
    audio = np.full(sr, 0.05, dtype=np.float32)
    mar = np.full(25, 0.25, dtype=np.float64)
    ts = np.linspace(0.0, 1.0, 25)
    _, match, msg, diag = de._analyze_av_sync(mar, ts, audio, sr, "dummy.wav", "4829")
    assert match is False
    assert diag["asr_status"] == "mismatch"
    assert diag["heard_digits"] == "1234"
    assert "chưa khớp" in (msg or "").lower()


def test_lip_sync_short_digit_transcript_must_not_match(monkeypatch):
    """A short transcript must not match a longer challenge via LCS."""
    from app import defend_engine as de

    class _Seg:
        text = "không không không"

    class _ShortDigitsWhisper:
        def transcribe(self, *args, **kwargs):
            return iter([_Seg()]), None

    monkeypatch.setattr(de, "_get_whisper_model", lambda: _ShortDigitsWhisper())
    sr = 16000
    audio = np.full(sr, 0.05, dtype=np.float32)
    mar = np.full(25, 0.25, dtype=np.float64)
    ts = np.linspace(0.0, 1.0, 25)
    _, match, _, diag = de._analyze_av_sync(
        mar, ts, audio, sr, "dummy.wav", "0030"
    )
    assert match is False
    assert diag["heard_digits"] == "000"


def test_active_window_mar_audio_corr_survives_long_silence():
    """Regression test: 7s silence/head-turn + 3s synced speaking must still yield strong correlation."""
    from app.defend_engine import _compute_mar_audio_corr

    n = 250  # 10s @ 25 fps
    audio_env = np.full(n, 0.002, dtype=np.float64)
    mar = np.full(n, 0.12, dtype=np.float64)
    # 3s active speech burst (frames 150..225)
    t = np.linspace(0, 4 * np.pi, 75)
    burst = 0.5 * (1.0 - np.cos(t))
    audio_env[150:225] = 0.002 + 0.12 * burst
    mar[150:225] = 0.12 + 0.25 * burst

    corr = _compute_mar_audio_corr(mar, audio_env)
    assert corr > 0.85


def test_sface_identity_consistency_aligned_112():
    """Verify SFace uses exact OpenCV FaceRecognizerSF (RGB [0,255]) with 5-point 112x112 alignment,
    and respects the calibrated threshold (_TH_IDENTITY_COS_MIN = 0.70).
    Note: calibration sample is small (21 synthetic same-person + 15 AI diff-person pairs).
    """
    import cv2
    import mediapipe as mp
    from app.defend_engine import (
        _TH_IDENTITY_COS_MIN,
        align_face_5pts_112,
        compute_identity_consistency,
    )

    assert _TH_IDENTITY_COS_MIN == 0.70

    bgr = cv2.imread(str(FIXTURE_PORTRAIT))
    assert bgr is not None
    h, w = bgr.shape[:2]
    with mp.solutions.face_mesh.FaceMesh(static_image_mode=True, max_num_faces=1) as fm:
        res = fm.process(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
        assert res.multi_face_landmarks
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

    aligned = align_face_5pts_112(bgr, pts5)
    assert aligned.shape == (112, 112, 3)

    # Same person after JPEG Q=45 compression must score well above calibrated threshold (0.70)
    _, enc = cv2.imencode(".jpg", bgr, [int(cv2.IMWRITE_JPEG_QUALITY), 45])
    bgr_j45 = cv2.imdecode(enc, cv2.IMREAD_COLOR)
    box = (0, 0, w, h)
    sim_same = compute_identity_consistency(
        [(bgr, box), (bgr_j45, box)], [pts5, pts5]
    )
    assert sim_same >= _TH_IDENTITY_COS_MIN
    assert sim_same > 0.90

    # Synthetic impostor check: vertically flipped face must fail calibrated threshold
    bgr_flip = cv2.flip(bgr, 0)
    sim_impostor = compute_identity_consistency(
        [(bgr, box), (bgr_flip, box)], [pts5, None]
    )
    assert sim_impostor < _TH_IDENTITY_COS_MIN


def test_missing_signals_in_two_layers_with_matched_digits_yields_inconclusive():
    """Regression test: when 2 layers cannot measure scores (None/error/inconclusive)
    and digits matched, final verdict MUST be INCONCLUSIVE — NEVER FAKE and NEVER PASS.
    """
    from app.defend_engine import LayerResult, aggregate_ekyc_verdict

    layers = {
        "quality": LayerResult("pass", "Chất lượng hình ảnh đạt yêu cầu."),
        "anti_spoof": LayerResult("pass", "Không phát hiện ảnh in hoặc màn hình phát lại."),
        "deepfake": LayerResult("disabled", "Đang tắt qua cấu hình đánh giá."),
        "challenge": LayerResult("pass", "Đã hoàn thành các thao tác yêu cầu."),
        "identity": LayerResult("pass", "Cùng một người xuyên suốt video."),
        "rppg": LayerResult("error", "Không thể phân tích tín hiệu sinh học."),
        "lip_sync": LayerResult("inconclusive", "Độ đồng bộ khẩu hình chưa rõ ràng."),
    }
    verdict, reason = aggregate_ekyc_verdict(layers)
    assert verdict == "INCONCLUSIVE"
    assert verdict != "FAKE"
    assert "cần kiểm tra lại" in reason.lower()

    # Only when a measured layer explicitly has status=='fail' may verdict be FAKE
    layers_with_fail = dict(layers)
    layers_with_fail["identity"] = LayerResult(
        "fail", "Phát hiện khuôn mặt thay đổi trong quá trình quay."
    )
    v2, r2 = aggregate_ekyc_verdict(layers_with_fail)
    assert v2 == "FAKE"
    assert "không đạt" in r2.lower()


def test_identity_filters_extreme_head_turn_same_person():
    """Same person with a wide head-turn peak (yaw=0.56) must NOT drop below 0.70
    when near-frontal yaw filtering is applied. Threshold 0.70 remains unchanged.
    """
    import cv2
    import mediapipe as mp
    from app.defend_engine import _TH_IDENTITY_COS_MIN, compute_identity_consistency

    assert _TH_IDENTITY_COS_MIN == 0.70
    bgr = cv2.imread(str(FIXTURE_PORTRAIT))
    assert bgr is not None
    h, w = bgr.shape[:2]
    box = (0, 0, w, h)

    with mp.solutions.face_mesh.FaceMesh(static_image_mode=True, max_num_faces=1) as fm:
        res = fm.process(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
        assert res.multi_face_landmarks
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

    # Simulate an extreme head-turn frame whose similarity would fall below 0.70
    extreme_turn_frame = cv2.flip(bgr, 0)
    _, enc = cv2.imencode(".jpg", bgr, [int(cv2.IMWRITE_JPEG_QUALITY), 45])
    same_j45 = cv2.imdecode(enc, cv2.IMREAD_COLOR)

    samples = [(bgr, box), (extreme_turn_frame, box), (same_j45, box)]
    lms = [pts5, None, pts5]
    yaws = [0.02, 0.56, -0.05]

    # Without filtering, the extreme frame causes failure (< 0.70)
    sim_unfiltered = compute_identity_consistency(samples, lms, yaws=None)
    assert sim_unfiltered < _TH_IDENTITY_COS_MIN

    # With near-frontal yaw filtering, the extreme yaw=0.56 frame is excluded
    sim_filtered = compute_identity_consistency(
        samples, lms, yaws=yaws, compare_mode="adjacent"
    )
    assert sim_filtered >= _TH_IDENTITY_COS_MIN


def test_identity_catches_mid_video_person_swap():
    """When a different face appears mid-video at a near-frontal pose, adjacent comparison
    must still fail (< 0.70).
    """
    import cv2
    import mediapipe as mp
    from app.defend_engine import _TH_IDENTITY_COS_MIN, compute_identity_consistency

    bgr = cv2.imread(str(FIXTURE_PORTRAIT))
    assert bgr is not None
    h, w = bgr.shape[:2]
    box = (0, 0, w, h)

    with mp.solutions.face_mesh.FaceMesh(static_image_mode=True, max_num_faces=1) as fm:
        res = fm.process(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
        assert res.multi_face_landmarks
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

    impostor_frame = cv2.flip(bgr, 0)
    samples = [(bgr, box), (bgr, box), (impostor_frame, box)]
    lms = [pts5, pts5, None]
    yaws = [0.01, -0.02, 0.03]

    min_sim = compute_identity_consistency(
        samples, lms, yaws=yaws, compare_mode="adjacent"
    )
    assert min_sim < _TH_IDENTITY_COS_MIN


def test_identity_near_threshold_is_inconclusive_not_fake():
    from app.defend_engine import (
        _TH_IDENTITY_COS_MIN,
        _TH_IDENTITY_FAIL,
        LayerResult,
        aggregate_ekyc_verdict,
    )

    min_sim = 0.6746
    assert _TH_IDENTITY_FAIL < min_sim < _TH_IDENTITY_COS_MIN
    layers = {
        "quality": LayerResult("pass", "Chất lượng đạt."),
        "identity": LayerResult("inconclusive", "Đồng nhất danh tính cần kiểm tra thêm."),
        "rppg": LayerResult("inconclusive", "Tín hiệu sinh học chưa đủ rõ."),
        "lip_sync": LayerResult("pass", "Khẩu hình và giọng đọc phù hợp."),
    }
    verdict, _ = aggregate_ekyc_verdict(layers)
    assert verdict == "INCONCLUSIVE"


def test_antispoof_multiscale_distinguishes_real_from_corroborated_replay():
    """Verify multi-scale MiniFASNetV2 aggregation:
    - Real trial (2.7x=0.9924, 1.5x=0.8949, 1.0x=0.2868, low glare/bezel) -> INCONCLUSIVE or PASS, never FAKE.
    - Replay attack with low 1.0x + glare/bezel cues -> FAKE.
    - Phone-bezel replay attack with low 2.7x (in-distribution) -> FAKE.
    """
    from app.defend_engine import evaluate_antispoof_layer

    # Exact pattern observed from real webcam trial #5 (2026-12-30T04:12:02Z)
    real_like = evaluate_antispoof_layer(
        {
            "live_2_7x": 0.9924,
            "live_1_5x": 0.8949,
            "live_1_0x": 0.2868,
            "glare_ratio": 0.0012,
            "bezel_lines_mean": 0.5,
        }
    )
    assert real_like.status in ("pass", "inconclusive")
    assert real_like.status != "fail"

    # Moiré + glare replay attack (1.0x low AND classic glare/bezel cues present) -> FAKE
    replay_glare = evaluate_antispoof_layer(
        {
            "live_2_7x": 0.9990,
            "live_1_5x": 0.9649,
            "live_1_0x": 0.0768,
            "glare_ratio": 0.0169,
            "bezel_lines_mean": 150.0,
        }
    )
    assert replay_glare.status == "fail"

    # Phone bezel replay attack (in-distribution 2.7x low) -> FAKE
    bezel_replay = evaluate_antispoof_layer(
        {
            "live_2_7x": 0.0736,
            "live_1_5x": 0.9573,
            "live_1_0x": 1.0,
            "glare_ratio": 0.0,
            "bezel_lines_mean": 10.0,
        }
    )
    assert bezel_replay.status == "fail"

    # Clean real frame -> PASS
    clean_real = evaluate_antispoof_layer(
        {
            "live_2_7x": 0.9998,
            "live_1_5x": 0.9806,
            "live_1_0x": 0.6480,
            "glare_ratio": 0.0004,
            "bezel_lines_mean": 1.125,
        }
    )
    assert clean_real.status == "pass"
