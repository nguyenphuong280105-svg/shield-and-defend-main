import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const forgotSchema = z.object({
  email: z.string().trim().email("Email không hợp lệ."),
});

export async function POST(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const rl = checkRateLimit(`auth-forgot:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Quá nhiều yêu cầu. Vui lòng thử lại sau." },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu JSON không hợp lệ." },
      { status: 400 }
    );
  }

  const parsed = forgotSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Email không hợp lệ." },
      { status: 400 }
    );
  }

  // Never reveal whether the email exists in the database
  return NextResponse.json({
    ok: true,
    emailConfigured: Boolean(process.env.SMTP_HOST),
    message:
      "Nếu email này tồn tại trong hệ thống, yêu cầu đặt lại mật khẩu đã được ghi nhận. (Máy chủ hiện chưa cấu hình dịch vụ gửi email tự động; vui lòng liên hệ quản trị viên nếu cần hỗ trợ.)",
  });
}
