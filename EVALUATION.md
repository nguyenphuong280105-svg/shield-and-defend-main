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
| **faster-whisper + Whisper `tiny`** | MIT License | Có | Nhận dạng chữ số nói cục bộ trên CPU (`int8`), không gửi âm thanh ra ngoài. |
| **MiniFASNetV2 ONNX** (`minivision-ai/Silent-Face-Anti-Spoofing`) | Mã nguồn Apache 2.0; trọng số tiền huấn luyện **cần rà soát thương mại** | Cần xác minh thêm | Dùng chống ảnh in & phát lại màn hình (`backend/models/minifasnet_v2.onnx`, ~1.7 MB). |
| **DeepfakeBench** (mã & trọng số) | **CC BY-NC 4.0 (Phi thương mại)** | **Không được dùng thương mại** | Không tích hợp mặc định vì ràng buộc phi thương mại và phụ thuộc dữ liệu đăng ký (FF++, Celeb-DF, VoxCeleb2). |
| **CommunityForensics-DeepfakeDet-ViT-ONNX** (`model_quantized.onnx`) | MIT License | Có | Mô hình thay thế mã nguồn mở (~36.9 MB); hiện **tắt mặc định** (`ENABLE_DEEPFAKE_DETECTOR=false`) do độ trễ CPU cao và chưa hiệu chuẩn trên video ghép mặt thật. |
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

## 3. Kết quả đo Defend eKYC (5 lớp — tách tập Dev / Test)

- **Kiến trúc 5 lớp trên FastAPI**:
  1. **Đầu vào**: Nhận WebM/MP4; kiểm tra tối đa 1 khuôn mặt (`FaceMesh max_num_faces=3`), độ sáng TB khuôn mặt (`>= 40/255`), và có luồng âm thanh (`>= 0.5s`, biên độ `>= 0.008`).
  2. **Dãy số & Giọng nói**: Máy chủ cấp mã thử thách 4 số dùng một lần (`GET /api/defend/challenge`, TTL `180s`, chống phát lại); nhận dạng giọng nói cục bộ bằng `faster-whisper` (`tiny`, `int8`).
  3. **Khẩu hình**: Đo tương quan độ mở môi (`MAR`) với đường bao âm lượng RMS có bù độ trễ (`±4` khung hình).
  4. **rPPG (POS / CHROM)**: So sánh `10s`, `20s`, `30s`.
  5. **Kết luận & Lưu trữ**: Trả `PASS` / `FAKE` / `INCONCLUSIVE` kèm lý do; tự động xoá video tạm ngay sau phân tích trừ khi người dùng chọn lưu (`save_video_consent=true`). Phát hiện camera ảo hiện chỉ kiểm tra từ khóa nhãn thiết bị và hiển thị **"Chưa hỗ trợ"** khi không khớp từ khóa.
- **Cách đo tách tập**:
  - **Tập Dev** (`90` mẫu tổng hợp: 45 *bona fide* 58–92 BPM, 45 *attack* chia đều cho `screen_replay`, `printed_photo`, `face_swap` ở `10s/20s/30s`): chọn ngưỡng tối ưu `0.53`.
  - **Tập Test độc lập** (`90` mẫu tổng hợp tách hạt giống riêng): đánh giá tại ngưỡng `0.53` đã chọn từ tập Dev.

| Thời lượng | Điểm TB *Bona fide* (Test) | Điểm TB *Attack* (Test) | BPCER (Test) | APCER (Test) |
|---:|---:|---:|---:|---:|
| **10 giây** | `0.9977` | `0.3584` | `0.0%` | `0.0%` |
| **20 giây** | `1.0000` | `0.1665` | `0.0%` | `0.0%` |
| **30 giây** | `1.0000` | `0.1462` | `0.0%` | `0.0%` |

- **Theo từng kịch bản tấn công trên tập Test (ngưỡng `0.53`)**:
  - Phát lại qua màn hình (`screen_replay`): APCER `0.0%`
  - Ảnh in phẳng (`printed_photo`): APCER `0.0%`
  - Video ghép mặt giả lập (`face_swap`): APCER `0.0%`
  - Thời gian xử lý rPPG trung bình: `114.3 ms` / mẫu.
> **CẢNH BÁO DỮ LIỆU**: Bộ 90 mẫu (Dev 90 + Test 90) trong mục 3.1 là **dữ liệu tổng hợp (synthetic)** được sinh bằng sóng sin và nhiễu ngẫu nhiên, **KHÔNG đại diện cho hiệu năng thực tế** trên video người thật, ảnh in vật lý, video phát lại qua màn hình hay video ghép mặt.

- **Hệ thống trước nâng cấp (Baseline — chỉ rPPG + MAR/audio)**:
  - Tập Dev tổng hợp (90 mẫu) chọn ngưỡng: `0.53`.
  - Tập Test tổng hợp (90 mẫu: `10s`, `20s`, `30s`): `BPCER = 0.0%`, `APCER = 0.0%` (`screen_replay`, `printed_photo`, `face_swap`), thời gian xử lý rPPG TB `188.33 ms`. *(Chỉ phản ánh khả năng tách sóng sin nhân tạo, không phải hiệu năng thực tế.)*
  - Hạn chế trước nâng cấp: chưa có kiểm tra độ nét (Laplacian), chưa có chống ảnh in/màn hình đa khung hình, chưa có thử thách quay trái/phải + chớp mắt, chưa kiểm tra đồng nhất danh tính xuyên suốt video, và câu lý do từng lộ thông số kỹ thuật (`SNR`, `< -4.5 dB`).

