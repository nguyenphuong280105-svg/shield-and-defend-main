import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  listAllUsers,
  SESSION_COOKIE_NAME,
  updateUserRole,
  verifySessionToken,
} from "@/lib/auth";
import { listServerAudit, verifyServerAuditChain } from "@/lib/server-audit";

function requireAdmin(request: NextRequest) {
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

export async function GET(request: NextRequest) {
  const auth = requireAdmin(request);
  if (auth.error) return auth.error;

  const users = listAllUsers();
  const auditItems = listServerAudit();
  const chainReport = verifyServerAuditChain();

  return NextResponse.json({
    users,
    chainReport,
    stats: {
      totalUsers: users.length,
      totalAudit: auditItems.length,
      shieldCount: auditItems.filter((i) => i.type === "shield").length,
      ekycCount: auditItems.filter((i) => i.type === "ekyc").length,
    },
  });
}

const roleSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(["user", "admin"]),
});

export async function PATCH(request: NextRequest) {
  const auth = requireAdmin(request);
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }

  const parsed = roleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Vai trò không hợp lệ." }, { status: 400 });
  }

  if (parsed.data.userId === auth.user.id && parsed.data.role !== "admin") {
    return NextResponse.json(
      { error: "Không thể tự hạ quyền Quản trị của chính mình." },
      { status: 400 }
    );
  }

  const updated = updateUserRole(parsed.data.userId, parsed.data.role);
  if (!updated.ok) {
    return NextResponse.json({ error: updated.error }, { status: 404 });
  }
  return NextResponse.json({ user: updated.user });
}
