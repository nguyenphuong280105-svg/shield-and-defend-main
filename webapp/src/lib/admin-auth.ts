import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import type { AuthUser } from "@/lib/types";

export function requireAdmin(
  request: NextRequest
): { user: AuthUser; error?: undefined } | { user?: undefined; error: NextResponse } {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const user = verifySessionToken(token);
  if (!user) {
    return {
      error: NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 }),
    };
  }
  if (user.role !== "admin") {
    return {
      error: NextResponse.json(
        { error: "Không có quyền truy cập (yêu cầu vai trò Quản trị)." },
        { status: 403 }
      ),
    };
  }
  return { user };
}