### 3.2. Kiểm chứng MiniFASNetV2 ONNX so với mã gốc (`minivision-ai/Silent-Face-Anti-Spoofing`)
- **Đối chiếu tiền xử lý với mã gốc (`src/data_io/transform.py`, `src/anti_spoof_predict.py`, `test.py`)**:
  - Kênh màu: **BGR** (từ OpenCV `cv2`).
  - Phạm vi pixel: **float32 `[0, 255]`** (KHÔNG chia `255.0` — `ToTensor` gốc của Minivision cố tình bỏ bước chia 255).
  - Thứ tự lớp đầu ra (logits thô, cần `softmax`): `0 = print/spoof`, **`1 = live/real`**, `2 = replay/spoof`.
  - Tỷ lệ cắt vùng mặt: `2.7×` quanh hộp mặt (`2.7_80x80_MiniFASNetV2`).
- **Kết quả kiểm chứng đối chiếu (trên ảnh tĩnh `portrait_test.png` và biến thể 2D)**:
  - `BGR [0, 255]`, crop `2.7×` (khớp mã gốc): `clean -> live=1.0000`, `printed (biến thể 2D) -> live=0.9892`, `replay (biến thể 2D) -> live=0.9958`, `blank (ảnh trắng) -> live=0.2061 (replay=0.7640)`, `dark (ảnh tối) -> live=0.0696 (replay=0.9264)`.
  - `BGR [0, 1]` (chia `255.0` sai): **hỏng hoàn toàn**, mọi ảnh kể cả `clean` đều rơi về class `2` (`~0.994`).
  - `BGR [0, 255]`, crop sát mặt (`tight crop`): `printed` giảm còn `live=0.1040` (`print=0.8880`), xác nhận chỉ số `0` là `print`.
  - **Kết quả xấu cần báo cáo thẳng**: Trên biến thể 2D giả lập với crop `2.7×`, `MiniFASNetV2` vẫn cho `live=0.9892–0.9998`, chứng tỏ mô hình chưa đủ để tách biến thể mờ/sọc đơn giản nếu thiếu quang học giấy/màn hình thật. Cần thu thập mẫu thật bằng cờ phát triển `EKYC_DEV_LOG=true` + script `backend/scripts/summarize_dev_logs.py`.

### 3.3. So sánh eKYC 6 lớp (`backend/scripts/eval_ekyc_v2.py`)

| Lớp | Thành phần | Trạng thái | Kết quả đo thực tế (CPU) | Thời gian xử lý TB | Ghi chú trung thực |
|---|---|---|---|---:|---|
| **Lớp 1** | Chất lượng đầu vào (`luma` + `Laplacian`) | **BẬT** | Ảnh rõ: sáng `126.5`, nét `221.1` → Đạt. Ảnh tối/mờ: sáng `31.3`, nét `1.0` → Yêu cầu quay lại. | `< 5 ms` | Tách biệt rõ ảnh tối/mờ với ảnh đủ chuẩn. |
| **Lớp 2** | MiniFASNetV2 ONNX (`minifasnet_v2.onnx`) | **BẬT** | `clean`: `live=1.0000` · `printed` (giả lập 2D): `0.9998` · `replay` (giả lập 2D): `0.9936` | `57.5 ms/khung` | Biến đổi pixel 2D giả lập không tái tạo được độ bóng giấy/màn hình vật lý nên APCER trên ảnh in/màn hình **thật**: **chưa đo**. |
| **Lớp 3** | CommunityForensics ViT ONNX (MIT) | **TẮT mặc định** (`ENABLE_DEEPFAKE_DETECTOR=false`) | `clean` (ảnh chân dung AI): `fake_prob=0.6565` · `printed`: `0.5985` · `replay`: `0.4917` | `2,122.2 ms/khung` | **Tắt theo kết quả đo**: tốn ~6.4s CPU (3 khung) và chưa hiệu chuẩn trên video ghép mặt thật; có thể bật lại qua biến môi trường để đo khi có dữ liệu. |
| **Lớp 4** | Thử thách ngẫu nhiên (máy chủ cấp 1 lần, TTL 180s) | **BẬT** | Quay trái/phải (`yaw`) + chớp mắt (`EAR`) + đọc 4 chữ số (`faster-whisper`). Đã kiểm thử bằng `pytest`. | Tùy video | Tỉ lệ hoàn thành sai/đúng trên người thật ở nhiều thiết bị: **chưa đo**. |
| **Lớp 5** | Đồng nhất danh tính (FaceNet cosine) | **BẬT** | Cùng người (dù nén JPEG Q=45): `min_cos=0.9793` · Đổi khuôn mặt khác: `min_cos=-0.1412` | `~100–200 ms` (lần đầu tải model `31.3s`) | Tách biệt rất rõ trường hợp đổi người giữa video. |
| **Lớp 6** | rPPG (`POS/CHROM`) + khẩu hình (`MAR`/RMS) | **BẬT (tín hiệu phụ)** | Giữ vai trò tín hiệu phụ hỗ trợ; lỗi ở bất kỳ lớp nào đang bật đều chặn kết luận `Đạt`. | `188.33 ms` | APCER/BPCER trên video người thật & Deepfake thật (nhiều ánh sáng/thiết bị): **chưa đo**. |

