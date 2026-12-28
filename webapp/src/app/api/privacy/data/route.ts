import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { purgeTemporaryMedia } from "@/lib/server-audit";

export async function DELETE(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const rl = checkRateLimit(`privacy-delete:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Quá nhiều yêu cầu. Vui lòng thử lại sau." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const user = verifySessionToken(
    request.cookies.get(SESSION_COOKIE_NAME)?.value
  );
  if (!user) {
    return NextResponse.json(
      { error: "Cần đăng nhập để xoá dữ liệu máy chủ." },
      { status: 401 }
    );
  }

  const { deletedFiles } = purgeTemporaryMedia();
  return NextResponse.json({
    ok: true,
    deletedFiles,
    message:
      "Đã xoá toàn bộ dữ liệu ảnh/video tạm thời của phiên. Chuỗi hash-chain kiểm toán (chỉ chứa mã băm ẩn danh) được giữ nguyên để đảm bảo tính toàn vẹn.",
  });
}
