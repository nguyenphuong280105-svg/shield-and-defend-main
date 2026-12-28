# FEATURES.md — Tài liệu đặc tả chức năng chuẩn nghiệm thu

> Nguồn khảo sát: toàn bộ mã nguồn Flutter/Dart trong `shield-and-defend-main/` (cùng thư mục `web/`, `supabase/`, `test/`).  
> Lưu ý môi trường khảo sát: Flutter SDK chưa được cài đặt trên máy hiện tại nên không chạy trực tiếp `flutter run`; toàn bộ đặc tả dưới đây được rút trích trực tiếp từ mã nguồn và cấu trúc build có sẵn (`build/web/`).

---

## 1. Kiến trúc tổng thể & Điều hướng chính

- **Điểm vào ứng dụng**: `shield-and-defend-main/lib/main.dart`
  - Khởi tạo lần lượt:
    1. `ApiService.instance.loadPersistedConfig()` — khôi phục `baseUrl` và `mockMode` từ local storage.
    2. `AuditStore.instance.load()` — khôi phục lịch sử kiểm toán (`audit_log_v1`); nếu chưa có dữ liệu thì ghi 4 bản ghi mẫu khởi tạo (`_seed()`).
    3. `SupabaseService.instance.initialize()` — khởi tạo Supabase client nếu có `SUPABASE_URL` và `SUPABASE_ANON_KEY` (nếu không cấu hình thì bỏ qua, chạy offline/mock).
  - Giao diện gốc: `MaterialApp` theme sáng **"Ấn tín số" (Digital Seal)** (`AppTheme.light`, `AppColors`), chữ tiếng Việt (`BeVietnamPro` + monospace `RobotoMono`).
- **Điều hướng chính**: `shield-and-defend-main/lib/screens/main_navigation.dart` (`MainNavigation`)
  - Giữ state các tab qua `IndexedStack` (chỉ khởi tạo tab sau khi người dùng mở lần đầu).
  - 4 tab chính:
    1. **Tổng quan** (`HomeScreen`) — icon khiên (`security`)
    2. **Shield** (`ShieldScreen`) — icon lấp lánh (`auto_awesome`)
    3. **Danh tính** (`DefendEkycScreen`) — icon khuôn mặt (`face_retouching_natural`)
    4. **Lịch sử** (`AuditLogScreen`) — icon lịch sử (`history` / `manage_history`)
  - Khi chuyển khỏi tab **Danh tính** (`!isActive`), `DefendEkycScreen` tự động dừng camera/phiên quay đang chạy (`_cancelActiveSession()`).

---

## 2. Danh sách màn hình & chức năng chi tiết (Đang hoạt động)

### F1. Màn hình Tổng quan (`HomeScreen`)
- **File nguồn**: `shield-and-defend-main/lib/screens/home_screen.dart`
- **Chức năng**:
  - **F1.1 Header & Trạng thái kết nối backend**:
    - Hiển thị tiêu đề `Defend & Shield` và phụ đề `Chống Deepfake · Bảo vệ ảnh`.
    - Pill trạng thái kết nối (`_ConnectionPill`) với 4 trạng thái:
      - `Mô phỏng` (khi `mockMode == true`)
      - `Đang kiểm tra` (khi đang ping `GET /docs`)
      - `Trực tuyến` (khi backend trả về HTTP `200..499`)
      - `Ngoại tuyến` (khi timeout 4s hoặc lỗi mạng)
    - Tự động ping lại mỗi **25 giây** (`Timer.periodic`) nếu không ở mock mode.
    - Bấm vào pill trạng thái hoặc nút cài đặt (`tune_rounded`) mở modal cấu hình backend.
  - **F1.2 Modal cấu hình máy chủ API (`_BackendConfigSheet`)**:
    - Nhập `Base URL` (disabled khi bật chế độ mô phỏng).
    - Bật/tắt `Chế độ mô phỏng` (`SwitchListTile`).
    - Luật kiểm tra URL khi tắt mô phỏng: phải là URL hợp lệ có scheme `http` hoặc `https` và `host` khác rỗng; nếu sai báo lỗi `"URL không hợp lệ. Ví dụ: http://192.168.1.20:8000"`.
    - Lưu cấu hình vào storage (`api_base_url_v1`, `api_mock_mode_v1`), hiện thông báo `"Đã cập nhật cấu hình kết nối."` và ping lại ngay.
  - **F1.3 Hero Card ("Hệ thống đang bảo vệ")**:
    - Bấm vào card để chuyển sang tab **Lịch sử** (index `3`).
    - Badge `Đang bảo vệ`.
    - 3 chỉ số tổng hợp cập nhật theo `AuditStore`:
      - `Ảnh đã bảo vệ` (`protectedCount`)
      - `Phiên eKYC` (`verifiedCount`)
      - `Lần cuối` (`latestVerification?.verdict.label` là `Hợp lệ` / `Giả mạo`, hoặc `--` nếu chưa có)
    - Footer hiển thị tóm tắt phiên eKYC gần nhất (`Hợp lệ · rPPG XX%` hoặc `Phát hiện giả mạo`) kèm thời gian tương đối (`formatRelativeTime`), hoặc thông báo chưa có phiên.
  - **F1.4 Hành động nhanh (`_QuickActionCard`)**:
    - Card 1: `Bảo vệ ảnh` (`Shield`) → chuyển tab `1` (`ShieldScreen`).
    - Card 2: `Xác thực danh tính` (`eKYC · Defend`) → chuyển tab `2` (`DefendEkycScreen`).
  - **F1.5 Hoạt động gần đây (`_buildRecentActivity`)**:
    - Hiển thị tối đa **3 bản ghi** mới nhất từ `AuditStore.recentItems` dùng `AuditTile`.
    - Nút `Xem tất cả` và bấm từng dòng → chuyển sang tab `3` (`AuditLogScreen`).
    - Trạng thái rỗng: hiển thị thông báo `"Chưa có hoạt động nào. Hãy bảo vệ một ảnh hoặc xác thực eKYC."`