- **Bảo vệ ngưỡng & thông báo dễ hiểu**: Các ngưỡng hiệu chuẩn chỉ lưu nội bộ trên máy chủ (`_TH_*` trong `backend/app/defend_engine.py`), tuyệt đối không hiển thị ra thông báo kết quả cho người dùng. Ba mức kết luận trên giao diện: **Đạt** (`PASS`), **Không đạt** (`FAKE`), **Cần kiểm tra lại** (`INCONCLUSIVE`).

- **Phần chưa đo**:
  - **APCER / BPCER trên video người thật, ảnh in vật lý, video phát lại qua màn hình thật, và video ghép mặt thật** (FaceForensics++, Celeb-DF, OULU-NPU, PURE hoặc bộ mẫu tự quay có đồng ý): **chưa đo** (chưa đăng ký bộ dữ liệu ngoài và chưa có bộ video thực địa nhiều thiết bị/ánh sáng).

---

## 4. Các trường hợp thất bại đã ghi nhận (Failure Cases)

1. **Ảnh không có khuôn mặt hoặc khuôn mặt quá nhỏ (`<32px`) / độ tin cậy MTCNN `< 0.80`**: FastAPI trả lỗi HTTP `422` (`Không phát hiện khuôn mặt rõ ràng trong ảnh...`), tuyệt đối không trả ảnh hay điểm giả.
2. **Thu nhỏ ảnh 50% sau Shield**: Làm suy giảm mạnh nhiễu đối nghịch tần số cao (độ giống quay về `0.8455` với PGD $\varepsilon=0.03$).
3. **Video có nhiều hơn 1 khuôn mặt (`>10%` khung hình) hoặc ánh sáng yếu (`luma < 40`)**: Trả về `INCONCLUSIVE` ("Chưa kết luận được"), không bao giờ trả `PASS`.
4. **Dùng lại `challenge_id` đã sử dụng hoặc hết hạn (`> 180s`)**: FastAPI từ chối bằng HTTP `400` để chống tấn công phát lại.
5. **Video ngắn hơn 6 giây hoặc không thấy mặt đủ 90 khung hình**: Trả về `INCONCLUSIVE` ("Chưa kết luận được"), không bao giờ trả `PASS`.
6. **Micro tắt hoặc âm lượng quá nhỏ (`max_amp < 0.008`)**: Không thể đối chiếu giọng đọc → không trả `PASS`.
7. **Máy chủ AI FastAPI tắt / quá tải**: Next.js trả về `UNVERIFIED` ("Không xác thực được") với HTTP `503`/`502`, tuyệt đối không fallback sang kết quả "Hợp lệ".
8. **Chỉnh sửa thủ công file `audit-chain.json`**: Bị phát hiện ngay khi bấm **"Kiểm tra chuỗi"** (`GET /api/audit/verify`).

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

---

## 6. Kết quả đo & cải thiện AI lõi (29/12/2026)

### 6.1. Dữ liệu log thật thu thập (`backend/.dev_logs/ekyc_scores.jsonl`)
> **CẢNH BÁO CỠ MẪU NHỎ**: Hiện chỉ có **`n = 1` mẫu thật** (nhãn `real`), và **`0` mẫu** cho `phone_photo`, `printed_photo`, `replay_video`, `face_swap`. Cỡ mẫu này **không đủ để kết luận thống kê** hay chọn ngưỡng hiệu chuẩn.

| Nhãn (`dev_label`) | Số mẫu (`n`) | Đạt | Không đạt | Cần kiểm tra lại | Thời gian TB | Ghi chú trung thực |
|---|---:|---:|---:|---:|---:|---|
| `real` | **`1`** | `0` | `1` | `0` | `5,499 ms` | `quality=pass` (sáng `97.19`, nét `49.52`), `anti_spoof=pass` (`live=0.9993`), `challenge=pass` (quay đầu + chớp mắt), `identity=pass` (`min_cos=0.6625`), `rppg=pass` (`CHROM`, `63.7 BPM`, `SNR=1.63 dB`), **`lip_sync=fail`** (`av_sync_score=0.0`, `spoken_digits_match=false`) → từ chối sai (`BPCER = 100.0%` trên `n=1`). |
| `phone_photo` | `0` | — | — | — | — | Chưa thu thập mẫu thật. |
| `printed_photo` | `0` | — | — | — | — | Chưa thu thập mẫu thật. |
| `replay_video` | `0` | — | — | — | — | Chưa thu thập mẫu thật. |
| `face_swap` | `0` | — | — | — | — | Chưa thu thập mẫu thật. |

