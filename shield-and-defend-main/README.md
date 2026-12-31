# Defend & Shield 🛡️

Ứng dụng Android (Flutter) cho hệ thống **"Bảo vệ dữ liệu hình ảnh người dùng & phòng chống Deepfake"** (đề tài NCKH). App gồm hai mô-đun chính:

- **Shield — Bảo vệ ảnh chủ động:** thêm nhiễu đối nghịch (FGSM) gần như vô hình để chống bị AI nhận diện / ghép mặt, trong khi mắt người vẫn thấy ảnh bình thường.
- **Defend — eKYC & chống giả mạo thời gian thực:** xác thực người thật bằng rPPG (đo nhịp tim qua da), đồng bộ âm thanh–khẩu hình (đọc mã challenge), kiểm tra camera ảo, và ghi log chống sửa đổi bằng hash-chain.
- **Audit Log:** lịch sử các lần xác thực / bảo vệ ảnh kèm mã hash.

---

## 1. Yêu cầu môi trường

| Thành phần | Phiên bản khuyến nghị |
|------------|------------------------|
| Flutter | **3.44.4** (stable) trở lên |
| Dart SDK | **3.12.2** trở lên (đã khai báo `sdk: ^3.12.2` trong `pubspec.yaml`) |
| JDK | **17** |
| Android SDK | API 36 (Android 16) + Android SDK Platform Tools |
| Android Studio | Bản mới nhất (kèm Device Manager / Emulator) |

Kiểm tra nhanh:
```bash
flutter --version
flutter doctor
```
> Nếu `flutter doctor` báo thiếu Android toolchain / license thì chạy `flutter doctor --android-licenses` và đồng ý hết.

---

## 2. Cài đặt dự án

```bash
# 1. Clone repo
git clone https://github.com/nguyenphuong280105-svg/shield-and-defend-main.git
cd shield-and-defend-main/shield-and-defend-main

# 2. Tải các package phụ thuộc
flutter pub get
```

---

## 3. Chạy app

### 3.1. Chạy trên máy ảo Android (Emulator / AVD)

**Cách A — dùng Android Studio (dễ nhất):**
1. Mở **Android Studio → Device Manager**.
2. Bấm **Create Device**, chọn dòng máy (vd. *Pixel 7*), chọn system image **API 36**, rồi **Finish**.
3. Bấm nút ▶ **Launch** để bật máy ảo.

**Cách B — dùng dòng lệnh:**
```bash
# Xem các máy ảo đã có
flutter emulators

# Bật máy ảo (dùng đúng Id ở cột Id, ví dụ:)
flutter emulators --launch Medium_Phone_API_36.1

# (Nếu chưa có máy ảo nào) tạo mới rồi bật:
# flutter emulators --create --name pixel_api36
# flutter emulators --launch pixel_api36
```

**Sau khi máy ảo đã bật, chạy app:**
```bash
flutter devices          # kiểm tra máy ảo đã được nhận
flutter run              # build & chạy app
```

> 💡 Nếu có nhiều thiết bị đang kết nối, chỉ định rõ: `flutter run -d emulator-5554`

**Lưu ý về camera trên máy ảo:** chức năng quét camera/eKYC hoạt động tốt nhất trên **điện thoại thật**. Nếu cần thử trên máy ảo, vào **Extended Controls (⋯) → Camera** chọn **Webcam0** (dùng webcam của máy tính) hoặc *Virtual Scene*.

### 3.2. Chạy trên điện thoại thật

1. Trên điện thoại: **Cài đặt → Giới thiệu → bấm 7 lần vào Số bản dựng** để mở *Developer options*.
2. Bật **USB debugging**, cắm cáp USB vào máy tính, bấm **Allow** khi điện thoại hỏi.
3. Kiểm tra và chạy:
```bash
flutter devices
flutter run
```

### 3.3. Build file APK để cài trực tiếp

```bash
# Bản release (khuyến nghị để gửi/ cài thử)
flutter build apk --release

# Bản debug (nhanh hơn, dùng khi test)
flutter build apk --debug
```

File APK xuất ra tại:
```
build/app/outputs/flutter-apk/app-release.apk
```
Cài lên điện thoại đang kết nối bằng:
```bash
flutter install
# hoặc: adb install build/app/outputs/flutter-apk/app-release.apk
```

---

## 4. Kết nối backend (FastAPI) — tùy chọn

Mặc định app chạy ở **chế độ Mock** (`MOCK_API = true`) nên **mở lên là dùng được ngay**, không cần server.

