import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { listServerAudit } from "@/lib/server-audit";
import type { AuditLogType } from "@/lib/types";

export async function GET(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const rl = checkRateLimit(`audit-get:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Quá nhiều yêu cầu. Vui lòng thử lại sau." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const user = verifySessionToken(token);
  if (!user) {
    return NextResponse.json(
      { error: "Cần đăng nhập để xem lịch sử hoạt động." },
      { status: 401 }
    );
  }

  const rawType = request.nextUrl.searchParams.get("type");
  const filter: AuditLogType | null =
    rawType === "ekyc" || rawType === "shield" ? rawType : null;

  const items = listServerAudit(filter, { userId: user.id, role: user.role });
  return NextResponse.json({ items, total: items.length });
}

function forbiddenMutation() {
  return NextResponse.json(
    {
      error:
        "Bị từ chối: chỉ máy chủ mới được ghi nhật ký hash-chain. Không thể chèn, sửa hoặc xoá từ trình duyệt.",
    },
    { status: 403 }
  );
}

export async function POST() {
  return forbiddenMutation();
}

export async function PUT() {
  return forbiddenMutation();
}

export async function PATCH() {
  return forbiddenMutation();
}

export async function DELETE() {
  return forbiddenMutation();
}