---

### F2. Mô-đun Shield · Bảo vệ ảnh FGSM (`ShieldScreen`)
- **File nguồn**: `shield-and-defend-main/lib/screens/shield_screen.dart`, `shield-and-defend-main/lib/services/local_perturbation.dart`, `shield-and-defend-main/lib/widgets/before_after_slider.dart`
- **Chức năng theo 3 bước**:
  - **F2.1 Bước 1 — Chọn ảnh chân dung**:
    - Vùng viền nét đứt (`DashedBorder`) hỗ trợ chọn ảnh từ thư viện (`Thư viện`) hoặc chụp ảnh từ camera (`Chụp ảnh`).
    - Hỗ trợ định dạng ảnh (`JPG · PNG · HEIC` / ảnh chuẩn trình duyệt).
    - Khi đã chọn ảnh: hiển thị preview ảnh gốc kèm badge `ẢNH GỐC` và nút `Đổi ảnh`. Chọn ảnh mới sẽ xóa kết quả bảo vệ cũ (`_result = null`).
    - *Chuyển đổi Web*: nút `Thư viện` dùng file picker / drag-and-drop; nút `Chụp ảnh` mở camera trình duyệt (`getUserMedia`) chụp khung hình trực tiếp (có fallback thông báo nếu thiết bị không có camera/bị từ chối quyền).
  - **F2.2 Bước 2 — Điều chỉnh mức nhiễu đối nghịch ($\varepsilon$)**:
    - Slider giá trị `ε` từ `0.01` đến `0.05`, bước `0.01` (4 divisions: `0.01, 0.02, 0.03, 0.04, 0.05`), mặc định `0.03`.
    - 3 nút chọn nhanh (`_EpsilonPreset`):
      - `Thấp` (`0.01`)
      - `Trung bình` (`0.03`)
      - `Cao` (`0.05`)
    - Nhãn trạng thái động:
      - Khi `ε ≈ 0.03`: badge `Khuyến nghị` (xanh lá)
      - Khi `ε <= 0.02`: badge `Thấp` (xanh dương) + mô tả `Ẩn tốt`
      - Khi `ε >= 0.045`: badge `Cao` (vàng cam) + mô tả `Chống AI mạnh`
      - Khoảng giữa: badge `Trung bình` + mô tả `Cân bằng`
    - Ghi chú hướng dẫn tối ưu tại mức `0.03`.
  - **F2.3 Bước 3 — Kích hoạt Shield & Xử lý FGSM**:
    - Nút `Kích hoạt Shield` bị vô hiệu hóa khi chưa chọn ảnh hoặc đang xử lý; hiện cảnh báo `"Vui lòng chọn ảnh trước khi kích hoạt Shield."` khi chưa chọn ảnh.
    - Trạng thái loading: `"Đang tối ưu nhiễu FGSM..."` với spinner.
    - Khi `mockMode == false`: gửi `POST /api/shield/protect` (multipart `epsilon`, `image`); nếu lỗi mạng/server tự động fallback sang chế độ mô phỏng (`_lastRequestUsedMock = true`).
    - Khi mô phỏng (`_mockShield` / `applyLocalPerturbation`):
      - Resize ảnh nếu rộng > `1920px` (giữ tỉ lệ).
      - Tạo nhiễu pixel giả ngẫu nhiên xác định theo seed `0xF6A5 ^ source.length`, biên độ `clamp(epsilon * 255 * 0.09, 1.0, 6.0)` trên từng kênh RGB `[0..255]`, xuất ảnh PNG.
      - Tính `hashId = "0x" + sha256(processedBytes)`.
      - Tính `evasionScore = clamp(0.55 + epsilon * 13 + jitter, 0.0, 0.99)` (với `jitter` trong `[-0.01, +0.01]`).
      - Tính `psnr = clamp(43.0 - epsilon * 120, 28.0, 45.0)`.
    - Tự động lưu kết quả vào `AuditStore.addShield(result)` và cuộn xuống vùng kết quả.
  - **F2.4 Kết quả so sánh & Lưu ảnh**:
    - Badge `Chống nhận diện XX%` (xanh lá nếu `>= 90%`, cảnh báo nếu `< 90%`).
    - Thanh trượt so sánh Trước/Sau (`BeforeAfterSlider`): tỉ lệ 4:5 trên nền tối (`stageBackground`), nhãn `Gốc` (trái) và `Đã bảo vệ` (phải) kèm pill `FGSM ε=X.XX`, kéo qua lại từ `4%` đến `96%`.
    - 3 ô thống kê: `Chống AI` (`XX.X%`), `PSNR` (`XX.X dB`), `Epsilon` (`0.0X`).
    - `HashIdCard` hiển thị `Mã kiểm toán` và nút sao chép (`Đã sao chép Hash-chain ID.`).
    - Ghi chú mô phỏng nếu `lastRequestUsedMock == true`.
    - Nút `Lưu ảnh an toàn về máy`: tải file PNG về máy trên Web (thay cho `Gal.putImage` trên Android).

