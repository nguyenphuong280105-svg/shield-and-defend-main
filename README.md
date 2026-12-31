# Shield & Defend

Hệ thống nghiên cứu bảo vệ dữ liệu hình ảnh và xác thực eKYC chống Deepfake, gồm:

- **Web Next.js**: giao diện người dùng, quản trị, bảo vệ ảnh và xác thực eKYC.
- **FastAPI AI**: phân tích ảnh/video, chống giả mạo, rPPG, đồng bộ khẩu hình và giọng nói.
- **Flutter Android**: ứng dụng di động demo với mock mode và cấu hình backend.
- **Audit & RBAC**: nhật ký có hash-chain, phiên đăng nhập và phân quyền quản trị.

Repository GitHub:
https://github.com/nguyenphuong280105-svg/shield-and-defend-main

## Tổng quan tính năng

### Shield - Bảo vệ ảnh

- FGSM và PGD tạo nhiễu đối nghịch.
- MTCNN phát hiện khuôn mặt.
- Facenet/InceptionResnetV1 tính embedding và độ tương đồng.
- Đo crossover attack và các chỉ số bảo toàn ảnh như PSNR/SSIM.

### Defend - eKYC

- Kiểm tra chất lượng hình ảnh: số khuôn mặt, độ sáng và độ nét.
- MiniFASNetV2 phát hiện ảnh in hoặc màn hình phát lại.
- Thử thách ngẫu nhiên: quay đầu trái/phải và chớp mắt.
- SFace kiểm tra đồng nhất khuôn mặt theo các khung hình gần chính diện.
- rPPG POS/CHROM ước lượng nhịp tim và tỷ lệ tín hiệu/nhiễu.
- Faster-Whisper nhận dạng chuỗi chữ số tiếng Việt.
- Tương quan khẩu hình và âm thanh để đánh giá đồng bộ A/V.
- Chỉ các lớp có bằng chứng rõ ràng mới làm kết quả sai lệch thành `FAKE`.

> rPPG và đồng bộ A/V là các tín hiệu phụ. Kết quả có thể là `INCONCLUSIVE` nếu dữ liệu chưa đủ tin cậy; không phải lúc nào kết quả cũng có thể xác nhận người thật.

## Kiến trúc

```mermaid
flowchart LR
    Browser["Trình duyệt"] --> Web["Next.js 15 - :3010"]
    Web --> SQLite["SQLite / PostgreSQL"]
    Web -->|"video/image HTTP"| AI["FastAPI - :8000"]
    AI --> MediaPipe["MediaPipe FaceMesh"]
    AI --> Face["SFace / FaceNet"]
    AI --> AntiSpoof["MiniFASNetV2"]
    AI --> ASR["Faster-Whisper"]
    AI --> Rppg["rPPG POS / CHROM"]
```

Chi tiết kiến trúc, bảo mật và vận hành: [ARCHITECTURE.md](ARCHITECTURE.md).

## Cấu trúc thư mục

```text
.
├── backend/                 FastAPI, mô hình AI và kiểm thử Python
│   ├── app/main.py          API FastAPI
│   ├── app/defend_engine.py Luồng eKYC và rPPG
│   ├── app/shield_engine.py Luồng bảo vệ ảnh
│   ├── models/              ONNX/OpenCV models
│   ├── scripts/             Benchmark và công cụ chẩn đoán
│   └── tests/               Pytest engine tests
├── webapp/                  Next.js 15 web application
│   ├── src/app/             Route, API và trang
│   ├── src/components/      Giao diện React
│   ├── src/lib/             Store, DB, audit và validation
│   └── public/mediapipe/    Web Face Landmarker assets
├── shield-and-defend-main/  Flutter Android application
│   └── lib/                 UI, services và mô hình Dart
├── docker-compose.yml       Chạy web và backend bằng Docker
├── .env.example             Danh sách biến môi trường
└── ARCHITECTURE.md          Tài liệu kiến trúc
```

## Yêu cầu

### Chạy bằng Docker

- Docker Desktop hoặc Docker Engine
- Docker Compose

### Chạy cục bộ không dùng Docker

- Node.js 24
- Python 3.11
- Flutter 3.44+ và JDK 17 nếu dùng ứng dụng Flutter

