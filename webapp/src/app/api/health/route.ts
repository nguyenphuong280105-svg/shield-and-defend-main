import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { validateBackendUrl } from "@/lib/validation";

const PING_TIMEOUT_MS = 4000;

async function checkTarget(baseUrl: string | undefined, mockMode: boolean) {
  const checkedAt = new Date().toISOString();
  const effectiveMockMode =
    process.env.NODE_ENV !== "production" && mockMode;
  if (effectiveMockMode) {
    return NextResponse.json({
      connected: false,
      mockMode: true,
      checkedAt,
    });
  }

  const candidate = process.env.FASTAPI_BASE_URL?.trim() || "";
  const validated = validateBackendUrl(candidate);
  if (!validated.valid || !validated.normalized) {
    return NextResponse.json(
      {
        connected: false,
        mockMode: false,
        error: validated.error ?? "URL máy chủ chưa được cấu hình.",
        checkedAt,
      },
      { status: 400 }
    );
  }

  try {
    const response = await fetch(`${validated.normalized}/docs`, {
      method: "GET",
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
      cache: "no-store",
    });
    const connected = response.status >= 200 && response.status < 500;
    return NextResponse.json({
      connected,
      mockMode: false,
      statusCode: response.status,
      checkedAt,
    });
  } catch {
    return NextResponse.json({
      connected: false,
      mockMode: false,
      checkedAt,
    });
  }
}

export async function GET(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const rl = checkRateLimit(`health:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Quá nhiều yêu cầu kiểm tra trạng thái." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }
  const hasEnvUrl = Boolean(process.env.FASTAPI_BASE_URL?.trim());
  return checkTarget(
    process.env.FASTAPI_BASE_URL,
    !hasEnvUrl
  );
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const rl = checkRateLimit(`health:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Quá nhiều yêu cầu kiểm tra trạng thái." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }
  try {
    const body = (await request.json()) as { mockMode?: boolean };
    const mockMode = body.mockMode !== false;
    return checkTarget(undefined, mockMode);
  } catch {
    return NextResponse.json(
      { connected: false, error: "Dữ liệu kiểm tra kết nối không hợp lệ." },
      { status: 400 }
    );
  }
}