---

### F3. Mô-đun Defend · Xác thực danh tính eKYC (`DefendEkycScreen`)
- **File nguồn**: `shield-and-defend-main/lib/screens/defend_ekyc_screen.dart`, `shield-and-defend-main/lib/services/camera_service.dart`, `shield-and-defend-main/lib/widgets/ekyc_scanner_overlay.dart`, `shield-and-defend-main/lib/core/utils/challenge_code.dart`
- **Chức năng**:
  - **F3.1 Header & Banner mã thử thách (`_buildChallengeBanner`)**:
    - Badge `Trực tiếp`.
    - Sinh mã thử thách ngẫu nhiên `ChallengeCode.generate()`: chuỗi **4–6 chữ số** (`4 + random.nextInt(3)`), hiển thị giãn cách (`formatSpacedCode`, ví dụ `8 4 9 2`).
    - Nút `Tạo mã mới` (`refresh_rounded`) bị khóa trong lúc đang khởi tạo/ghi/phân tích (`_busy`).
  - **F3.2 Khung ngắm Oval Scanner (`EkycScannerOverlay`)**:
    - Khung tròn/oval có viền đứt quãng động, tia quét xoay vòng 4 giây/chu kỳ, vòng tiến độ (`progress` 0→1) và 4 vạch định hướng.
    - Trạng thái phase: `idle` (Sẵn sàng), `ready` (Đã căn chỉnh), `scanning` (Đang quét), `warning` (Cần điều chỉnh).
    - Khi đang ghi: hiển thị badge `REC {secondsLeft}s` (đếm ngược từ 5s).
    - Khi chưa bật camera hoặc đang mô phỏng: hiển thị giao diện chờ (`Camera chưa hoạt động` / `Chế độ mô phỏng camera`).
  - **F3.3 Telemetry pills thời gian thực**:
    - `rPPG`: `Chờ tín hiệu` / `Đang đo...`
    - `Đồng bộ A/V`: `Chờ` / `Đang ghi`
    - `Camera`: `Chưa kết nối` / `Phần cứng gốc` / `Mô phỏng`
  - **F3.4 Quy trình quay & phân tích 5 giây**:
    1. Bấm `Bắt đầu xác thực` (hoặc `Ghi phiên eKYC mới` nếu camera đã mở).
    2. Xin quyền camera & micro (`getUserMedia` trên Web).
       - Nếu quyền bị từ chối: hiển thị hộp thoại `Cần quyền camera & micro` với hướng dẫn và nút `Để sau` / `Thử lại`.
       - Nếu không có camera hoặc lỗi thiết bị: thông báo và tự động chuyển sang **chế độ mô phỏng** để hoàn thành luồng 5 giây.
    3. Ghi hình + âm thanh trong **5 giây** (`5000ms`), cập nhật progress bar và đếm ngược từng giây (`_secondsLeft`).
    4. Chuyển sang trạng thái `Đang phân tích rPPG, A/V Sync và nguồn camera...`.
    5. Gọi `POST /api/defend/verify` (multipart `challenge_code`, `device_info`, `video`) khi `mockMode == false` và có file video; nếu mock mode hoặc lỗi/không có video thì chạy `_mockVerification`:
       - Tỉ lệ giả mạo mô phỏng: `12%` (`_random.nextDouble() < 0.12`).
       - Nếu `fake`: `rppgScore` trong `[0.32, 0.60)`, `avSyncScore` trong `[0.38, 0.63)`, `isVirtualCam` ngẫu nhiên true/false, lý do tương ứng.
       - Nếu `pass`: `rppgScore` trong `[0.88, 0.97)`, `avSyncScore` trong `[0.90, 0.98)`, `isVirtualCam = false`, lý do `"Sinh trắc học vi mạch và đồng bộ A/V hợp lệ."`.
       - `hashId = "0x" + sha256("$challengeCode|${createdAt.toIso8601String()}")`.
    6. Lưu vào `AuditStore.addVerification(result)` và điều hướng sang `VerificationResultScreen`.
  - **F3.5 Thẻ hướng dẫn (`_buildGuidance`)**:
    - Liệt kê 3 điều kiện xác thực tốt nhất và lưu ý quyền riêng tư (`Video & âm thanh chỉ dùng để đối chiếu, không lưu vĩnh viễn.`).

