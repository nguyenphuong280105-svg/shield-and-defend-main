# AUDIT.md — Khảo sát hiện trạng Website Defend & Shield (Bước 0)

> Ngày rà soát: 28/12/2026  
> Nhánh nền tảng: `feat/real-ai-upgrade` → nhánh phát triển: `feat/pro-ui-and-deep-features`  
> Máy chủ kiểm tra trực tiếp: Next.js (`http://localhost:3010`) + FastAPI (`http://127.0.0.1:8000`)

---

## 1. Phân loại trạng thái chức năng hiện có

| Phân hệ / Chức năng | Trạng thái | File nguồn chính | Ghi chú rà soát |
|---|---|---|---|
| **Ping & Cấu hình kết nối FastAPI** (`/api/health`) | **Thật** | `webapp/src/app/api/health/route.ts`, `BackendConfigModal.tsx` | Đã kiểm tra thực tế với FastAPI đang chạy (`{"status":"ok"}`). |
| **Shield — Tạo nhiễu FGSM / PGD & Đánh giá chéo** | **Thật (khi nối FastAPI) / Mô phỏng (khi bật mockMode)** | `backend/app/shield_engine.py`, `webapp/src/app/api/shield/protect/route.ts`, `ShieldView.tsx` | Đã chạy `InceptionResnetV1 (VGGFace2)` + kiểm chứng `CASIA-WebFace`, đo PSNR/SSIM & nén JPEG Q=85. Khi `mockMode=true` gắn nhãn `MÔ PHỎNG` và trả `evasionScore: null`. Khi backend lỗi trả `503`/`502`, không trả kết quả giả. |
| **Defend eKYC — rPPG (POS/CHROM) & Đồng bộ A/V** | **Thật (khi nối FastAPI) / Mô phỏng (trả `INCONCLUSIVE`)** | `backend/app/defend_engine.py`, `webapp/src/app/api/defend/verify/route.ts`, `DefendEkycView.tsx` | Ghi 10–30s WebM/MP4, xin đồng ý (consent) trước khi mở camera. Khi backend lỗi trả `503` + `UNVERIFIED` ("Không xác thực được"). |
| **Nhật ký kiểm toán Hash-chain** | **Thật (Server-only)** | `webapp/src/lib/server-audit.ts`, `webapp/src/app/api/audit/route.ts`, `webapp/src/app/api/audit/verify/route.ts` | Chỉ máy chủ được ghi, trình duyệt bị chặn `POST/PUT/PATCH/DELETE` (`403`), kiểm tra chuỗi thực tế trả `{"valid":true,"totalEntries":2}`. |
| **Trang giới thiệu (Landing Page)** | **Chưa có** | — | Hiện `/` vào thẳng giao diện ứng dụng, chưa có trang giới thiệu lợi ích, cách hoạt động, demo, FAQ. |
| **Layout Sidebar Desktop & Dark Mode** | **Chưa có** | `webapp/src/components/layout/AppShell.tsx` | Hiện dùng top navbar trên Desktop, chưa có thanh bên (sidebar), chưa có chế độ Sáng/Tối và hướng dẫn lần đầu. |
| **Biểu đồ Tổng quan theo thời gian** | **Chưa có** | `webapp/src/components/home/HomeView.tsx` | Mới có 3 số liệu đếm tổng, chưa có biểu đồ số ảnh đã bảo vệ và kết quả xác thực theo thời gian. |
| **Shield nâng cao (Batch, Zoom, Bản đồ nhiễu, ZIP)** | **Chưa có** | `webapp/src/components/shield/ShieldView.tsx` | Mới xử lý 1 ảnh/lần, chưa có phóng to, bản đồ nhiễu, tải ZIP. |
| **Defend cảnh báo trực tiếp (Thiếu sáng / Nhiều người)** | **Chưa có** | `webapp/src/components/defend/DefendEkycView.tsx` | Chưa có phân tích độ sáng & số khuôn mặt theo thời gian thực trên trình duyệt trước khi ghi hình. |
| **Báo cáo PDF & Trang kiểm tra tính toàn vẹn công khai** | **Chưa có** | — | Chưa có nút xuất PDF cho từng phiên và chưa có trang `/verify` công khai kiểm tra mã hash không lộ dữ liệu cá nhân. |
| **Lịch sử tìm kiếm, lọc ngày, xuất CSV** | **Chưa có** | `webapp/src/components/audit/AuditLogView.tsx` | Mới có lọc theo loại (`Tất cả` / `Danh tính` / `Bảo vệ ảnh`). |
| **Tài khoản & Trang quản trị phân quyền (RBAC)** | **Chưa có** | — | Chưa có đăng ký, đăng nhập, phân quyền `admin`/`user`, trang quản trị. |

---

## 2. Kết luận Bước 0
- Các cơ chế trung thực (không trả kết quả giả khi lỗi, gắn nhãn mô phỏng, hash-chain chỉ ghi từ máy chủ) **đã hoạt động đúng** trên nhánh hiện tại.
- Tiến hành **Bước 1** (Bộ thành phần dùng chung, Trang giới thiệu, Sidebar Desktop + Bottom Bar Mobile, Sáng/Tối, Hướng dẫn lần đầu) và **Bước 2** (Toàn bộ tính năng chuyên sâu).
