# Supabase — Defend & Shield backend (tuỳ chọn)

App Flutter vẫn chạy đầy đủ ở **Mock mode** khi chưa cấu hình Supabase.
Khi có Supabase, app dùng:

| Thành phần | Dùng cho |
|---|---|
| **Auth** | phiên người dùng (hỗ trợ anonymous sign-in) |
| **Postgres** | `audit_logs` (hash-chain), `shield_assets`, `verification_sessions` |
| **Storage** | bucket private `shield-images`, `ekyc-videos` |
| **RLS** | mỗi user chỉ đọc/ghi dữ liệu của chính mình |

> Supabase **không thay thế** service AI (FGSM / rPPG / A-V sync). Các tác vụ nặng
> vẫn chạy ở backend FastAPI; Supabase lo auth, lưu trữ, audit.

## 1. Tạo project trên Supabase Cloud

1. Vào <https://supabase.com/dashboard> → **New project**.
2. Lấy **Project URL** và **anon public key** tại
   *Project Settings → API*.
3. (Tuỳ chọn) Bật **Anonymous sign-ins** tại *Authentication → Providers → Anonymous* nếu dùng `SupabaseService.ensureSession()`.

## 2. Đẩy schema lên

Cần Node.js (đã có `npx`). Không cần Docker nếu dùng Supabase Cloud.

```bash
# trong thư mục gốc dự án
npx supabase init          # tạo supabase/config.toml (chỉ chạy 1 lần)
npx supabase login         # mở trình duyệt để lấy access token
npx supabase link --project-ref <project-ref>
npx supabase db push       # áp dụng supabase/migrations/*.sql
```

Hoặc mở **SQL Editor** trên dashboard và dán nội dung
`supabase/migrations/20261127000000_init.sql` → **Run**.

### Kiểm tra nhanh
- *Table Editor*: thấy `audit_logs`, `shield_assets`, `verification_sessions`.
- *Storage*: thấy bucket private `shield-images`, `ekyc-videos`.

## 3. Chạy app với Supabase

Chỉ truyền **anon key** (tuyệt đối không dùng `service_role` trong app):

```bash
flutter run \
  --dart-define=SUPABASE_URL=https://<project-ref>.supabase.co \
  --dart-define=SUPABASE_ANON_KEY=<anon-key>
```

PowerShell:

```powershell
flutter run `
  --dart-define=SUPABASE_URL=https://<project-ref>.supabase.co `
  --dart-define=SUPABASE_ANON_KEY=<anon-key>
```

Kết hợp với backend FastAPI:

```bash
flutter run \
  --dart-define=MOCK_API=false \
  --dart-define=API_BASE_URL=http://192.168.1.20:8000 \
  --dart-define=SUPABASE_URL=https://<project-ref>.supabase.co \
  --dart-define=SUPABASE_ANON_KEY=<anon-key>
```

Không truyền gì → app tự bỏ qua Supabase và chạy như cũ.

## 4. Dùng trong code

```dart
import 'services/supabase_service.dart';

final supabase = SupabaseService.instance;

if (supabase.isReady) {
  final userId = await supabase.ensureSession();

  final path = await supabase.uploadShieldImage(
    bytes: pngBytes,
    fileName: 'shield_${DateTime.now().millisecondsSinceEpoch}.png',
  );

  await supabase.appendAuditLog(
    kind: 'shield',
    status: 'protected',
    hashId: '0x...',
    payload: {'epsilon': 0.03, 'path': path},
  );
}
```

`append_audit_log` tự lấy `hash_id` gần nhất của user làm `prev_hash` và ghi
bản ghi mới, nên chuỗi hash được nối ở phía server.

## 5. Local development (cần Docker Desktop)

```bash
npx supabase start
npx supabase db reset      # áp dụng migrations + seed
npx supabase status        # xem URL + anon key local
```

Local mặc định: API `http://127.0.0.1:54321`, Studio `http://127.0.0.1:54323`.
Máy ảo Android truy cập host qua `http://10.0.2.2:54321` (cần cấu hình
`supabase/config.toml` cho phép network).

## 6. Bảo mật

- Chỉ ship **anon key**; `service_role` chỉ dùng trong server/Edge Function.
- Tất cả bucket đều **private**; app đọc bằng `createSignedUrl` thời hạn ngắn.
- RLS bật trên mọi bảng; policy chỉ cho `auth.uid() = user_id`.
- Không log ảnh/video/hash nhạy cảm ra console ở production.
- Hash-chain chỉ thực sự tamper-evident khi server kiểm soát việc ghi
  (`append_audit_log`); client không có quyền UPDATE/DELETE.

## 7. Sự cố thường gặp

| Lỗi | Cách xử lý |
|---|---|
| `Supabase is not configured` | Chưa truyền `SUPABASE_URL` / `SUPABASE_ANON_KEY`. |
| `new row violates row-level security` | Chưa đăng nhập (anonymous) hoặc ghi sai `user_id`. |
| Upload 403 | Đường dẫn phải bắt đầu bằng `<uid>/...` đúng như policy. |
| `relation does not exist` | Chưa chạy migration / `supabase db push`. |
| `supabase start` lỗi | Chưa cài Docker Desktop hoặc Docker chưa chạy. |