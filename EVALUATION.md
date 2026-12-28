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

- **Dữ liệu & giấy phép ảnh kiểm thử**: Sử dụng ảnh chân dung nhân vật hư cấu tự tạo cục bộ [`backend/tests/fixtures/portrait_test.png`](backend/tests/fixtures/portrait_test.png) (`864×1152`, không chứa dữ liệu cá nhân thật, không vướng bản quyền bên thứ ba).
- **Cách đo**:
  1. Phát hiện khuôn mặt và 5 điểm mốc bằng **MTCNN**; căn chỉnh góc nghiêng theo hai mắt bằng phép biến đổi affine khả vi (`F.affine_grid` / `F.grid_sample`) về `160×160`.
  2. Tạo nhiễu đối nghịch **FGSM** hoặc **PGD-10** ($L_\infty$) trên mô hình đại diện `InceptionResnetV1 (VGGFace2)` rồi dán ngược vùng mặt đã xử lý về ảnh gốc (có làm mượt biên), **giữ nguyên độ phân giải gốc `864×1152`**.
  3. Đo độ tương đồng cosine trên **mô hình khác** `InceptionResnetV1 (CASIA-WebFace)` trước và sau bảo vệ, sau nén **JPEG Q=85**, và sau **thu nhỏ ảnh 50%** (`BILINEAR`). Đo **PSNR** và **SSIM** trực tiếp trên toàn ảnh RGB gốc vs ảnh bảo vệ bằng `scikit-image`.

| Thuật toán | $\varepsilon$ | Độ giống (Gốc) | Độ giống (JPEG Q=85) | Độ giống (Thu nhỏ 50%) | Đánh lừa (Gốc) | Đánh lừa (JPEG) | Đánh lừa (Thu nhỏ) | PSNR (dB) | SSIM | Thời gian (CPU) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **FGSM** | `0.01` | `0.8573` | `0.9146` | `0.9755` | `10.98%` | `6.57%` | `1.89%` | `48.84` | `0.9935` | `1,721 ms` |
| **FGSM** | `0.02` | `0.6269` | `0.7107` | `0.8932` | `28.70%` | `22.25%` | `8.22%` | `44.37` | `0.9827` | `1,098 ms` |
| **FGSM** | `0.03` | `0.6558` | `0.7613` | `0.9174` | `26.48%` | `18.36%` | `6.35%` | `40.30` | `0.9599` | `1,046 ms` |
| **FGSM** | `0.05` | `0.4392` | `0.5107` | `0.7300` | `43.14%` | `37.64%` | `20.77%` | `36.09` | `0.9150` | `1,024 ms` |
| **PGD-10** | `0.01` | `0.6962` | `0.8159` | `0.9579` | `23.37%` | `14.16%` | `3.24%` | `47.64` | `0.9910` | `1,708 ms` |
| **PGD-10** | `0.02` | `0.4102` | `0.5909` | `0.9192` | `45.37%` | `31.47%` | `6.21%` | `42.42` | `0.9715` | `1,912 ms` |
| **PGD-10** | `0.03` | `0.1283` | `0.3223` | `0.8455` | `67.05%` | `52.13%` | `11.89%` | `38.94` | `0.9438` | `1,800 ms` |
| **PGD-10** | `0.05` | `0.0071` | `0.1781` | `0.7873` | `76.38%` | `63.22%` | `16.36%` | `34.97` | `0.8902` | `1,850 ms` |

- **Nhận xét thực tế (bao gồm điểm yếu)**:
  - **PGD-10** vượt trội **FGSM** về đánh lừa chéo (`0.1283` so với `0.6558` ở $\varepsilon=0.03$) và giữ chất lượng ảnh cao (`PSNR 38.94 dB`, `SSIM 0.9438`) nhờ chỉ nhiễu vùng khuôn mặt và giữ nguyên độ phân giải `864×1152`.
  - **Điểm yếu cần ghi nhận thẳng thắn**: Khi ảnh bị **thu nhỏ 50%** (bilinear downscale), nhiễu tần số cao suy giảm mạnh — ngay cả `PGD-10` ở $\varepsilon=0.03$ cũng phục hồi độ giống từ `0.1283` lên `0.8455` (chỉ còn `11.89%` đánh lừa). Để bền vững trước resize mạnh, cần tích hợp EoT (*Expectation over Transformation*) với đa tỷ lệ trong vòng lặp PGD ở các bản nâng cấp sau.
  - **Phần chưa đo**: Tỷ lệ đánh lừa trên bộ dữ liệu khuôn mặt người thật quy mô lớn (LFW / CelebA) và trên các API nhận diện thương mại bên ngoài (**chưa đo**).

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

1. **Ảnh không có khuôn mặt hoặc khuôn mặt quá nhỏ (`<32px`) / độ tin cậy MTCNN `< 0.80`**: FastAPI trả lỗi HTTP `422` (`Không phát hiện khuôn mặt rõ ràng trong ảnh...`), tuyệt đối không trả ảnh hay điểm giả.
2. **Thu nhỏ ảnh 50% sau Shield**: Làm suy giảm mạnh nhiễu đối nghịch tần số cao (độ giống quay về `0.8455` với PGD $\varepsilon=0.03$).
3. **Video ngắn hơn 6 giây hoặc không thấy mặt đủ 90 khung hình**: Trả về `INCONCLUSIVE` ("Chưa kết luận được"), không bao giờ trả `PASS`.
4. **Micro tắt hoặc âm lượng quá nhỏ (`max_amp < 0.01`)**: Không thể đối chiếu giọng đọc → không trả `PASS`.
5. **Máy chủ AI FastAPI tắt / quá tải**: Next.js trả về `UNVERIFIED` ("Không xác thực được") với HTTP `503`/`502`, tuyệt đối không fallback sang kết quả "Hợp lệ".
6. **Chỉnh sửa thủ công file `audit-chain.json`**: Bị phát hiện ngay khi bấm **"Kiểm tra chuỗi"** (`GET /api/audit/verify`).

---

## 5. Hướng dẫn chạy trên máy không có GPU (CPU-only)

1. **Cài thư viện Python (PyTorch bản CPU)**:
   ```powershell
   pip install -r backend/requirements.txt
   ```
   *(Mặc định `ShieldEngine` tự chọn `cuda` nếu có và tự động chạy trên `cpu` nếu không có GPU; MTCNN chạy ổn định trên CPU ở ~1.0–1.9s/ảnh `864×1152`).*
2. **Khởi động máy chủ AI FastAPI**:
   ```powershell
   python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
   ```
3. **Chạy Web App Next.js**:
   ```powershell
   npm --prefix webapp install
   npm --prefix webapp run build
   npm --prefix webapp run start -- -p 3010
   ```
4. **Chạy test & đo kiểm lại trên CPU**:
   ```powershell
   $env:PYTHONPATH="backend"; python -m pytest backend\tests -v
   $env:PYTHONPATH="backend"; python backend\scripts\evaluate.py
   npm --prefix webapp test
   ```
