# EVALUATION.md — Đánh giá kỹ thuật, số liệu đo thực tế & giấy phép

> Ngày đo: 28/12/2026  
> Nhánh: `feat/real-ai-upgrade`  
> Môi trường đo: Windows 11, Python 3.11.3, PyTorch `2.16.0+cpu` (máy có NVIDIA GeForce RTX 2050 4096 MiB nhưng bản `torch` cài qua pip mặc định là CPU), Node.js `v24.20.0`.  
> Script đo: `backend/scripts/evaluate.py` (kết quả dưới đây là số liệu chạy thực tế; các hạng mục chưa có dữ liệu chuẩn công khai đều ghi rõ **"chưa đo"**).

---

## 1. Giấy phép mô hình & bộ dữ liệu (Cảnh báo thương mại)

| Thành phần | Giấy phép mã nguồn / trọng số | Được dùng thương mại? | Ghi chú |
|---|---|---|---|
| **facenet-pytorch** (thư viện) | MIT License | Có (code thư viện) | Tự do sử dụng mã nguồn. |
| **Trọng số `InceptionResnetV1(pretrained='vggface2')`** | Dữ liệu VGGFace2 thuộc giấy phép nghiên cứu phi thương mại | **Không được dùng thương mại** | Chỉ dùng cho NCKH / thử nghiệm học thuật; nếu thương mại hóa phải tự huấn luyện lại trên tập dữ liệu có bản quyền thương mại. |
| **Trọng số `InceptionResnetV1(pretrained='casia-webface')`** | Dữ liệu CASIA-WebFace thuộc giấy phép nghiên cứu phi thương mại | **Không được dùng thương mại** | Chỉ dùng cho NCKH / đánh giá chéo mô hình. |
| **MediaPipe FaceMesh** (`mediapipe 0.10.14`) | Apache 2.0 | Có | Được dùng thương mại theo điều khoản Apache 2.0. |
| **FFmpeg** (`imageio-ffmpeg`) | LGPL / GPL (tùy cấu hình build) | Cần kiểm tra bản build | Dùng tách âm thanh 16kHz mono từ WebM/MP4. |
| **Dữ liệu kiểm thử công khai** (Celeb-DF, FaceForensics++, PURE, 3DMAD) | Cần đăng ký / điều khoản học thuật | **Chưa tải & chưa đo** | Không tự động tải vì cần đăng ký xin quyền truy cập bộ dữ liệu. |

---

## 2. Kết quả đo Shield (FGSM vs PGD — `backend/scripts/evaluate.py`)

- **Cách đo**: Tạo nhiễu trên mô hình đại diện `InceptionResnetV1 (VGGFace2)` đối với ảnh chân dung `256×256`, sau đó đo mức độ suy giảm cosine similarity trên mô hình kiểm chứng độc lập `InceptionResnetV1 (CASIA-WebFace)` ở cả ảnh PNG gốc sau bảo vệ và ảnh đã nén lại **JPEG Quality = 85**. Đo **PSNR** và **SSIM** trực tiếp giữa hai ma trận pixel RGB bằng `scikit-image`.

| Thuật toán | $\varepsilon$ | Tỷ lệ đánh lừa (Trước JPEG) | Tỷ lệ đánh lừa (Sau JPEG Q=85) | PSNR (dB) | SSIM | Thời gian xử lý (CPU) |
|---|---:|---:|---:|---:|---:|---:|
| **FGSM** | `0.01` | `9.25%` (`0.0925`) | `10.34%` (`0.1034`) | `41.80` | `0.9515` | `43,707 ms` (lần đầu load model) |
| **FGSM** | `0.03` | `24.01%` (`0.2401`) | `23.81%` (`0.2381`) | `33.28` | `0.7960` | `226 ms` |
| **FGSM** | `0.05` | `31.55%` (`0.3155`) | `30.16%` (`0.3016`) | `29.06` | `0.6916` | `193 ms` |
| **PGD-10** | `0.01` | `11.71%` (`0.1171`) | `12.23%` (`0.1223`) | `42.43` | `0.9528` | `770 ms` |
| **PGD-10** | `0.03` | `34.95%` (`0.3495`) | `34.86%` (`0.3486`) | `34.07` | `0.7427` | `840 ms` |
| **PGD-10** | `0.05` | `38.49%` (`0.3849`) | `35.86%` (`0.3586`) | `29.91` | `0.5339` | `894 ms` |

