import { NextRequest, NextResponse } from "next/server";
import {
  deleteUserAccount,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/auth";
import { purgeTemporaryMedia } from "@/lib/server-audit";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const user = verifySessionToken(token);
  return NextResponse.json({ user });
}

export async function DELETE(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const user = verifySessionToken(token);
  if (!user) {
    return NextResponse.json(
      { error: "Cần đăng nhập để xoá tài khoản." },
      { status: 401 }
    );
  }

  deleteUserAccount(user.id);
  purgeTemporaryMedia();

  const res = NextResponse.json({
    ok: true,
    message: "Đã xoá tài khoản và dữ liệu tạm thời của bạn.",
  });
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