## Cấu hình môi trường

Tạo file `.env` ở thư mục gốc:

```bash
cp .env.example .env
```

Đặt bí mật phiên dài ít nhất 32 ký tự:

```dotenv
AUTH_SESSION_SECRET=replace-with-at-least-32-random-hex-chars
FASTAPI_BASE_URL=http://127.0.0.1:8000
AUDIT_DATA_DIR=.data
EKYC_DEV_LOG=false
ENABLE_DEEPFAKE_DETECTOR=false
```

Không commit khóa thật, mật khẩu hoặc dữ liệu khuôn mặt/video.

## Chạy nhanh bằng Docker Compose

```bash
cp .env.example .env
docker compose up -d --build
```

Sau khi khởi động:

- Web: http://127.0.0.1:3010
- FastAPI: http://127.0.0.1:8000
- API docs: http://127.0.0.1:8000/docs
- Web health: http://127.0.0.1:3010/api/health
- Backend health: http://127.0.0.1:8000/health

## Chạy ở local cho phát triển

### 1. FastAPI backend

```powershell
cd backend
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Endpoint chính:

```text
GET  /health
POST /api/shield/protect
POST /api/defend/verify
GET  /api/defend/challenge
GET  /docs
```

Đặt `EKYC_DEV_LOG=true` chỉ trong môi trường phát triển nếu cần ghi điểm từng lớp:

```powershell
$env:EKYC_DEV_LOG="true"
```

### 2. Web Next.js

```powershell
cd webapp
npm install
$env:FASTAPI_BASE_URL="http://127.0.0.1:8000"
$env:AUTH_SESSION_SECRET="replace-with-a-local-development-secret"
npm run dev -- --hostname 127.0.0.1 --port 3010
```

Mở http://127.0.0.1:3010.

## Flutter ứng dụng

```powershell
cd shield-and-defend-main
flutter pub get
flutter run
```

Chạy mock mode theo mặc định trong cấu hình ứng dụng. Khi nối FastAPI thật:

```powershell
flutter run `
  --dart-define=MOCK_API=false `
  --dart-define=API_BASE_URL=http://127.0.0.1:8000
```

- Máy ảo Android: dùng `http://10.0.2.2:8000`.
- Điện thoại thật: dùng địa chỉ LAN của máy chạy backend.
- Trên HTTPS nên cấp quyền camera/microphone qua localhost hoặc tên miền bảo mật.

Xem hướng dẫn Flutter đầy đủ: [shield-and-defend-main/README.md](shield-and-defend-main/README.md).

## Kiểm thử

### Backend

```powershell
cd backend
python -m pytest tests/test_engines.py -q
```

### Web

```powershell
cd webapp
npm run typecheck
npm test
npm run build
```

### Flutter

```powershell
cd shield-and-defend-main
flutter test
flutter analyze
```

## Quy trình Git

Không commit trực tiếp dữ liệu nhạy cảm, dữ liệu phiên, build output hoặc khóa bí mật.

```bash
git checkout -b feature/<ten-tinh-nang>
git add .
git commit -m "feat: mô tả thay đổi"
git push -u origin feature/<ten-tinh-nang>
```

Sau đó mở Pull Request vào nhánh `main`.

## Ghi chú triển khai

- Web container cần Node.js 24 và bind dữ liệu tại `/data`.
- SQLite WAL phù hợp một bản sao web app; khi chạy nhiều replica cần chuyển sang PostgreSQL.
- Camera ảo và thiết bị ghi phát lại có thể bị phát hiện bằng tên track và các lớp chống replay.
- rPPG phụ thuộc ánh sáng đều, camera ổn định, khuôn mặt rõ và ít nén video.
- Suy ra kết quả sinh trắc không thay thế quy trình xác minh danh tính khi dùng ngoài môi trường nghiên cứu.

## Tài liệu liên quan

- [Kiến trúc và vận hành](ARCHITECTURE.md)
- [Đánh giá hệ thống](EVALUATION.md)
- [Kiểm chứng](VERIFICATION.md)
- [Kế hoạch](PLAN.md)
- [Tính năng](FEATURES.md)
- [Flutter README](shield-and-defend-main/README.md)
