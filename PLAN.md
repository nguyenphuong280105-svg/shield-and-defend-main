# PLAN.md — Kế hoạch chuyển đổi thành Website chuyên nghiệp

## 1. Lựa chọn công nghệ & Lý do

- **Hiện trạng app gốc**: Dự án gốc trong `shield-and-defend-main/` là ứng dụng **Android/Flutter** (`lib/`, `android/`, `ios/`), không phải website thuần web, và máy hiện tại cũng chưa cài đặt Flutter SDK.
- **Công nghệ được chọn**: **Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS** đặt trong thư mục `webapp/` (giữ nguyên toàn bộ mã nguồn Flutter gốc ở `shield-and-defend-main/`).
- **Lý do lựa chọn**:
  1. **Phổ biến, chuẩn công nghiệp**: React + TypeScript + Next.js có hệ sinh thái mạnh, dễ bảo trì, tối ưu tải trang, font và SEO/metadata.
  2. **Có lớp máy chủ tích hợp (Route Handlers)**: Cho phép xử lý/proxy API (`/api/health`, `/api/shield/protect`, `/api/defend/verify`), kiểm tra dữ liệu đầu vào ở máy chủ, tránh SSRF và không để lộ API key hay cấu hình nhạy cảm ra trình duyệt.
  3. **Hỗ trợ đầy đủ media trình duyệt**: Dễ tích hợp File API, Drag & Drop, HTML5 Canvas, `MediaDevices.getUserMedia`, `MediaRecorder` để thay thế tương đương `image_picker`, `camera`, `gal`, `permission_handler`.
  4. **Dễ kiểm thử tự động**: Tích hợp gọn với Vitest, Testing Library, ESLint và TypeScript strict.

---

## 2. Cấu trúc thư mục dự kiến (`webapp/`)

```text
webapp/
├── src/
│   ├── app/
│   │   ├── layout.tsx               # Font Be Vietnam Pro + Roboto Mono, metadata, Skip link
│   │   ├── page.tsx                 # Shell điều hướng chính (4 tab + URL hash/tab sync)
│   │   ├── globals.css              # Design tokens "Ấn tín số" & utility styles
│   │   └── api/
│   │       ├── health/route.ts      # GET/POST kiểm tra kết nối FastAPI (/docs)
│   │       ├── shield/protect/route.ts  # POST bảo vệ ảnh FGSM (validate + proxy/mock)
│   │       └── defend/verify/route.ts   # POST xác thực eKYC (validate + proxy/mock)
│   ├── components/
│   │   ├── layout/AppShell.tsx      # Top navbar (desktop/tablet) + Bottom tab bar (mobile)
│   │   ├── home/
│   │   │   ├── HomeView.tsx         # Tổng quan: Hero Card, Quick Actions, Recent Activity
│   │   │   └── BackendConfigModal.tsx # Modal cấu hình Base URL & Chế độ mô phỏng
│   │   ├── shield/
│   │   │   ├── ShieldView.tsx       # Quy trình 3 bước Shield + kết quả + tải ảnh
│   │   │   └── BeforeAfterSlider.tsx # Thanh trượt so sánh chuột/chạm/bàn phím
│   │   ├── defend/
│   │   │   ├── DefendEkycView.tsx   # Mã thử thách, Camera/MediaRecorder 5s, telemetry
│   │   │   ├── ScannerOverlay.tsx   # Vòng quét oval SVG/Canvas theo 4 phase
│   │   │   └── VerificationResultView.tsx # Chi tiết kết quả eKYC & Shield + SealStamp
│   │   ├── audit/
│   │   │   └── AuditLogView.tsx     # Dấu vết kiểm toán, bộ lọc, danh sách & xóa lịch sử
│   │   └── ui/                      # StatusBadge, HashIdCard, ScoreBar, SealStamp, Modal
│   ├── lib/
│   │   ├── types.ts                 # ShieldResult, VerificationResult, AuditLogItem, ApiConfig
│   │   ├── formatters.ts            # truncateHash, formatPercent, formatRelativeTime, v.v.
│   │   ├── challenge.ts             # Sinh mã thử thách 4–6 chữ số + randomHex
│   │   ├── perturbation.ts          # Thuật toán nhiễu FGSM-like trên server (sharp/pngjs)
│   │   ├── validation.ts            # Kiểm tra đầu vào phía máy chủ & URL hợp lệ
│   │   └── store.tsx                # Context/Store đồng bộ localStorage (audit_log_v1, config)
│   └── __tests__/                   # Unit & integration tests (Vitest)
├── package.json
├── tsconfig.json
└── vitest.config.ts
```