---

### F4. Màn hình Kết quả phân tích (`VerificationResultScreen`)
- **File nguồn**: `shield-and-defend-main/lib/screens/verification_result_screen.dart`, `shield-and-defend-main/lib/widgets/seal_stamp.dart`, `shield-and-defend-main/lib/widgets/score_bar.dart`, `shield-and-defend-main/lib/widgets/hash_id_card.dart`
- **Chức năng**:
  - Hỗ trợ 2 chế độ hiển thị:
  - **F4.1 Kết quả eKYC (`VerificationResult`)**:
    - Header có nút quay lại (`Quay lại`), tiêu đề `Kết quả phân tích`, thời gian định dạng `dd/MM/yyyy HH:mm`.
    - Verdict Banner: `XÁC THỰC HỢP LỆ` (`Kết quả: hợp lệ`) + con dấu ấn tín đỏ `SealStamp('ĐÃ XÁC THỰC')` nếu pass; hoặc `CẢNH BÁO GIẢ MẠO` (`Kết quả: nghi giả mạo`) nếu fake.
    - Thẻ `Mã thử thách` hiển thị mã giãn cách (`formatSpacedCode`).
    - Phân tích đa lớp:
      1. `Sinh trắc học vi mạch` (`rPPG · Nhịp sống qua da`): badge `Thật` (`>= 0.7`) / `Giả mạo`, `ScoreBar`, `Nhịp ước tính` (`(66 + score * 14).round()` BPM), `Biên độ màu da` (`Đang phân tích vi mạch`).
      2. `Đồng bộ âm thanh – khẩu hình`: badge `Khớp` (`>= 0.7`) / `Lệch`, `ScoreBar`, `Mã đọc thử thách`.
      3. `Kiểm tra thiết bị` (`Chống camera ảo`): badge `Camera gốc` / `Camera ảo`.
    - `HashIdCard` + nút `Hoàn tất` quay lại màn hình trước.
  - **F4.2 Kết quả Shield (`ShieldResult`)** (mở từ Lịch sử):
    - Verdict Banner: `ẢNH ĐÃ ĐƯỢC BẢO VỆ` (`Kết quả: đã niêm phong`) + con dấu `SealStamp('ĐÃ NIÊM PHONG')`.
    - Preview ảnh đã bảo vệ (nếu còn tồn tại trong bộ nhớ/phiên) với tag `FGSM ε=X.XX`.
    - Card `Hiệu quả bảo vệ`: `ScoreBar` (`Khả năng chống nhận diện AI`) + 3 ô `PSNR`, `Epsilon (ε)`, `Chống AI`.
    - `HashIdCard` + nút `Hoàn tất`.