### 6.2. Cải thiện lớp chống ảnh in / phát lại (`MiniFASNetV2` đa tỷ lệ crop)
- **Thay đổi trong `backend/app/defend_engine.py`** (giữ nguyên ngưỡng nội bộ, không chỉnh ngưỡng để qua test):
  - Chạy `MiniFASNetV2` trên **3 tỷ lệ crop (`1.0×`, `1.5×`, `2.7×`)** và lấy **`min(live)`** qua các tỷ lệ.
  - Ghi thêm tín hiệu phụ: độ lóa phản chiếu (`glare_ratio`) và số cạnh viền thẳng quanh mặt (`bezel_lines_mean`).
- **So sánh Trước (`2.7×` đơn) và Sau (`min(1.0×, 1.5×, 2.7×)`) trên `portrait_test.png` + biến thể 2D** (`backend/scripts/eval_improvements.py`):

| Mẫu | `1.0×` (live) | `1.5×` (live) | `2.7×` (live, Trước) | **`MIN` đa tỷ lệ (Sau)** | `glare_ratio` | `bezel_lines` | Kết quả |
|---|---:|---:|---:|---:|---:|---:|---|
| `clean` | `0.9993` | `0.9998` | `1.0000` | **`0.9993`** | `0.0000` | `0` | Đúng (giữ được ảnh gốc) |
| `replay_2d` (sọc moiré + lóa) | **`0.0768`** | `0.9649` | `0.9990` | **`0.0768`** | `0.0169` | `150` | **Cải thiện rõ** (bắt được ở `1.0×`) |
| `bezel_phone_2d` (viền điện thoại) | `1.0000` | `0.9573` | **`0.0736`** | **`0.0736`** | `0.0000` | `10` | **Cải thiện rõ** (bắt được ở `2.7×`) |
| `blank` (trắng phẳng) | `0.1863` | `0.1863` | `0.1863` | `0.1863` | `0.0000` | `0` | Bắt được |
| `printed_2d` (làm mờ/bạc màu 2D) | `0.9996` | `0.9999` | `1.0000` | **`0.9996`** | `0.0000` | `0` | **Vẫn thất bại** — biến thể 2D thiếu quang học giấy thật |
| `dark` (giảm sáng) | `0.9799` | `0.9773` | `0.9951` | `0.9773` | `0.0000` | `0` | **Vẫn cao** (cần dựa vào Lớp 1 kiểm tra độ sáng) |

### 6.3. Shield — đo SSIM vùng mặt vs toàn ảnh & đánh đổi mặt nạ elip (`PGD-10`)
- Đã đo riêng **SSIM trên vùng mặt (`face_SSIM`)** bên cạnh SSIM toàn ảnh (`full_SSIM`). Với mặt nạ chữ nhật cũ ở `ε=0.030`, `full_SSIM=0.9443` nhưng `face_SSIM` chỉ là **`0.8431`** (`max_diff=8/255`) — điều này giải thích vì sao ảnh chân dung cắt sát mặt hoặc kích thước nhỏ có SSIM thấp hơn nhiều (như con số `0.743` trước đây trên mẫu khác).
- Đã đổi sang **mặt nạ hình elip làm mượt biên (smoothstep)** trong `backend/app/shield_engine.py` để giữ nguyên hoàn toàn 4 góc nền/tóc ngoài khung mặt.

| $\varepsilon$ | Full PSNR (Trước → Sau) | Full SSIM (Trước → Sau) | **Face SSIM (Trước → Sau)** | Đánh lừa gốc (Trước → Sau) | Đánh lừa JPEG Q=85 (Trước → Sau) | `cos_resize` 50% (Sau) |
|---:|---:|---:|---:|---:|---:|---:|
| `0.008` | `49.85 → 53.21 dB` | `0.9944 → 0.9975` | `0.9842 → 0.9928` | `7.50% → 11.82%` | `4.18% → 7.33%` | `0.9763` |
| `0.010` | `47.51 → 51.29 dB` | `0.9907 → 0.9962` | `0.9739 → 0.9892` | `21.32% → 18.01%` | `12.90% → 11.33%` | `0.9646` |
| `0.015` | `44.52 → 48.00 dB` | `0.9819 → 0.9920` | `0.9491 → 0.9774` | `39.72% → 35.69%` | `25.94% → 24.65%` | `0.9405` |
| `0.020` | `42.41 → 45.85 dB` | `0.9715 → 0.9872` | `0.9197 → 0.9638` | `44.00% → 38.32%` | `29.70% → 27.14%` | `0.9386` |
| `0.030` | `38.99 → 42.53 dB` | `0.9443 → 0.9751` | **`0.8431 → 0.9299`** | `61.22% → 54.52%` | `47.29% → 40.77%` | `0.8950` |

- **Đánh đổi trung thực**:
  - Giảm $\varepsilon$ hoặc dùng mặt nạ elip giúp **ẩn nhiễu tốt hơn rõ rệt** (`face_SSIM` ở `ε=0.030` tăng từ `0.8431` lên `0.9299`; `full_PSNR` tăng `+3.5 dB`).
  - Bù lại, **tỷ lệ đánh lừa chéo giảm nhẹ** (`61.22% → 54.52%` trước nén, `47.29% → 40.77%` sau nén JPEG Q=85). Sau thu nhỏ 50%, nhiễu vẫn suy giảm mạnh (`cos_resize = 0.8950–0.9763`).

