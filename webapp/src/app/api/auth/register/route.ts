import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  registerUser,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const registerSchema = z.object({
  email: z.string().trim().email("Email không hợp lệ."),
  password: z.string().min(6, "Mật khẩu cần tối thiểu 6 ký tự.").max(128),
  displayName: z.string().trim().min(2, "Tên hiển thị tối thiểu 2 ký tự.").max(60),
});

export async function POST(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const rl = checkRateLimit(`auth-reg:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Quá nhiều yêu cầu đăng ký. Vui lòng thử lại sau." },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu JSON không hợp lệ." }, { status: 400 });
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dữ liệu đăng ký không hợp lệ." },
      { status: 400 }
    );
  }

  const created = registerUser(parsed.data);
  if (!created.ok) {
    return NextResponse.json({ error: created.error }, { status: 409 });
  }

  const token = signSessionToken(created.user);
  const res = NextResponse.json({ user: created.user }, { status: 201 });
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 7 * 24 * 60 * 60,
  });
  return res;
}