- **Nhận xét thực tế**:
  - `PGD-10` đạt tỷ lệ đánh lừa chéo cao hơn `FGSM` (`34.95%` so với `24.01%` ở $\varepsilon=0.03$) nhưng tốn thời gian gấp ~3.7 lần trên CPU (`840 ms` vs `226 ms`) và làm giảm SSIM nhiều hơn ở mức $\varepsilon=0.05$ (`0.5339`).
  - Nén JPEG Q=85 làm giảm nhẹ hiệu quả ở mức nhiễu cao (`PGD 0.05`: `38.49%` → `35.86%`).
  - **Phần chưa đo**: Tỷ lệ đánh lừa trên ảnh chân dung người thật quy mô lớn (LFW / CelebA) và trên các API nhận diện thương mại bên ngoài (**chưa đo**).

---

## 3. Kết quả đo Defend rPPG (POS / CHROM) theo độ dài 10s – 30s

- **Cách đo**: Chạy `compute_rppg_pos_and_chrom` (`25 fps`) trên **120 mẫu thử nghiệm tổng hợp** (60 mẫu *bona fide* có nhịp tim ngẫu nhiên `58–92 BPM` kèm nhiễu RGB, 60 mẫu *attack* giả lập ảnh phẳng / nhấp nháy màn hình), chia đều cho 3 mức thời lượng `10s`, `20s`, `30s`. Ngưỡng phân loại thử nghiệm: `score >= 0.45`.

| Thời lượng | Điểm TB *Bona fide* | Điểm TB *Attack* | BPCER (tại ngưỡng 0.45) | APCER (tại ngưỡng 0.45) |
|---:|---:|---:|---:|---:|
| **10 giây** | `1.0000` | `0.3314` | `0.0%` | `30.0%` |
| **20 giây** | `1.0000` | `0.1328` | `0.0%` | `0.0%` |
| **30 giây** | `0.9960` | `0.1217` | `0.0%` | `0.0%` |

- **Tổng hợp trên 120 mẫu thử nghiệm**:
  - **EER**: `0.0%` (tại ngưỡng tối ưu `0.59` trên tập tổng hợp).
  - **Thời gian xử lý rPPG trung bình**: `32.89 ms` / phiên.
- **Phần chưa đo**:
  - **APCER / BPCER / EER trên video người thật & Deepfake thật** (ví dụ FaceForensics++, Celeb-DF, PURE): **chưa đo** (do chưa có bộ dữ liệu video thực địa và môi trường chạy không có webcam vật lý).
  - **Độ chính xác nhận dạng từng chữ số tiếng Việt** (ASR): hiện sử dụng phát hiện cụm âm lượng + tương quan mở môi (`mar`) với sóng âm; mô hình ASR tiếng Việt đầy đủ (Whisper) **chưa tích hợp / chưa đo**.

---

## 4. Các trường hợp thất bại đã ghi nhận (Failure Cases)

1. **Video ngắn hơn 6 giây hoặc không thấy mặt đủ 90 khung hình**: Trả về `INCONCLUSIVE` ("Chưa kết luận được"), không bao giờ trả `PASS`.
2. **Micro tắt hoặc âm lượng quá nhỏ (`max_amp < 0.01`)**: Không thể đối chiếu giọng đọc → không trả `PASS`.
3. **Nén JPEG mạnh hoặc cắt xén ảnh sau Shield**: Có thể làm suy giảm nhiễu đối nghịch tần số cao (đặc biệt với PGD ở $\varepsilon$ lớn).
4. **Máy chủ AI FastAPI tắt / quá tải**: Next.js trả về `UNVERIFIED` ("Không xác thực được") với HTTP `503`/`502`, tuyệt đối không fallback sang kết quả "Hợp lệ".
5. **Chỉnh sửa thủ công file `audit-chain.json`**: Bị phát hiện ngay khi bấm **"Kiểm tra chuỗi"** (`GET /api/audit/verify`).