### 6.4. Tóm tắt rủi ro giấy phép khi thương mại hoá
- **KHÔNG được dùng thương mại**: trọng số `InceptionResnetV1(vggface2)`, `InceptionResnetV1(casia-webface)` (dữ liệu nghiên cứu phi thương mại), `DeepfakeBench` (`CC BY-NC 4.0`).
- **Cần kiểm tra lại trước khi bán**: trọng số tiền huấn luyện `MiniFASNetV2 ONNX`, cấu hình build `FFmpeg`.
- **Có thể dùng thương mại (theo giấy phép mã nguồn mở)**: `facenet-pytorch` (code MIT), `MediaPipe` (`Apache 2.0`), `faster-whisper` + `Whisper tiny` (`MIT`), `CommunityForensics-ViT-ONNX` (`MIT`, hiện tắt mặc định do chậm trên CPU).

---

## 7. Kiểm chứng chéo Shield trên kiến trúc khác hẳn (`SFace` & `AuraFace-v1`, 29/12/2026)

> **Kết luận quan trọng về phạm vi Shield**: Nhiễu đối nghịch tạo từ một kiến trúc (`InceptionResnetV1 / VGGFace2`) **chỉ hiệu quả cao khi mô hình bị tấn công có kiến trúc giống hoặc họ hàng gần** (`InceptionResnetV1 / CASIA-WebFace`). Khi đo trên **kiến trúc khác hẳn** (`SFace` — MobileFaceNet, `AuraFace-v1` — ArcFace R100), **hiệu quả gần như bằng 0 (`cos = 0.9141–0.9856`)**. Do đó, Shield **không** có khả năng "chống nhận diện AI" nói chung; phạm vi chính xác là **"giảm khả năng bị nhận diện bởi các mô hình cùng họ kiến trúc đã thử nghiệm"**.

- **Script đo**: `backend/scripts/bench_commercial_fr.py` (chưa thay vào mã chính).
- **Dữ liệu đo**:
  - Ảnh A: `backend/tests/fixtures/portrait_test.png` (chân dung hư cấu nữ, `864×1152`).
  - Ảnh B: `adult_man_studio_portrait_1798553920356.jpg` (chân dung hư cấu nam, dùng so sánh khác người).
  - *Lưu ý*: chưa áp dụng căn chỉnh 5 điểm mốc kiểu ArcFace `112×112` cho SFace/AuraFace-v1.

| Mô hình | Giấy phép | Số chiều | Tốc độ (CPU) | Cùng người (JPEG Q=45) | Cùng người (Sáng +18%) | Khác người (A vs B) | Shield PGD `ε=0.02` | Shield PGD `ε=0.03` | Shield `ε=0.03` + JPEG85 |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `InceptionResnetV1 (vggface2)` *(white-box)* | Phi thương mại | `512` | `196.5 ms` | `0.9951` | `0.9920` | `0.6214` | `-0.0129` | `-0.4420` | `-0.0410` |
| `InceptionResnetV1 (casia)` *(cùng kiến trúc)* | Phi thương mại | `512` | `171.3 ms` | `0.9930` | `0.9849` | `0.5471` | `0.4745` | `0.2009` | `0.4005` |
| **SFace** (`opencv_zoo ONNX`) | **Apache 2.0** | `128` | **`133.7 ms`** | `0.9828` | `0.9702` | `0.7418` | **`0.9856`** | **`0.9599`** | **`0.9613`** |
| **AuraFace-v1** (`glintr100 ONNX`) | **Apache 2.0** | `512` | `930.5 ms` | `0.9843` | `0.9819` | `0.5588` | **`0.9662`** | **`0.9185`** | **`0.9141`** |

- **Điểm cần lưu ý trung thực**:
  - Trước đây, chỉ số "đánh lừa chéo `67.05%`" trên `CASIA-WebFace` dễ gây hiểu nhầm là hiệu quả với mọi AI nhận diện, trong khi thực tế cả hai đều là kiến trúc `InceptionResnetV1`.
  - Khi kiểm chứng trên kiến trúc khác (`SFace`, `AuraFace-v1`), `PGD-10` ở `ε=0.02–0.03` hầu như không làm giảm độ giống khuôn mặt (`SFace: cos=0.9599–0.9856`, `AuraFace-v1: cos=0.9141–0.9662`).
  - Các trọng số `InceptionResnetV1 (vggface2/casia)` chỉ dùng cho mục đích nghiên cứu phi thương mại.

---

## 8. Hiệu chuẩn ngưỡng SFace (`_TH_IDENTITY_COS_MIN`, 29/12/2026)

