# Báo cáo kiểm tra độc lập (REVIEW.md)

**Ngày kiểm tra**: 2026-12-28  
**Nhánh Git**: `feat/pro-ui-and-deep-features`  
**Phương pháp**: Tự chạy build/lint/test, rà soát mã nguồn & lịch sử git, và gửi yêu cầu thăm dò trực tiếp tới máy chủ chạy thật (`http://localhost:3010` và `http://127.0.0.1:8000`).

---

## 1. Kết quả chạy kiểm tra nền tảng
- `npm --prefix webapp test`: **15/15** tests đạt (`api-routes.test.ts`, `core.test.ts`, `components.test.tsx`).
- `npm --prefix webapp run typecheck`: **Đạt** (0 lỗi).
- `npm --prefix webapp run lint`: **Đạt** (0 lỗi, 0 cảnh báo).
- `PYTHONPATH=backend python -m pytest backend\tests -v`: **5/5** tests đạt.

---

## 2. Kết quả rà soát kết quả giả, fallback và khoá bí mật
- **Kết quả giả / fallback mock**: Không phát hiện `Math.random()` tạo điểm số giả, không có dữ liệu mẫu tự chèn, và không tự chuyển sang mock khi backend AI lỗi. Khi tắt hoặc trỏ sai URL máy chủ AI (`127.0.0.1:8999`), `/api/shield/protect` và `/api/defend/verify` trả HTTP `503` kèm thông báo `"Không xử lý được"` / `"Không xác thực được"`. Chế độ mô phỏng chỉ chạy khi người dùng chủ động bật và luôn gắn nhãn `MÔ PHỎNG` (`evasionScore: null`, `ssim: null`).
- **Khoá bí mật trong mã & lịch sử git**: Không phát hiện API key, private key hay mật khẩu cứng trong mã nguồn hiện tại và lịch sử git. `AUTH_SESSION_SECRET` dùng biến môi trường hoặc tự sinh ngẫu nhiên vào `.data/auth-secret.key` (nằm trong `.gitignore`).
- **Chống sửa nhật ký hash-chain**: `POST / PUT / PATCH / DELETE /api/audit` đều trả HTTP `403`. `GET /api/audit/verify` xác thực chuỗi SHA-256 từ genesis hash.

---

## 3. Danh sách lỗi phát hiện

### Lỗi #1 — Thiếu xác thực và cô lập dữ liệu trên `GET /api/audit` (IDOR)
- **Mức độ**: **Nghiêm trọng**
- **File liên quan**:
  - `webapp/src/app/api/audit/route.ts`
  - `webapp/src/lib/server-audit.ts`
  - `webapp/src/app/api/shield/protect/route.ts`
  - `webapp/src/app/api/defend/verify/route.ts`
- **Cách tái hiện**:
  1. Gửi `GET http://localhost:3010/api/audit` không kèm cookie đăng nhập.
  2. Máy chủ trả về HTTP `200` kèm toàn bộ bản ghi lịch sử (`title`, `subtitle`, kết quả `verification`/`shield`, `hashId`) của mọi người dùng khác.
  3. Tương tự, khi đăng nhập bằng tài khoản User B (`role: "user"`), User B vẫn xem được toàn bộ lịch sử của Admin/User A.

### Lỗi #2 — Thiếu xác thực trên `DELETE /api/privacy/data`
- **Mức độ**: **Nghiêm trọng**
- **File liên quan**:
  - `webapp/src/app/api/privacy/data/route.ts`
- **Cách tái hiện**:
  1. Gửi `DELETE http://localhost:3010/api/privacy/data` không kèm cookie đăng nhập.
  2. Máy chủ trả về HTTP `200` (`{"ok":true,"deletedFiles":0,...}`) và cho phép người lạ xóa dữ liệu tạm trên máy chủ.

### Lỗi #3 — `POST /api/defend/verify` không kiểm tra magic bytes của tệp video
- **Mức độ**: **Trung bình**
- **File liên quan**:
  - `webapp/src/app/api/defend/verify/route.ts`
  - `webapp/src/lib/validation.ts`