Khi cần nối backend thật, truyền cấu hình lúc chạy:
```bash
# Tắt mock và trỏ tới server FastAPI
flutter run \
  --dart-define=MOCK_API=false \
  --dart-define=API_BASE_URL=http://192.168.1.20:8000
```

| Tình huống | `API_BASE_URL` |
|------------|----------------|
| Chạy backend trên **cùng máy tính**, app trên **máy ảo Android** | `http://10.0.2.2:8000` (mặc định) |
| App trên **điện thoại thật**, backend trên máy tính cùng Wi-Fi | `http://<IP-LAN-máy-tính>:8000` |

> `10.0.2.2` là địa chỉ đặc biệt mà máy ảo Android dùng để trỏ về `localhost` của máy tính.

Các endpoint backend:
- `POST /api/shield/protect` — bảo vệ ảnh (FGSM)
- `POST /api/defend/verify` — xác thực eKYC
- `GET /docs` — kiểm tra server còn sống (health check)

---

## 5. Cấu trúc thư mục

```
lib/
├── core/
│   ├── constants/api_endpoints.dart   # cấu hình URL backend, mock mode
│   ├── theme/                         # màu sắc & theme (dark mode)
│   └── utils/                         # challenge code, formatters
├── models/                            # shield_result, verification_result, audit log
├── screens/                           # home, shield, defend eKYC, result, audit log
├── services/                          # api_service, camera_service, audit_store...
└── widgets/                           # slider, score bar, overlay, badge...
android/                               # vỏ Android (quyền, cấu hình build)
ios/                                   # vỏ iOS (chỉ build được trên macOS)
```

---

## 6. Quyền Android đã khai báo

`CAMERA`, `RECORD_AUDIO`, `INTERNET`, `READ_MEDIA_IMAGES` (và storage cho Android cũ). App sẽ xin quyền bằng `permission_handler` khi cần — nhớ bấm **Allow**.

---

## 7. Lỗi thường gặp

| Lỗi | Cách xử lý |
|-----|-----------|
| `No connected devices` | Chưa bật máy ảo / chưa bật USB debugging. Chạy `flutter devices` để kiểm tra. |
| `Android license status unknown` | Chạy `flutter doctor --android-licenses`. |
| Build lỗi Gradle / JDK | Đảm bảo dùng **JDK 17** (Android Studio → Settings → Build Tools → Gradle → Gradle JDK). |
| Không thấy máy ảo | Vào Android Studio → Device Manager tạo mới, hoặc `flutter emulators --create`. |
| App không kết nối backend | Kiểm tra `API_BASE_URL` đúng IP; máy ảo phải dùng `10.0.2.2`. |
| Camera không mở trên máy ảo | Bật webcam trong Extended Controls → Camera, hoặc test trên máy thật. |

---

## 8. Ghi chú phát hành

- Bản `--release` hiện ký bằng **debug key** (xem `android/app/build.gradle.kts`). Muốn phát hành chính thức cần tạo keystore riêng và cấu hình `signingConfig`.
- Thư mục build tự sinh (`build/`, `.dart_tool/`, `android/flutter_maven/`) đã nằm trong `.gitignore`, **không commit**.

---

## 9. Đóng góp (làm việc nhóm)

Repo riêng tư — mọi người **không push trực tiếp vào `main`**. Quy trình:
1. Tạo nhánh riêng: `git checkout -b feature/ten-tinh-nang`
2. Commit & đẩy nhánh: `git push -u origin feature/ten-tinh-nang`
3. Mở **Pull Request** vào `main` để được review & merge.

---

## 10. Supabase — backend tuỳ chọn

Dự án đã tích hợp `supabase_flutter` + schema/migration tại `supabase/`:

- **Auth**, **Postgres** (`audit_logs`, `shield_assets`, `verification_sessions`),
  **Storage private** (`shield-images`, `ekyc-videos`) và **RLS**.
- Hướng dẫn đầy đủ: [`supabase/README.md`](supabase/README.md).

Chạy app với Supabase (chỉ dùng **anon key**):

```bash
flutter run \
  --dart-define=SUPABASE_URL=https://<project-ref>.supabase.co \
  --dart-define=SUPABASE_ANON_KEY=<anon-key>
```

Áp dụng schema:

```bash
npx supabase init
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push
```

Không truyền cấu hình → app tự bỏ qua Supabase và vẫn chạy **Mock mode** như cũ.
Tuyệt đối không nhúng `service_role` key vào app.