### 8.1. Nguyên nhân độ lệch so với ngưỡng LFW `0.363`
1. **Lỗi kênh màu trong mã cũ (`BGR` thay vì `RGB`)**: Đối chiếu trực tiếp với `cv2.FaceRecognizerSF` gốc của OpenCV (`5.0.0`) cho thấy OpenCV dùng **`RGB [0, 255]`** (`swapRB=True`, không chia 255). Mã trước đó truyền `BGR [0, 255]` qua `onnxruntime` (`diff_AB = 0.6631` vs `0.6534` khi đúng chuẩn `cv2.FaceRecognizerSF`). Đã chuyển hẳn sang **`cv2.FaceRecognizerSF.create(...)`** để khớp tuyệt đối tiền xử lý chuẩn OpenCV Zoo.
2. **Hai ảnh AI studio có bố cục & ánh sáng gần như trùng hệt**: Khi đo thêm 4 ảnh chân dung đa dạng (độ tuổi, giới tính, sắc tộc, ánh sáng, phông nền khác nhau — tổng 15 cặp khác người):
   - **14/15 cặp đa dạng** đều nằm trong khoảng **`0.1701 – 0.3611`**, **tất cả đều dưới ngưỡng LFW `0.363` của OpenCV Zoo**.
   - Chỉ riêng cặp **`young_woman_studio <-> adult_man_studio`** (cùng sinh từ `image-generator` với phông studio, góc chính diện và ánh sáng gần giống nhau) vọt lên **`0.6534`**.

### 8.2. Phân bố điểm đo thực tế (`backend/scripts/calibrate_sface.py`)
- **Nhóm cùng người (`n = 21` cặp biến thể từ 3 ảnh gốc: `JPEG Q=40`, sáng ấm `+25%`, tối lạnh, mờ `σ=1.8`, nghiêng `12°`, biến dạng góc `yaw_warp`, giảm phân giải `30%`)**:
  - `min = 0.8736`, `mean = 0.9650`, `max = 0.9875`, `std = 0.0257`.
- **Nhóm khác người (`n = 15` cặp từ 6 ảnh đa dạng)**:
  - `min = 0.1701`, `mean = 0.3037`, `max = 0.6534` (gồm ngoại lệ cùng studio; nếu bỏ ngoại lệ đó, `max = 0.3611`), `std = 0.1061`.
- **Khoảng cách tách biệt**: `same_min - diff_max = 0.8736 - 0.6534 = 0.2202`.

| Ngưỡng | FRR (từ chối nhầm cùng người) | FAR (cho qua nhầm khác người) | Ghi chú |
|---:|---:|---:|---|
| `0.363` *(LFW gốc)* | `0.0%` | `6.7%` (1/15) | Phù hợp liên phiên (LFW), nhưng lọt cặp cùng studio `0.6534` |
| `0.500` *(ngưỡng cũ)* | `0.0%` | `6.7%` (1/15) | Ngưỡng cũ từ FaceNet, chưa tối ưu cho SFace cùng phòng/camera |
| **`0.700` *(mới)*** | **`0.0%` (0/21)** | **`0.0%` (0/15)** | Tách sạch cả ngoại lệ cùng studio `0.6534`, còn biên an toàn dưới `same_min = 0.8736` |

### 8.3. Cảnh báo cỡ mẫu & giới hạn
> **CẢNH BÁO**: Bộ hiệu chuẩn hiện tại chỉ gồm **`21` cặp biến thể tổng hợp** và **`15` cặp từ `6` ảnh chân dung AI tạo mới** — **chưa có bộ ảnh/video người thật quy mô lớn** (chưa tải LFW đầy đủ). Do đó ngưỡng **`0.70`** chỉ nên xem là ngưỡng tạm thời cho kiểm tra đồng nhất trong cùng 1 phiên quay webcam; khi triển khai thực tế cần thu thập thêm video người thật quay đầu góc rộng (tránh từ chối nhầm nếu góc nghiêng làm điểm SFace tụt xuống `< 0.70`).

---

## 9. Phân bố đa tỷ lệ `MiniFASNetV2` trên log thật & sửa logic kết hợp (30/12/2026)

### 9.1. Phân bố trên 4 phiên webcam thật (`backend/.dev_logs/ekyc_scores.jsonl`)
| Tỷ lệ / Tín hiệu | Giá trị từng phiên (n=4) | Min – Max | Ghi chú phân phối |
|---|---|---:|---|
| **`live_2_7x`** *(đúng phân phối huấn luyện)* | `1.0000`, `1.0000`, `0.9998`, `0.9924` | `0.9924 – 1.0000` | Rất ổn định |
| **`live_1_5x`** *(ngoài phân phối nhẹ)* | `0.9806`, `0.9897`, `0.9106`, `0.8949` | `0.8949 – 0.9897` | Dao động rộng hơn (`~0.095`) |
| **`live_1_0x`** *(ngoài phân phối mạnh)* | **`0.2868`**, `0.6480`, `0.6485`, `0.7686` | **`0.2868 – 0.7686`** | Dao động rất mạnh (`~0.482`); từng gây `FAKE` oan cho người thật |
| **`glare_ratio`** *(độ lóa phản chiếu)* | `0.0004`, `0.0009`, `0.0030`, `0.0012` | `0.0004 – 0.0030` | Thấp ổn định trên người thật |
| **`bezel_lines_mean`** *(cạnh viền thẳng)* | `1.125`, `1.125`, `0.375`, `0.500` | `0.375 – 1.125` | Thấp ổn định trên người thật |

