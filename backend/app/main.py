from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from fastapi import FastAPI, File, Form, HTTPException, UploadFile

from .defend_engine import EKYC_DEV_LOG, challenge_store, defend_engine
from .shield_engine import shield_engine

app = FastAPI(
    title="Defend & Shield AI Backend",
    version="1.0.0",
    description="Real FGSM/PGD Adversarial Shield & rPPG/A-V Sync eKYC Verification",
)

MAX_IMAGE_BYTES = 15 * 1024 * 1024
MAX_VIDEO_BYTES = 50 * 1024 * 1024


@app.get("/health")
def health():
    return {"status": "ok", "dev_log_enabled": EKYC_DEV_LOG}


@app.post("/api/shield/protect")
async def protect_image(
    epsilon: float = Form(0.03),
    method: Literal["FGSM", "PGD", "PGD_EOT", "PGD_EOT_ENSEMBLE"] = Form("FGSM"),
    image: UploadFile = File(...),
):
    if epsilon < 0.01 or epsilon > 0.05:
        raise HTTPException(
            status_code=400, detail="epsilon phải nằm trong khoảng [0.01, 0.05]."
        )

    image_bytes = await image.read()
    if not image_bytes:
        raise HTTPException(status_code=400, detail="Tệp ảnh rỗng.")
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Ảnh vượt quá 15 MB.")

    try:
        out = shield_engine.protect(
            image_bytes=image_bytes,
            epsilon=epsilon,
            method=method,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=422, detail=f"Không thể xử lý ảnh Shield: {exc}"
        ) from exc

    return {
        "protected_image_url": out.protected_data_url,
        "evasion_score": out.evasion_score,
        "jpeg_evasion_score": out.jpeg_evasion_score,
        "resize_evasion_score": out.resize_evasion_score,
        "similarity_before": out.similarity_before,
        "similarity_after_jpeg": out.similarity_after_jpeg,
        "similarity_after_resize": out.similarity_after_resize,
        "psnr": out.psnr,
        "ssim": out.ssim,
        "hash_id": out.hash_id,
        "epsilon": out.epsilon,
        "method": out.method,
        "surrogate_model": out.surrogate_model,
        "transfer_model": out.transfer_model,
        "face_detected": out.face_detected,
        "original_width": out.original_width,
        "original_height": out.original_height,
        "processing_ms": out.processing_ms,
        "note": out.note,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/defend/challenge")
def issue_challenge():
    return challenge_store.issue(digits=4)


@app.post("/api/defend/verify")
async def verify_ekyc(
    challenge_code: str = Form(...),
    challenge_id: str = Form(...),
    device_info: str = Form("Web"),
    is_virtual_cam_hint: bool = Form(False),
    duration_sec: float | None = Form(None),
    save_video_consent: bool = Form(False),
    dev_label: str | None = Form(None),
    video: UploadFile = File(...),
):
    if not challenge_code.isdigit() or not (4 <= len(challenge_code) <= 6):
        raise HTTPException(
            status_code=400, detail="challenge_code phải gồm 4-6 chữ số."
        )

    required_actions: list[str] | None = None
    if challenge_id:
        ok, err_msg, consumed_actions = challenge_store.consume(
            challenge_id, challenge_code
        )
        if not ok:
            raise HTTPException(status_code=400, detail=err_msg)
        required_actions = consumed_actions

    video_bytes = await video.read()
    if not video_bytes:
        raise HTTPException(status_code=400, detail="Tệp video rỗng.")
    if len(video_bytes) > MAX_VIDEO_BYTES:
        raise HTTPException(status_code=413, detail="Video vượt quá 50 MB.")

    ext = (video.filename or video.content_type or "webm").lower()
    out = defend_engine.verify(
        video_bytes=video_bytes,
        file_ext=ext,
        challenge_code=challenge_code,
        required_actions=required_actions,
        is_virtual_cam_hint=is_virtual_cam_hint,
        duration_hint_sec=duration_sec,
        save_video_consent=save_video_consent,
        dev_label=dev_label,
    )

    return {
        "verdict": out.verdict,
        "rppg_score": out.rppg_score,
        "measured_bpm": out.measured_bpm,
        "rppg_method": out.rppg_method,
        "rppg_snr_db": out.rppg_snr_db,
        "av_sync_score": out.av_sync_score,
        "spoken_digits_match": out.spoken_digits_match,
        "recognized_transcript": out.recognized_transcript,
        "is_virtual_cam": out.is_virtual_cam,
        "duration_sec": out.duration_sec,
        "processing_ms": out.processing_ms,
        "video_retained": out.video_retained,
        "hash_id": out.hash_id,
        "reason": out.reason,
        "layers": out.layers,
        "challenge_code": challenge_code,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
