# ARCHITECTURE.md — Kiến trúc hệ thống & Vận hành Defend & Shield

## 1. Sơ đồ kiến trúc tổng thể

```mermaid
flowchart LR
    U["Trình duyệt (Khách / Admin)"] -->|"HTTPS / Cookie ds_session"| W["Next.js 15 App & API Routes (:3010)"]
    W -->|"SQLite WAL Transactions (node:sqlite)"| DB[("defend_shield.db")]
    W -->|"Internal HTTP (no raw media retained)"| AI["FastAPI AI Backend (:8000)"]
    AI -->|"Shield: MTCNN + FaceNet FGSM/PGD"| S["VGGFace2 / CASIA-WebFace"]
    AI -->|"Defend: 6-Layer eKYC"| D["Quality + MiniFASNetV2 Multi-Scale + Challenge + FaceNet ID + rPPG/Lip-Sync"]
    DB -.->|"Optional profile: multi-instance"| PG[("PostgreSQL 16 (docker-compose)")]
```

## 2. Luồng dữ liệu & Bảo mật chính

1. **Xác thực & phân quyền (RBAC)**:
   - Đăng ký (`POST /api/auth/register`) luôn tạo tài khoản `user` (khách). Admin đầu tiên tạo qua CLI trên máy chủ (`webapp/scripts/create-admin.mjs`).
   - Cookie phiên `ds_session` ký bằng HMAC-SHA256 dùng biến môi trường `AUTH_SESSION_SECRET` (`HttpOnly`, `SameSite=Lax`).
   - Mọi API quản trị (`/api/admin/overview`, `/api/admin/reviews`, `/api/admin/actions`, `/api/admin/alerts`) đều gọi `requireAdmin`: trả `401` nếu chưa đăng nhập, `403` nếu không phải `admin`.
   - Admin **không bao giờ** nhận được ảnh, video hay dữ liệu khuôn mặt của khách — chỉ thấy mã băm, thống kê ẩn danh và trạng thái từng lớp.

2. **Lưu trữ ACID đồng thời (SQLite WAL — tự động di chuyển từ JSON)**:
   - Sử dụng `node:sqlite` (`DatabaseSync`, tích hợp sẵn trong Node.js `v24`, không cần dịch vụ trả phí) tại `<AUDIT_DATA_DIR>/defend_shield.db`.
   - Bật `PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;`.
   - Mọi thao tác ghi hash-chain (`audit_chain`, `admin_actions`) và đếm rủi ro (`risk_events`, `risk_alerts`, `risk_cooldowns`) chạy trong transaction `BEGIN IMMEDIATE ... COMMIT` để chống tranh chấp (race condition) khi nhiều người dùng ghi đồng thời.
   - Lần khởi động đầu tiên sẽ tự động di chuyển idempotent toàn bộ dữ liệu cũ từ `users.json`, `audit-chain.json`, `admin-reviews.json`, `admin-actions.json`, `risk-state.json` (giữ nguyên file JSON gốc làm bản sao lưu).

3. **Phản ứng tự động nội bộ & giảm khoá oan trên mạng NAT/4G**:
   - Đã đăng nhập: đếm theo tài khoản `user:<id>` — ngưỡng **`3 lần / 10 phút`**, tạm khoá xác thực eKYC **`15 phút`** (tăng gấp đôi khi tái phạm, tối đa 24 giờ, **không khoá vĩnh viễn**).
   - Chưa đăng nhập (shared NAT / Wi-Fi công ty / 4G): khoá theo tổ hợp băm **`ip:<masked>:<sha256(ip+UA)>`** (vẫn chỉ hiển thị IP rút gọn trong trang admin) và nâng trần lên **`10 lần / 10 phút`** để tránh một người vi phạm làm khoá oan cả văn phòng/mạng di động.
   - Khi trả kết quả `FAKE` cho khách: ẩn toàn bộ ngưỡng, số lần, loại giả mạo và chi tiết từng lớp.
   - Toàn bộ phản ứng chỉ diễn ra nội bộ; **không gọi ra ngoài**.

4. **Giới hạn tần suất (Rate Limiting)**:
   - Đã áp dụng cho toàn bộ API công khai và nghiệp vụ: `/api/auth/*`, `/api/shield/protect`, `/api/defend/verify`, `/api/defend/challenge`, `/api/audit`, `/api/audit/verify`, `/api/health`.

## 3. Log có cấu trúc & Theo dõi tình trạng hệ thống

- **Web App (`webapp/src/lib/logger.ts`)**: xuất log JSON một dòng (`ts`, `level`, `event`, ...) và tự động che các trường nhạy cảm (`password`, `passwordHash`, `token`, `secret`, `authorization`, `cookie`).
- **Endpoint theo dõi**:
  - Web App: `GET /api/health`
  - FastAPI AI: `GET /health` (trả `status`, `dev_log_enabled`)
  - Admin tổng hợp: `GET /api/admin/overview` (ping trực tiếp FastAPI kèm độ trễ `ms`, thống kê thời gian xử lý eKYC/Shield, bảng lỗi gần đây).

## 4. Rà soát khoá bí mật & lỗ hổng thư viện

- **Rà lịch sử git**: không phát hiện khoá bí mật, file `.env`, `auth-secret.key`, `users.json` hay `audit-chain.json` nào bị commit vào git.
- **Biến môi trường**: xem [`.env.example`](file:///c:/Users/nguye/OneDrive/Desktop/shield-and-defend-main/.env.example). Không đặt giá trị thật trong kho mã.
- **Kết quả `npm --prefix webapp audit --omit=dev` (29/12/2026)**:
  - `postcss <=8.5.22` (phụ thuộc nội bộ của `next@15`): mức `high` — bản vá yêu cầu nâng cấp phá vỡ lên `next@16.5.3`.
  - `zod <4.6.6`: mức `high` — liên quan tiêu thụ bộ nhớ khi validate collection quá lớn; bản vá yêu cầu nâng cấp phá vỡ lên `zod@4.6.7`. Đã giảm thiểu tại API bằng giới hạn `.max(...)` và giới hạn kích thước byte request/file.
  - Khuyến nghị khi lên production: lên kế hoạch nâng cấp riêng `next@16` và `zod@4` trên nhánh riêng có kiểm thử hồi quy đầy đủ.

## 5. Hướng dẫn vận hành & sao lưu

- **Khởi chạy bằng Docker Compose**:
  ```bash
  cp .env.example .env
  # Sửa AUTH_SESSION_SECRET bằng chuỗi ngẫu nhiên 32+ bytes
  docker compose up -d --build
  ```
- **Sao lưu dữ liệu SQLite WAL an toàn**:
  - Sao lưu định kỳ file `/data/defend_shield.db` (hoặc dùng `sqlite3 .backup` khi đang chạy).
  - Tuyệt đối không xoá/sửa trực tiếp bảng `audit_chain` hoặc `admin_actions`; kiểm tra định kỳ qua `GET /api/audit/verify`.
- **Giới hạn khi mở rộng nhiều bản sao (multi-replica)**:
  - SQLite WAL phù hợp tốt cho **1 máy chủ ứng dụng** với nhiều request đồng thời.
  - Nếu chạy nhiều replica Web App trên nhiều node, cần chuyển sang dịch vụ `postgres` trong `docker-compose.yml` (`--profile postgres`) hoặc managed PostgreSQL.