### 9.2. Cách sửa trong `evaluate_antispoof_layer` (`backend/app/defend_engine.py`)
- **`2.7×` là tín hiệu quyết định chính** (đúng phân phối `2.7_80x80_MiniFASNetV2`). Nếu `live_2_7x < 0.30` → **`FAKE`**.
- **`1.0× / 1.5×` là tín hiệu phụ ngoài phân phối**, kết hợp với tín hiệu thị giác cổ điển (`glare_ratio`, `bezel_lines_mean`):
  - Chỉ kết luận **`FAKE`** khi `min(1.0×, 1.5×) < 0.45` **VÀ** có bằng chứng phụ đồng thuận (`glare_ratio >= 0.010` hoặc `bezel_lines_mean >= 6.0`).
  - Một điểm `1.0×` thấp đơn độc (không có lóa/viền) chỉ trả **`INCONCLUSIVE`**, không kết luận `FAKE` ngay.

### 9.3. Cảnh báo trung thực về cỡ mẫu
> **CHƯA ĐỦ DỮ LIỆU ĐỂ ĐẶT NGƯỠNG CHUẨN**: Hiện chỉ có **`n = 4` phiên thật** có log đa tỷ lệ và **`0` phiên tấn công thật** (ảnh in / màn hình / phát lại vật lý). Các ngưỡng phụ (`_TH_ANTISPOOF_AUX_LOW = 0.45`, `_TH_ANTISPOOF_GLARE_SUSPECT = 0.010`, `_TH_ANTISPOOF_BEZEL_SUSPECT = 6.0`) chỉ là **ngưỡng tạm thời** để tránh phạt oan người thật mà vẫn giữ khả năng bắt tín hiệu sọc/lóa/viền đã thử nghiệm; **không được coi là ngưỡng hiệu chuẩn cuối cùng**.

---

## 10. Giai đoạn 2 — PGD + EoT và ensemble surrogate (01/01/2027)

### 10.1. Trạng thái triển khai

| Thành phần | Trạng thái | Ghi chú |
|---|---|---|
| FGSM baseline | **Giữ nguyên** | Không thay đổi vòng tạo nhiễu FGSM hiện có. |
| PGD-10 baseline | **Giữ nguyên** | Không thay đổi 10 bước PGD hiện có. |
| PGD + EoT | **Đã thêm** | Mỗi bước lấy trung bình gradient qua 4 biến đổi khả vi: thu nhỏ rồi phóng lại, làm mờ Gaussian 3×3, và xấp xỉ JPEG bằng quantization 8-bit straight-through. Seed mặc định: `2026`. |
| Ensemble checkpoint | **Đã thêm ở mức hai checkpoint có sẵn** | Trung bình gradient từ `InceptionResnetV1 (VGGFace2)` và `InceptionResnetV1 (CASIA-WebFace)`. |
| Ensemble hai kiến trúc khác nhau | **Chưa đạt** | Hai checkpoint trên cùng kiến trúc `InceptionResnetV1`; repo chưa có trọng số PyTorch thứ hai khác kiến trúc đã được rà kiểm tra license. |
| SFace / AuraFace-v1 trong tạo nhiễu | **Không dùng** | Chỉ dùng làm mô hình kiểm tra/benchmark ONNX; không tham gia gradient tạo nhiễu. |

### 10.2. Trọng số có sẵn và giấy phép

- **facenet-pytorch**: mã MIT.
- **InceptionResnetV1 VGGFace2**: trọng số tải từ nguồn facenet-pytorch; dữ liệu huấn luyện VGGFace2 thuộc phạm vi nghiên cứu phi thương mại.
- **InceptionResnetV1 CASIA-WebFace**: trọng số tải từ nguồn facenet-pytorch; dữ liệu huấn luyện CASIA-WebFace thuộc phạm vi nghiên cứu phi thương mại.
- **SFace**: Apache 2.0, chỉ dùng `backend/models/face_recognition_sface_2021dec.onnx` để kiểm tra đồng nhất.
- **CommunityForensics ViT**: MIT, chỉ là mô hình kiểm tra Deepfake khi bật; không tham gia tạo nhiễu Shield.

### 10.3. Lệnh kiểm tra Giai đoạn 2

```powershell
$env:PYTHONPATH="backend"
python -m pytest backend\tests\test_engines.py -k "pgd_eot" -q
python -m pytest backend\tests\test_engines.py -q
npm --prefix webapp run typecheck
npm --prefix webapp test
```

### 10.4. Số liệu
Các số liệu PGD+EoT trên tập LFW và độ lệch chuẩn được đo trong Giai đoạn 3 dưới đây.

---

## 11. Giai đoạn 3 — benchmark trial cố định seed (01/01/2027)

### 11.1. Cấu hình trial

| Tham số | Giá trị |
|---|---|
| Seed | `2026` |
| Tập dữ liệu | LFW, 20 ảnh |
| Target FAR | `0.001` |
| Epsilon | `0.01`, `0.03` |
| Phương pháp | FGSM, PGD, PGD_EOT, PGD_EOT_ENSEMBLE |
| Biến đổi | ảnh gốc, JPEG85, resize50, blur, crop |
| CSV | `backend/benchmarks/trial/shield_benchmark.csv` |
| Markdown | `backend/benchmarks/trial/shield_benchmark.md` |
| Biểu đồ | `backend/benchmarks/trial/shield_benchmark.png` |
| Cấu hình | `backend/shield_benchmark_trial.json` |

Lệnh tái lập:

```powershell
python -m pip install -r backend/requirements.txt
python backend/scripts/run_shield_benchmark.py --config backend/shield_benchmark_trial.json
```