- **Cách tái hiện**:
  1. Gửi `POST http://localhost:3010/api/defend/verify` với tệp văn bản (`b"not a real mp4 video at all"`) nhưng giả mạo `Content-Type: video/mp4`.
  2. Next.js chỉ kiểm tra `videoEntry.type`, không kiểm tra chữ ký nhị phân (WebM/MP4), nên vẫn chuyển tiếp sang FastAPI, ghi 1 bản ghi `INCONCLUSIVE` vào hash-chain và trả HTTP `200` thay vì từ chối `415`.

### Lỗi #4 — Quản trị viên có thể tự hạ quyền chính mình (`PATCH /api/admin/overview`)
- **Mức độ**: **Trung bình**
- **File liên quan**:
  - `webapp/src/app/api/admin/overview/route.ts`
- **Cách tái hiện**:
  1. Đăng nhập bằng tài khoản Admin duy nhất.
  2. Gửi `PATCH /api/admin/overview` với `{ "userId": "<id_chinh_minh>", "role": "user" }`.
  3. Máy chủ chấp nhận, khiến hệ thống không còn tài khoản Admin nào.

### Lỗi #5 — Rate limiter dễ bị qua mặt bằng giả mạo header `X-Forwarded-For`
- **Mức độ**: **Nhẹ**
- **File liên quan**:
  - `webapp/src/lib/rate-limit.ts`
- **Cách tái hiện**:
  1. Gửi nhiều request liên tiếp tới `/api/shield/protect` hoặc `/api/auth/login` với header `X-Forwarded-For` đổi giá trị mỗi lần (`1.1.1.1`, `1.1.1.2`, ...).
  2. Hàm `getClientIp()` luôn tin giá trị đầu tiên của `x-forwarded-for`, tạo bucket mới và bỏ qua giới hạn tần suất khi chạy trực tiếp không qua reverse proxy tin cậy.

---

## 4. Phần chưa kiểm tra được
- **Camera vật lý trong điều kiện thiếu sáng / nhiều khuôn mặt cùng lúc**: Mới kiểm tra qua logic mã nguồn (`DefendEkycView.tsx`) và luồng từ chối quyền camera; chưa kiểm thử trực tiếp với người thật trước webcam vật lý ở điều kiện thiếu sáng hoặc có 2 người.
- **Độ tương phản màu sắc bằng công cụ đo tự động (axe/Lighthouse)**: Đã kiểm tra trực quan giao diện Sáng/Tối trên desktop và mobile; chưa chạy bộ audit axe tự động.

---

## 5. Khắc phục và kiểm tra lại sau khi sửa
Mỗi lỗi đã được sửa theo thứ tự mức độ nghiêm trọng trước, kèm unit test tái hiện và kiểm tra lại trên bản build production:

| Lỗi | Commit sửa | Kiểm tra lại |
| :--- | :--- | :--- |
| **#1 (Nghiêm trọng)** — `GET /api/audit` thiếu xác thực & IDOR | `f89d81d` | `GET /api/audit` chưa đăng nhập trả `401`; User B không xem được dữ liệu của Admin/User A; `store.tsx` tự xóa `items` khi `401` hoặc đăng xuất. |
| **#2 (Nghiêm trọng)** — `DELETE /api/privacy/data` thiếu xác thực | `6873bf4` | `DELETE /api/privacy/data` chưa đăng nhập trả `401`; có cookie hợp lệ trả `200`. |
| **#3 (Trung bình)** — `POST /api/defend/verify` thiếu kiểm tra magic bytes video | `3f1582a` | Tệp văn bản giả `video/mp4` bị chặn bằng `415` (`Tệp video không hợp lệ (sai chữ ký nhị phân WebM/MP4).`) trước khi gửi sang FastAPI. |
| **#4 (Trung bình)** — Admin tự hạ quyền chính mình | `4226bdb` | `PATCH /api/admin/overview` tự hạ quyền chính mình trả `400`. |
| **#5 (Nhẹ)** — Rate limit tin `X-Forwarded-For` | `5e31196` | Bỏ qua `X-Forwarded-For` / `X-Real-IP` trừ khi `TRUST_PROXY=true`. |

**Kết quả chạy lại sau cùng**:
- `npm --prefix webapp test`: **16/16** tests đạt (3 test files).
- `npm --prefix webapp run typecheck`: **0 lỗi**.
- `npm --prefix webapp run lint`: **0 lỗi, 0 cảnh báo**.
- `npm --prefix webapp run build`: **Thành công** (18/18 routes).
- `PYTHONPATH=backend python -m pytest backend\tests -v`: **5/5** tests đạt.
