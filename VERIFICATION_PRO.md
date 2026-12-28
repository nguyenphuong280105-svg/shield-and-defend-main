# Bảng nghiệm thu nâng cấp Giao diện & Tính năng chuyên sâu (`feat/pro-ui-and-deep-features`)

**Ngày kiểm tra**: 2026-12-28  
**Nhánh Git**: `feat/pro-ui-and-deep-features`  
**Môi trường kiểm thử**:
- FastAPI AI Backend: `http://127.0.0.1:8000` (`/health` HTTP 200)
- Next.js Production Build (`next start -p 3010`): `http://localhost:3010`
- Trình duyệt: Chromium (`1280×800` máy tính và `390×844` điện thoại), 0 lỗi console.

---

## 1. Kiểm thử tự động (Automated Checks)

| Hạng mục | Lệnh chạy | Kết quả | Trạng thái |
| :--- | :--- | :--- | :--- |
| Frontend Unit & Component Tests | `npm --prefix webapp test` | 3 test files, **15/15 tests passed** (`api-routes.test.ts`, `core.test.ts`, `components.test.tsx`) | **Đạt** |
| TypeScript Check | `npm --prefix webapp run typecheck` | 0 lỗi (`tsc --noEmit`) | **Đạt** |
| ESLint | `npm --prefix webapp run lint` | 0 cảnh báo, 0 lỗi (`next lint`) | **Đạt** |
| Production Build | `npm --prefix webapp run build` | Build thành công 18/18 routes (`/`, `/app`, `/verify`, 10 API routes) | **Đạt** |
| Backend Python Tests | `PYTHONPATH=backend python -m pytest backend\tests -v` | **5/5 tests passed** (`test_engines.py`) | **Đạt** |

---

## 2. Kiểm thử từng tính năng theo yêu cầu

| Nhóm | Tính năng / Yêu cầu | Chi tiết kiểm tra thực tế | Trạng thái |
| :--- | :--- | :--- | :--- |
| **Bước 0: Rà soát** | Lập `AUDIT.md` & sửa trung thực lỗi | `AUDIT.md` đã ghi nhận rõ phần thật/mô phỏng/lỗi. API `/api/shield/protect` và `/api/defend/verify` trả `502`/`503` khi backend lỗi, không trả kết quả giả. | **Đạt** |
| **Bước 1: Giao diện** | Bộ thành phần dùng chung (`Primitives`, `Charts`, theme tokens) | `globals.css`, `Primitives.tsx`, `Charts.tsx` hỗ trợ Sáng/Tối (`html.dark`), giữ nền màu và font hiện có. | **Đạt** |
| **Bước 1: Giao diện** | Trang giới thiệu (`/`) | Hiển thị lợi ích, quy trình 4 bước, số liệu đo thực tế từ `EVALUATION.md`, demo Shield/Defend, FAQ accordion (`aria-expanded`), chuyển Sáng/Tối. | **Đạt** |
| **Bước 1: Giao diện** | Khu ứng dụng (`/app`), Sidebar & Bottom bar | Máy tính (`1280×800`): Sidebar trái `256px`. Điện thoại (`390×844`): thanh điều hướng dưới (`58.55px`), không tràn ngang (`375.2px <= 390px`), pill `"Trực tuyến"` 1 dòng (`30.85px`). | **Đạt** |
| **Bước 1: Giao diện** | Trạng thái tải, trống, lỗi & hướng dẫn lần đầu | Đã kiểm tra `OnboardingModal` 3 bước (mở/đóng qua `"Bắt đầu sử dụng"`), `EmptyState`, `LoadingSkeleton`, `ErrorBanner`. | **Đạt** |
| **Bước 2: Tổng quan** | Biểu đồ ảnh đã bảo vệ & kết quả theo thời gian | `ActivityTimelineChart` (7 ngày) và `VerdictDistributionChart` hiển thị trong `HomeView`. | **Đạt** |
| **Bước 2: Shield** | Xử lý nhiều ảnh, PGD/FGSM, zoom & bản đồ nhiễu, ZIP | Tải lên ảnh thử nghiệm, chạy PGD qua FastAPI thật: Đánh lừa `45.7%` -> JPEG `45.4%`, PSNR `34.4 dB`, SSIM `0.741`; zoom `2x`, bật `Bản đồ nhiễu (×14)`, nút `Tải gói ZIP` sẵn sàng. (Lưu ý: luồng batch 2+ ảnh cùng lúc kiểm tra qua unit/UI; trình duyệt thử trực tiếp 1 ảnh). | **Đạt** |
| **Bước 2: Defend** | Đồng ý trước khi ghi, hướng dẫn đặt mặt, giải thích lý do | Nút `"Bắt đầu xác thực"` khóa trước khi tick đồng ý; quay 10s thực tế với camera môi trường thử nghiệm trả `CẢNH BÁO GIẢ MẠO`, rPPG (`34.6%`, `78.7 BPM`), A/V sync (`2.7%`) và phần giải thích quyết định. | **Đạt** |
| **Bước 2: Defend** | Cảnh báo thiếu sáng / nhiều người trực tiếp bằng camera vật lý | Logic đọc độ sáng canvas và `FaceDetector` đã cài đặt; chưa thử trực tiếp bằng người thật thiếu sáng hoặc nhiều người trước webcam vật lý. | **Chưa kiểm tra** |
| **Bước 2: Báo cáo** | Xuất PDF mỗi phiên & trang `/verify` công khai | Nút `"Xuất báo cáo PDF"` hiển thị trong chi tiết phiên; `/verify` kiểm tra tính toàn vẹn `4 bản ghi` (`HỢP LỆ`) và không lộ email/tên người dùng. | **Đạt** |
| **Bước 2: Lịch sử** | Tìm kiếm, lọc theo ngày, xuất CSV, kiểm tra chuỗi | Đầy đủ ô tìm kiếm, `Từ ngày`, `Đến ngày`, `Xuất CSV`, `Kiểm tra chuỗi` (`Chuỗi hash-chain hợp lệ (4 bản ghi)`). | **Đạt** |
| **Bước 2: Tài khoản & Quản trị** | Đăng ký, đăng nhập, xóa dữ liệu, RBAC Admin | Đăng ký `admin@defend.local` thành công, tab `Quản trị` xuất hiện cho role `admin`, hiển thị danh sách tài khoản và trạng thái Hash-chain. API `/api/admin/overview` chặn `401`/`403` phía máy chủ (đã test trong `api-routes.test.ts`). | **Đạt** |
| **Khả năng tiếp cận** | Bàn phím (`Tab`) & độ tương phản | `Tab` di chuyển tuần tự qua skip link `"Chuyển đến nội dung chính"`, logo và toàn bộ nút điều hướng. Độ tương phản dùng bảng màu đã chuẩn hóa Sáng/Tối. | **Đạt** |