### 11.2. PSNR, SSIM và LPIPS trial

| Phương pháp | epsilon | PSNR TB | PSNR std | SSIM TB | SSIM std | LPIPS TB | LPIPS std |
|---|---:|---:|---:|---:|---:|---:|---:|
| FGSM | 0.01 | 42.78 dB | 0.0061 | 0.9878 | 0.0026 | 0.0120 | 0.0066 |
| FGSM | 0.03 | 34.06 dB | 0.0136 | 0.9249 | 0.0145 | 0.1103 | 0.0505 |
| PGD | 0.01 | 44.13 dB | 0.2885 | 0.9914 | 0.0015 | 0.0084 | 0.0037 |
| PGD | 0.03 | 36.63 dB | 0.3985 | 0.9562 | 0.0059 | 0.0612 | 0.0251 |
| PGD_EOT | 0.01 | 43.85 dB | 0.2152 | 0.9911 | 0.0015 | 0.0072 | 0.0034 |
| PGD_EOT | 0.03 | 36.31 dB | 0.4221 | 0.9547 | 0.0061 | 0.0527 | 0.0236 |
| PGD_EOT_ENSEMBLE | 0.01 | 43.70 dB | 0.1635 | 0.9907 | 0.0018 | 0.0088 | 0.0047 |
| PGD_EOT_ENSEMBLE | 0.03 | 36.01 dB | 0.4352 | 0.9515 | 0.0061 | 0.0654 | 0.0245 |

LPIPS được tính bằng AlexNet LPIPS `v0.1`; các điểm không tính được được ghi `chưa đo`, không thay bằng giá trị 0.

### 11.3. Tỷ lệ đánh lừa và cosine

Ngưỡng FAR được tính trên 20 ảnh LFW trial:

| Mô hình | Ngưỡng | Measured FAR | Measured FRR | Positive pairs | Negative pairs |
|---|---:|---:|---:|---:|---:|
| Facenet VGGFace2 | 0.593 | 0.000 | 0.000 | 8 | 78 |
| Facenet CASIA | 0.528 | 0.000 | 0.000 | 8 | 78 |
| SFace | 0.429 | 0.000 | 0.375 | 8 | 78 |

Nghiêm trọng: cỡ mẫu `n=20`, `8` cặp positive và `78` cặp negative là quá nhỏ để coi ngưỡng FAR là hiệu chuẩn chuẩn. Các con số chỉ mô tả trial tái lập, không đại diện cho 500 ảnh hoặc dữ liệu người thật.

Kết quả cos/EoT trial đã xuất trong bảng Markdown. Ví dụ tại epsilon `0.03`:

| Phương pháp | VGGFace2 cosine TB | CASIA cosine TB | SFace cosine TB |
|---|---:|---:|---:|
| FGSM | 0.7648 | 0.8164 | 0.8269 |
| PGD | 0.4201 | 0.7533 | 0.7965 |
| PGD_EOT | 0.3212 | 0.7085 | 0.7950 |
| PGD_EOT_ENSEMBLE | 0.3755 | 0.2818 | 0.7549 |

Các giá trị này **không chứng minh** rằng phương pháp hoạt động trên mọi mô hình hoặc mọi biến đổi. Nhiều mẫu thiếu khuôn mặt phát hiện sau blur/crop và được ghi `chưa đo`; trial CSV chứa `126` cosine `chưa đo` và `72` lỗi tạo/protect trong lần chạy ghi nhận.

### 11.4. Thời gian

- Thời gian xử lý trung bình từng protected/protection configuration trong trial: `554139.0 ms` mỗi cấu hình ghi nhận.
- Thời gian này chạy trên CPU; không đại diện cho GPU.
- GPU chưa xác định trong phiên benchmark.

### 11.5. Cảnh báo phạm vi

- Chưa có tập LFW tối thiểu 500 ảnh.
- Chưa chạy epsilon `0.02` và `0.05` trong trial CPU đã chọn.
- Chưa có hai kiến trúc PyTorch khác nhau trong ensemble.
- Chưa đo AuraFace-v1 trong benchmark này.
- Chưa tải được/cấu hình thêm dữ liệu Cắt/áp dụng thẳng đúng chuẩn từng mô hình ngoài MTCNN 160; SFace dùng align code hiện có.

---

## 12. Giai đoạn 4 — giao diện Shield

Trang Shield hiện hỗ trợ:

- Chọn FGSM, PGD, PGD+EoT hoặc PGD+EoT+ensemble.
- Chọn epsilon `0.01`, `0.02`, `0.03`, `0.05`.
- Xử lý hàng loạt tối đa 12 ảnh.
- Xem trước ảnh gốc, ảnh bảo vệ và heatmap nhiễu.
- Tải từng ảnh bảo vệ.
- Tải gói ZIP kèm `manifest.json`.
- Tải CSV chứa tên file, phương pháp, epsilon, PSNR, SSIM và các cosine/evasion có dữ liệu.

Giao diện không tự động tuyên bố kết quả benchmark. Giá trị mô hình, PSNR, SSIM hoặc LPIPS chỉ hiển thị khi API trả dữ liệu thực; phần mô phỏng dùng nhãn mô phỏng và có thể để điểm sinh trắc là `chưa đo`.




