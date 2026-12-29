import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  listAllUsers,
  SESSION_COOKIE_NAME,
  updateUserAdmin,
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

  // Strip any media/personal image/video references: admin only sees anonymized system metadata
  const systemLogs = auditItems.slice(0, 100).map((item) => ({
    id: item.id,
    seq: item.seq ?? null,
    type: item.type,
    status: item.status,
    timestamp: item.timestamp,
    hashId: item.hashId,
    title: item.title,
    subtitle: item.subtitle,
    isSimulated: Boolean(item.isSimulated),
  }));

  return NextResponse.json({
    users,
    chainReport,
    systemLogs,
    stats: {
      totalUsers: users.length,
      totalAudit: auditItems.length,
      shieldCount: auditItems.filter((i) => i.type === "shield").length,
      ekycCount: auditItems.filter((i) => i.type === "ekyc").length,
    },
  });
}

const adminPatchSchema = z
  .object({
    userId: z.string().min(1),
    role: z.enum(["user", "admin"]).optional(),
    locked: z.boolean().optional(),
  })
  .refine((d) => d.role !== undefined || d.locked !== undefined, {
    message: "Cần cung cấp vai trò hoặc trạng thái khoá.",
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

  const parsed = adminPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ." },
      { status: 400 }
    );
  }

  if (parsed.data.userId === auth.user.id) {
    if (parsed.data.role !== undefined && parsed.data.role !== "admin") {
      return NextResponse.json(
        { error: "Không thể tự hạ quyền Quản trị của chính mình." },
        { status: 400 }
      );
    }
    if (parsed.data.locked === true) {
      return NextResponse.json(
        { error: "Không thể tự khoá tài khoản của chính mình." },
        { status: 400 }
      );
    }
  }

  const updated = updateUserAdmin(parsed.data.userId, {
    role: parsed.data.role,
    locked: parsed.data.locked,
  });
  if (!updated.ok) {
    return NextResponse.json({ error: updated.error }, { status: 404 });
  }
  return NextResponse.json({ user: updated.user });
}