---

### F5. Màn hình Lịch sử kiểm toán (`AuditLogScreen`)
- **File nguồn**: `shield-and-defend-main/lib/screens/audit_log_screen.dart`, `shield-and-defend-main/lib/services/audit_store.dart`, `shield-and-defend-main/lib/widgets/audit_tile.dart`
- **Chức năng**:
  - **F5.1 Header & Xóa lịch sử**:
    - Tiêu đề `Lịch sử kiểm toán` (`Nhật ký lưu trên thiết bị`).
    - Nút thùng rác `Xóa toàn bộ lịch sử` (disabled khi rỗng); bấm vào mở hộp thoại xác nhận `Xóa lịch sử kiểm toán?` với nút `Huỷ` / `Xoá`.
  - **F5.2 Card tóm tắt Dấu vết kiểm toán (`_buildIntegrityCard`)**:
    - Badge `Đã lưu`, số lượng `Bản ghi`, và `Hash mới nhất` (cắt gọn 10 ký tự đầu + 6 ký tự cuối, hoặc `—` nếu rỗng).
  - **F5.3 Bộ lọc theo loại (`_FilterPill`)**:
    - `Tất cả` (kèm tổng số)
    - `Danh tính` (`AuditLogType.ekyc` kèm số lượng)
    - `Bảo vệ ảnh` (`AuditLogType.shield` kèm số lượng)
  - **F5.4 Danh sách & Chi tiết**:
    - Mỗi dòng (`AuditTile`) hiển thị: thumbnail (ảnh đã bảo vệ nếu có, hoặc icon theo loại), tiêu đề, mô tả ngắn, `StatusBadge` (`Hợp lệ` / `Giả mạo` / `Đã bảo vệ` / `Thất bại`), hash rút gọn, thời gian tương đối, mũi tên điều hướng.
    - Bấm vào từng dòng mở `VerificationResultScreen` tương ứng.
    - Trạng thái rỗng: hiển thị icon + `"Chưa có bản ghi nào"` + `"Hoàn tất một phiên Shield hoặc eKYC để bắt đầu."`.
  - **F5.5 Lưu trữ & Dữ liệu mẫu khởi tạo (`AuditStore`)**:
    - Giới hạn tối đa **100 bản ghi** mới nhất (`_maxItems = 100`), lưu bền vững qua `localStorage`/`SharedPreferences` với key `audit_log_v1`.
    - Lần chạy đầu tiên tự nạp 4 bản ghi mẫu (1 eKYC pass, 1 Shield ε=0.03, 1 eKYC fake virtual cam, 1 Shield ε=0.05).

---

## 3. Mô hình dữ liệu & Hợp đồng API

### 3.1 Mô hình dữ liệu (`shield-and-defend-main/lib/models/`)
- **`ShieldResult`** (`shield_result.dart`):
  - `protectedImageUrl` (string), `evasionScore` (0.0–1.0), `psnr` (dB), `hashId` (string), `epsilon` (0.01–0.05), `createdAt` (ISO8601), `localOriginalPath`?, `localProtectedPath`?
- **`VerificationResult`** (`verification_result.dart`):
  - `verdict` (`PASS` / `FAKE` -> `Hợp lệ` / `Giả mạo`), `rppgScore` (0.0–1.0), `avSyncScore` (0.0–1.0), `isVirtualCam` (bool), `hashId` (string), `reason` (string), `challengeCode` (string), `createdAt` (ISO8601), `videoPath`?
- **`AuditLogItem`** (`audit_log_item.dart`):
  - `id`, `type` (`ekyc` | `shield`), `status` (`pass` | `fake` | `protected` | `failed`), `timestamp`, `hashId`, `title`, `subtitle`, `verification`?, `shield`?, `thumbnailPath`?

### 3.2 API Backend FastAPI (`shield-and-defend-main/lib/core/constants/api_endpoints.dart`, `lib/services/api_service.dart`)
| Endpoint | Method | Input | Output | Timeout |
|---|---|---|---|---|
| `/docs` | `GET` | — | HTTP `200..499` (health check) | 4s |
| `/api/shield/protect` | `POST` (multipart) | `epsilon` (`0.01`..`0.05`), `image` (file) | JSON `ShieldResult` (`protected_image_url`, `evasion_score`, `psnr`, `hash_id`, `epsilon`, `created_at`) | 30s |
| `/api/defend/verify` | `POST` (multipart) | `challenge_code`, `device_info`, `video` (file) | JSON `VerificationResult` (`verdict`, `rppg_score`, `av_sync_score`, `is_virtual_cam`, `hash_id`, `reason`, `created_at`) | 30s |

