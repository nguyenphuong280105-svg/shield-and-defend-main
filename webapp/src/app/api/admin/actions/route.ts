import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { listAdminActions, verifyAdminActionChain } from "@/lib/admin-store";

export async function GET(request: NextRequest) {
  const auth = requireAdmin(request);
  if (auth.error) return auth.error;

  return NextResponse.json({
    actions: listAdminActions().slice(0, 200),
    chainReport: verifyAdminActionChain(),
  });
}

function immutableResponse() {
  return NextResponse.json(
    { error: "Nhật ký thao tác admin là bất biến, không thể sửa hoặc xoá từ web." },
    { status: 405 }
  );
}

export const POST = immutableResponse;
export const PUT = immutableResponse;
export const PATCH = immutableResponse;
export const DELETE = immutableResponse;
