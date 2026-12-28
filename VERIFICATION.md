# VERIFICATION.md — Bảng nghiệm thu chức năng theo `FEATURES.md`

Kiểm tra thực tế trên bản production build (`npm --prefix webapp run build` + `npm --prefix webapp run start -p 3010`) ở cả kích thước **Desktop (`1280×800`)** và **Mobile (`390×844`)**, kết hợp bộ test tự động (`vitest`, `tsc --noEmit`, `next lint`).

| Mã | Nhóm chức năng | Kết quả | Chi tiết kiểm tra thực tế |
|---|---|---|---|
| **F1.1** | Header & Trạng thái kết nối backend | **Đạt** | Pill `Mô phỏng` hiển thị đúng; cấu hình & ping `/api/health` hoạt động (Vitest + trình duyệt Desktop & Mobile). |
| **F1.2** | Modal cấu hình máy chủ FastAPI | **Đạt** | Mở modal từ pill/nút cài đặt, bật/tắt `Chế độ mô phỏng`, nhập `invalid-url` báo lỗi inline `"URL không hợp lệ. Ví dụ: http://192.168.1.20:8000"`, nhấn `Escape` đóng modal, lưu cấu hình hiện toast `"Đã cập nhật cấu hình kết nối."`. |
| **F1.3** | Hero Card ("Hệ thống đang bảo vệ") | **Đạt** | Hiển thị đúng `Ảnh đã bảo vệ = 2`, `Phiên eKYC = 2`, `Lần cuối = Hợp lệ`, footer tóm tắt rPPG + thời gian; bấm card điều hướng sang Lịch sử. |
| **F1.4** | Hành động nhanh | **Đạt** | 2 card `Bảo vệ ảnh` (Shield) và `Xác thực danh tính` (eKYC · Defend) hiển thị và điều hướng đúng tab. |
| **F1.5** | Hoạt động gần đây | **Đạt** | Hiển thị tối đa 3 bản ghi mới nhất từ `AuditStore`, nút `Xem tất cả` và trạng thái rỗng khi xóa lịch sử. |
| **F2.1** | Shield — Chọn ảnh chân dung | **Đạt** | Chọn/upload file PNG (`test-portrait.png`) hiển thị preview kèm badge `ẢNH GỐC` và nút `Đổi ảnh`; nút `Chụp ảnh` dùng webcam (`getUserMedia`). |
| **F2.2** | Shield — Điều chỉnh mức nhiễu ($\varepsilon$) | **Đạt** | Slider + 3 nút chọn nhanh `Thấp (0.01)`, `Trung bình (0.03 - Khuyến nghị)`, `Cao (0.05 - Chống AI mạnh)` cập nhật đúng giá trị và nhãn. |
| **F2.3** | Shield — Kích hoạt & Xử lý FGSM | **Đạt** | Nút bị khóa + cảnh báo khi chưa chọn ảnh; khi bấm `Kích hoạt Shield` gọi `POST /api/shield/protect`, xử lý nhiễu FGSM phía server, lưu vào `AuditStore`. |
| **F2.4** | Shield — Kết quả so sánh & Lưu ảnh | **Đạt** | Hiển thị `BeforeAfterSlider` (kéo & điều khiển bàn phím `ArrowRight` `50 -> 54`), `Chống AI 94.8%`, `PSNR 39.4 dB`, `Epsilon 0.03`, `HashIdCard` + nút sao chép hiện toast, nút `Lưu ảnh an toàn về máy`. |
| **F3.1** | Defend eKYC — Mã thử thách | **Đạt** | Sinh mã 4–6 chữ số, nút `Tạo mã mới` đổi mã mới (`1 0 1 5` → `6 2 1 8 9 5`). |
| **F3.2** | Defend eKYC — Khung ngắm Oval Scanner | **Đạt** | Hiển thị khung tròn quét với trạng thái, tiến trình và fallback mô phỏng khi trình duyệt không có camera. |
| **F3.3** | Defend eKYC — Telemetry pills | **Đạt** | Hiển thị đủ 3 pill `rPPG`, `Đồng bộ A/V`, `Camera` theo trạng thái phiên. |
| **F3.4** | Defend eKYC — Quy trình quay & phân tích 5s | **Đạt** | Tự động fallback sang mô phỏng 5s trong headless browser không có camera vật lý, gọi `POST /api/defend/verify`, lưu `AuditStore` và mở màn hình kết quả. |
| **F3.5** | Defend eKYC — Thẻ hướng dẫn | **Đạt** | Hiển thị đầy đủ 3 điều kiện xác thực và lưu ý quyền riêng tư. |
| **F4.1** | Kết quả phân tích eKYC | **Đạt** | Hiển thị banner `XÁC THỰC HỢP LỆ`, con dấu `SealStamp('ĐÃ XÁC THỰC')`, mã thử thách, điểm rPPG (`92.3%`, `79 BPM`), Đồng bộ A/V (`94.4%`), `Camera gốc`, `HashIdCard`, nút `Hoàn tất`. |
| **F4.2** | Kết quả phân tích Shield (từ Lịch sử) | **Đạt** | Mở từ bản ghi Shield trong Lịch sử hiển thị `ẢNH ĐÃ ĐƯỢC BẢO VỆ`, con dấu `SealStamp('ĐÃ NIÊM PHONG')`, `PSNR`, `Epsilon`, `Chống AI`, nút `Quay lại`. |
| **F5.1** | Audit Log — Header & Xóa lịch sử | **Đạt** | Hộp thoại xác nhận `Xóa lịch sử kiểm toán?`, xóa toàn bộ bản ghi, khóa nút thùng rác và hiển thị trạng thái rỗng `Chưa có bản ghi nào`. |
| **F5.2** | Audit Log — Card Dấu vết kiểm toán | **Đạt** | Cập nhật đúng tổng bản ghi (`6` sau khi chạy Shield + eKYC, `0` sau khi xóa) và `Hash mới nhất`. |
| **F5.3** | Audit Log — Bộ lọc | **Đạt** | Lọc `Tất cả (6)`, `Danh tính (3)`, `Bảo vệ ảnh (3)` chính xác. |
| **F5.4** | Audit Log — Danh sách & Chi tiết | **Đạt** | Click bản ghi mở `VerificationResultView`. |
| **F5.5** | Audit Log — Lưu trữ bền vững & Dữ liệu mẫu | **Đạt** | Khởi tạo 4 bản ghi mẫu ban đầu, lưu qua `localStorage` (`audit_log_v1`). |
| **F6** | Responsive, Bàn phím & Tương phản | **Đạt** | Tested tại `1280×800` (top nav) và `390×844` (bottom nav 4 tab, không tràn ngang); thao tác bàn phím `Tab`, `Enter`, `Escape`, `ArrowLeft`/`ArrowRight` hoạt động đúng; không có console error. |
| **F7** | Chụp webcam thực tế & nối FastAPI thực | **Chưa kiểm tra được** | Chưa kiểm tra camera vật lý thật và backend FastAPI thật do môi trường headless không có webcam/micro phần cứng và chưa chạy FastAPI server riêng (đã kiểm tra đầy đủ nhánh API route fallback/validation qua Vitest). |