---

## 3. Ánh xạ yêu cầu chất lượng & bảo mật

1. **Giữ đúng toàn bộ chức năng trong `FEATURES.md`**:
   - F1: Tổng quan, ping 25s, modal cấu hình FastAPI/Mock, Hero stats, Hành động nhanh, 3 hoạt động gần đây.
   - F2: Shield 3 bước (Chọn ảnh từ máy hoặc chụp webcam, Slider & preset `ε` `0.01..0.05`, Xử lý FGSM, Before/After slider, chỉ số `Chống AI`/`PSNR`/`Epsilon`, `HashIdCard`, tải ảnh PNG về máy).
   - F3: Defend eKYC (Mã thử thách 4–6 số + làm mới, khung oval scanner 5 giây với webcam+mic thực hoặc fallback mô phỏng, telemetry pills, xử lý & mở chi tiết).
   - F4: VerificationResultView cho cả eKYC (`rPPG` + BPM, `A/V Sync`, `Camera gốc/ảo`, `SealStamp('ĐÃ XÁC THỰC')`) và Shield (`SealStamp('ĐÃ NIÊM PHONG')`, ảnh bảo vệ, `PSNR`/`ε`/`Chống AI`).
   - F5: AuditLog (Dấu vết kiểm toán, tổng bản ghi, hash mới nhất, lọc `Tất cả`/`Danh tính`/`Bảo vệ ảnh`, xem chi tiết, xóa toàn bộ có xác nhận, tối đa 100 bản ghi + 4 bản ghi mẫu ban đầu).
2. **Thiết kế Responsive & Trải nghiệm Web chuyên nghiệp**:
   - Giữ bảng màu "Ấn tín số" có độ tương phản cao (`>= 4.5:1`), hỗ trợ đầy đủ **Mobile (390px)**, **Tablet (768px)**, **Desktop (1280px+)**.
   - Có đủ trạng thái **đang tải (loading/skeleton/spinner)**, **trống (empty)**, **lỗi (error banner + retry)**, **thành công (toast/banner/result)**.
   - Điều hướng và thao tác được hoàn toàn bằng **bàn phím** (Tab, Enter, Space, Escape đóng modal, phím mũi tên trái/phải cho `BeforeAfterSlider`).
3. **Bảo mật**:
   - Không lưu API key hay mật khẩu ở mã trình duyệt. Hỗ trợ cấu hình `FASTAPI_BASE_URL` phía server qua biến môi trường; nếu người dùng nhập URL backend trong modal cài đặt, server route kiểm tra URL hợp lệ (`http/https`, chặn ký tự/cấu trúc sai, timeout giới hạn).
   - Kiểm tra kích thước, MIME type, phạm vi `epsilon` (`0.01..0.05`), định dạng `challenge_code` (`4–6` chữ số) ở cả server API route lẫn client.

---

## 4. Kế hoạch nhánh Git & Kiểm thử

- Khởi tạo git repo tại thư mục gốc, commit mã gốc + `FEATURES.md` + `PLAN.md` lên nhánh `main`.
- Tạo nhánh mới `feat/web-platform`, commit từng phần rõ ràng:
  1. `chore: scaffold Next.js TypeScript Tailwind web app`
  2. `feat(api): add validated server routes and FGSM perturbation engine`
  3. `feat(home): add responsive shell, Home dashboard, and API config modal`
  4. `feat(shield): add Shield 3-step image protection and before-after comparison`
  5. `feat(defend): add Defend eKYC scanner, camera/fallback flow, and result view`
  6. `feat(audit): add Audit Log screen with filters and persistence`
  7. `test: add unit/component tests and verify build, lint, and browser flows`
- Nghiệm thu cuối: chạy `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, sau đó chạy server thực tế và mở trình duyệt kiểm tra từng mục trong `FEATURES.md` ở cả kích thước điện thoại và máy tính.
