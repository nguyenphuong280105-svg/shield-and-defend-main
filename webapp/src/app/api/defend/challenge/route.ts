import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { validateBackendUrl } from "@/lib/validation";

export async function GET(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const rl = checkRateLimit(`challenge:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Quá nhiều yêu cầu cấp mã thử thách. Vui lòng thử lại sau." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const queryUrl = request.nextUrl.searchParams.get("backendUrl")?.trim();
  const resolved = queryUrl || process.env.FASTAPI_BASE_URL?.trim();

  if (!resolved) {
    return NextResponse.json(
      { error: "Chưa cấu hình máy chủ AI FastAPI để cấp mã thử thách." },
      { status: 503 }
    );
  }

  const check = validateBackendUrl(resolved);
  if (!check.valid || !check.normalized) {
    return NextResponse.json(
      { error: check.error ?? "URL máy chủ AI không hợp lệ." },
      { status: 400 }
    );
  }

  try {
    const upstream = await fetch(`${check.normalized}/api/defend/challenge`, {
      method: "GET",
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    if (!upstream.ok) {
      return NextResponse.json(
        { error: `Máy chủ AI trả về lỗi HTTP ${upstream.status}.` },
        { status: 502 }
      );
    }
    const data = await upstream.json();
    return NextResponse.json(data);
  } catch {
    return NextResponse.json(
      { error: "Không thể kết nối máy chủ AI để lấy mã thử thách." },
      { status: 503 }
    );
  }
}