### 3.3 Tích hợp Supabase tuỳ chọn (`supabase/migrations/20261127000000_init.sql`, `lib/services/supabase_service.dart`)
- Bảng Postgres: `audit_logs` (kèm RPC `append_audit_log` nối `prev_hash` phía server), `shield_assets`, `verification_sessions` với RLS theo `auth.uid() = user_id`.
- Storage buckets private: `shield-images` (max 20MB, jpeg/png/webp), `ekyc-videos` (max 50MB, mp4).
- Trạng thái hiện tại trong app: chỉ gọi `SupabaseService.instance.initialize()` ở `main.dart`; các màn hình chưa gọi trực tiếp ghi DB/Storage.

---

## 4. Các tệp/màn hình chưa gắn vào luồng chính trong repo (Cần ghi nhận rõ)

Trong `shield-and-defend-main/lib/screens/` và `web/` có các tệp chưa được nối vào `MainNavigation` hoặc đang ở trạng thái dở dang từ nhánh khác (`pubspec-thuuphuonggg_.yaml`):
1. `live_face_verification_screen.dart` + `web/live_face_landmarker.js` + `lib/services/live_face_bridge*.dart` + `lib/core/constants/live_face_config.dart`: Module MediaPipe Face Landmarker + Three.js 3D Point Cloud kiểm tra chất lượng khung hình trực tiếp trên trình duyệt; hiện không có đường dẫn mở từ `MainNavigation`.
2. `login_screen.dart` + `lib/services/auth_service.dart`: Màn hình đăng nhập Demo (`admin@defendshield.vn` / `demo1234`, nút SSO giả lập); hiện không được gọi trong `main.dart`.
3. `image_verification_screen.dart` + `lib/models/image_check_result.dart`: Tham chiếu tới `AuditStore.addImageCheck` và tham số `imageCheck`/`auditItem` của `VerificationResultScreen` nhưng các symbol này không tồn tại trong code hiện hành (không biên dịch được).
4. `attack_graph_screen.dart`: Tham chiếu tới `item.imageCheck` và `VerificationResultScreen(imageCheck: ..., auditItem: ...)` không tồn tại trong code hiện hành (không biên dịch được).
5. `lib/widgets/dashboard_charts.dart`: Chứa widget biểu đồ (`RiskTrendChart`, `VerdictDonutChart`, `RiskGauge`) chưa được màn hình nào sử dụng.

---

## 5. Xử lý phụ thuộc thiết bị khi chuyển sang Website

| Chức năng gốc (Android/Flutter) | Giải pháp Web tương đương | Ghi chú |
|---|---|---|
| `image_picker` (Thư viện ảnh / Camera) | `<input type="file">` + Kéo-thả ảnh + Modal Webcam (`navigator.mediaDevices.getUserMedia`) | Hoạt động trên desktop & mobile browser |
| `gal` (`Gal.putImage` lưu vào Photos/Gallery) | Tải tệp PNG trực tiếp xuống máy (`<a download>` / Blob URL) | Trình duyệt không cho ghi thẳng vào thư viện ảnh hệ thống |
| `camera` + `permission_handler` (quay video 5s + micro) | `MediaDevices.getUserMedia({ video, audio })` + `MediaRecorder` API; nếu không có camera/từ chối quyền hoặc thiếu hỗ trợ thì chuyển sang chế độ mô phỏng 5s | Phát hiện thiết bị camera ảo dựa trên label thiết bị (ví dụ OBS/Virtual) + kiểm tra ở backend/mock |
| `Platform.operatingSystem` (`deviceInfo`) | User-Agent / Platform metadata trên trình duyệt gửi qua proxy server | An toàn và chuẩn Web |
| `SharedPreferences` | `localStorage` phía trình duyệt (kết hợp cache ảnh trong phiên bằng Object URL / memory để không vượt quota `localStorage`) | Bảo toàn lịch sử Hash-chain và cấu hình API |
| Gọi trực tiếp `http://10.0.2.2:8000` từ client | Gọi qua API Route trên server Next.js (`/api/...`) để validate đầu vào, chống SSRF và không lộ secret/API key ra trình duyệt | Tuân thủ yêu cầu bảo mật phía máy chủ |
