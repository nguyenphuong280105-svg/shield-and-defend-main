# AUDIT.md — Khảo sát hiện trạng Website Defend & Shield

> Ngày khảo sát: 28/12/2026  
> Nhánh gốc đối chiếu: `feat/web-platform` (so với đặc tả tại `FEATURES.md`)  
> Mục đích: Phân loại rõ chức năng nào **Thật**, **Mô phỏng**, hoặc **Hỏng / Thiếu an toàn** trước khi nâng cấp thành sản phẩm AI thật.

---

## 1. Tổng hợp trạng thái các phân hệ

| Phân hệ / Chức năng | Trạng thái | Chi tiết & File nguồn |
|---|---|---|
| **Kiến trúc tổng thể & UI 4 tab** (`Home`, `Shield`, `Danh tính`, `Lịch sử`) | **Thật (UI)** | `webapp/src/app/page.tsx`, `webapp/src/components/layout/AppShell.tsx` — Hoạt động đúng responsive Desktop/Mobile, điều hướng bàn phím, URL hash. |
| **Ping kiểm tra kết nối FastAPI** (`/api/health`) | **Thật (hạ tầng), chưa có backend mặc định** | `webapp/src/app/api/health/route.ts`, `webapp/src/components/home/BackendConfigModal.tsx` — Gửi `GET /docs` thật khi tắt chế độ mô phỏng; hiện chưa có FastAPI server trong repo. |
| **Shield — Bảo vệ ảnh FGSM** | **Mô phỏng (nhiễu ngẫu nhiên + công thức bịa)** | `webapp/src/app/api/shield/protect/route.ts`, `webapp/src/lib/perturbation.ts` — Không chạy mô hình nhận diện khuôn mặt hay tính gradient FGSM thật; chỉ cộng nhiễu pseudo-random theo seed `0xf6a5 ^ length`. `evasionScore` tính bằng `0.55 + epsilon * 13 + jitter`, `psnr` tính bằng `43.0 - epsilon * 120` (không đo từ ảnh). Thiếu PGD, thiếu SSIM, thiếu kiểm thử nén JPEG và model đánh giá chéo. |
| **Shield — Tự động fallback khi backend lỗi** | **Hỏng về tính trung thực** | `webapp/src/app/api/shield/protect/route.ts` (dòng 89-99) — Khi `mockMode=false` nhưng backend lỗi/timeout, route âm thầm nuốt lỗi và trả kết quả mô phỏng thay vì báo lỗi không xử lý được. |
| **Defend eKYC — Đo nhịp tim rPPG & Đồng bộ A/V** | **Mô phỏng (ngẫu nhiên)** | `webapp/src/app/api/defend/verify/route.ts` — Không đọc video/âm thanh. Khi `mockMode=true` (hoặc backend lỗi), trả `PASS` (88%) hoặc `FAKE` (12%) ngẫu nhiên với điểm `rppgScore` / `avSyncScore` sinh bằng `Math.random()`. |
| **Defend eKYC — Chỉ số BPM & Biên độ màu da** | **Số liệu bịa** | `webapp/src/lib/formatters.ts` (`estimateBpm`: `66 + rppgScore * 14`), `webapp/src/components/defend/VerificationResultView.tsx` — BPM suy ra tuyến tính từ điểm giả lập, dòng `"Đang phân tích vi mạch"` là text tĩnh. |
| **Defend eKYC — Thời lượng ghi hình & Đồng ý (Consent)** | **Chưa đạt chuẩn sản phẩm** | `webapp/src/components/defend/DefendEkycView.tsx` — Chỉ ghi 5 giây (`RECORD_DURATION_MS = 5000`, quá ngắn cho rPPG ổn định 10–30s), chưa có màn hình xin đồng ý thu khuôn mặt/giọng nói trước khi bật camera/mic, chưa nêu rõ nơi lưu và thời gian lưu dữ liệu. |
| **Defend eKYC — Tự động fallback sang "Hợp lệ" khi lỗi** | **Hỏng về tính trung thực & an toàn** | `webapp/src/components/defend/DefendEkycView.tsx`, `webapp/src/app/api/defend/verify/route.ts` — Khi backend lỗi hoặc không có camera, hệ thống vẫn chạy đếm ngược mô phỏng và có thể trả về `PASS` ("XÁC THỰC HỢP LỆ"). |
| **Cấu hình lưu trữ Video WebM/MP4** | **Chưa đồng bộ** | `shield-and-defend-main/supabase/migrations/20261127000000_init.sql` (dòng 148) — Bucket `ekyc-videos` chỉ cho phép `array['video/mp4']`, chưa chấp nhận `video/webm` dù trình duyệt Web ghi `MediaRecorder` mặc định ra WebM. |
| **Audit Log — Nhật ký Hash-chain** | **Mô phỏng phía trình duyệt (không chống sửa/xoá)** | `webapp/src/lib/store.tsx` — Lưu toàn bộ log trong `localStorage` trình duyệt (`audit_log_v1`), không có `prev_hash` thực sự từ máy chủ, trình duyệt tự chèn (`addShield`, `addVerification`) và tự xoá toàn bộ (`clearAudit`), kèm 4 bản ghi mẫu bịa sẵn (`createSeedAuditItems`). Không có chức năng kiểm tra tính toàn vẹn chuỗi hash. |
| **Bảo mật API (File upload, Rate limit, Secrets)** | **Mới có bước cơ bản** | `webapp/src/lib/validation.ts` có kiểm tra magic bytes ảnh và kích thước file, nhưng **chưa có rate limiting** theo IP/phiên ở API routes và **chưa có cơ chế xoá dữ liệu người dùng phía máy chủ**. |

---

## 2. Hiện trạng môi trường thực thi khảo sát được
- **Node.js**: `v24.20.0`, `npm 11.19.0` (chạy `webapp` bình thường).
- **Python**: `3.11.3` (`C:\Users\nguye\AppData\Local\Programs\Python\Python311\python.exe`) đã cài sẵn `fastapi`, `uvicorn`, `insightface`, `onnxruntime`, `mediapipe`, `opencv-python`, `scikit-image`, `scipy`, `numpy`, `pillow`, `pytest`.
- **GPU**: `NVIDIA GeForce RTX 2050` (4096 MiB VRAM).
- **Thành phần cần bổ sung ở Giai đoạn 2–3**: `torch`, `facenet-pytorch` (hoặc mô hình PyTorch mã nguồn mở để chạy FGSM/PGD có gradient), `imageio-ffmpeg` (giải mã WebM/MP4 đồng nhất), thư viện nhận dạng giọng đọc chữ số tiếng Việt/số (ví dụ `faster-whisper` hoặc `SpeechRecognition`/MFCC-DTW nhẹ).
