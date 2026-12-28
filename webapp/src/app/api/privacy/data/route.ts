import { NextRequest, NextResponse } from "next/server";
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

  const { deletedFiles } = purgeTemporaryMedia();
  return NextResponse.json({
    ok: true,
    deletedFiles,
    message:
      "Đã xoá toàn bộ dữ liệu ảnh/video tạm thời của phiên. Chuỗi hash-chain kiểm toán (chỉ chứa mã băm ẩn danh) được giữ nguyên để đảm bảo tính toàn vẹn.",
  });
}
