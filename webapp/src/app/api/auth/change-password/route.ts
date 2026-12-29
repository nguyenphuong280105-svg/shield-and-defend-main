import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  changeUserPassword,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/auth";

const changeSchema = z.object({
  currentPassword: z.string().min(1, "Vui lòng nhập mật khẩu hiện tại."),
  newPassword: z
    .string()
    .min(6, "Mật khẩu mới cần tối thiểu 6 ký tự.")
    .max(128),
});

export async function POST(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const user = verifySessionToken(token);
  if (!user) {
    return NextResponse.json(
      { error: "Cần đăng nhập để đổi mật khẩu." },
      { status: 401 }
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

  const parsed = changeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Thông tin đổi mật khẩu không hợp lệ.",
      },
      { status: 400 }
    );
  }

  const res = changeUserPassword({
    userId: user.id,
    currentPassword: parsed.data.currentPassword,
    newPassword: parsed.data.newPassword,
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    message: "Đã đổi mật khẩu thành công.",
  });
}
