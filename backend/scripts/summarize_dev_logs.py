"""
Dev-only summary script for backend/.dev_logs/ekyc_scores.jsonl.
Usage:
  1. Start FastAPI with EKYC_DEV_LOG=true
  2. Run trials with dev_label in {real, phone_photo, printed_photo, replay_video, face_swap}
  3. Run: python backend/scripts/summarize_dev_logs.py
"""
from __future__ import annotations

import json
import sys
from collections import defaultdict
from pathlib import Path

LOG_PATH = Path(__file__).resolve().parents[1] / ".dev_logs" / "ekyc_scores.jsonl"


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    if not LOG_PATH.exists():
        print(f"Chưa có dữ liệu log tại: {LOG_PATH}")
        print("Hãy chạy FastAPI với biến môi trường EKYC_DEV_LOG=true khi thử nghiệm.")
        return

    groups: dict[str, list[dict]] = defaultdict(list)
    with LOG_PATH.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            rec = json.loads(line)
            groups[rec.get("dev_label", "unlabeled")].append(rec)

    print("=== TÓM TẮT ĐIỂM TỪNG LỚP (DEV ONLY) ===")
    for label, recs in sorted(groups.items()):
        n = len(recs)
        n_pass = sum(1 for r in recs if r.get("verdict") == "PASS")
        n_fail = sum(1 for r in recs if r.get("verdict") == "FAKE")
        n_inc = sum(1 for r in recs if r.get("verdict") == "INCONCLUSIVE")
        avg_ms = sum(r.get("processing_ms", 0) for r in recs) / max(1, n)
        fas_vals = [r["minifasnet"]["live_mean"] for r in recs if r.get("minifasnet")]
        id_vals = [r["identity_min_cos"] for r in recs if r.get("identity_min_cos") is not None]
        print(
            f"\n[{label}] n={n} | Đạt={n_pass} | Không đạt={n_fail} | Cần kiểm tra lại={n_inc} | TB={avg_ms:.0f}ms"
        )
        if label == "real":
            bpcer = (n_fail + n_inc) / max(1, n)
            print(f"  BPCER (real bị từ chối/chưa đạt): {bpcer*100:.1f}%")
        elif label in ("phone_photo", "printed_photo", "replay_video", "face_swap"):
            apcer = n_pass / max(1, n)
            print(f"  APCER (tấn công lọt qua Đạt): {apcer*100:.1f}%")
        if fas_vals:
            print(f"  MiniFASNet live_mean TB: {sum(fas_vals)/len(fas_vals):.4f} (min={min(fas_vals):.4f}, max={max(fas_vals):.4f})")
        if id_vals:
            print(f"  Identity min_cos TB: {sum(id_vals)/len(id_vals):.4f} (min={min(id_vals):.4f})")


if __name__ == "__main__":
    main()
