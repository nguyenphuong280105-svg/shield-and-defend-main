import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-auth";
import { appendAdminAction } from "@/lib/admin-store";
import { listRiskOverview, unlockEkycCooldown } from "@/lib/risk-response";

export async function GET(request: NextRequest) {
  const auth = requireAdmin(request);
  if (auth.error) return auth.error;

  const { alerts, cooldowns } = listRiskOverview();
  return NextResponse.json({ alerts, cooldowns });
}

const unlockSchema = z.object({
  subjectKey: z.string().min(1, "Thiếu mã đối tượng cần mở khoá."),
});

export async function POST(request: NextRequest) {
  const auth = requireAdmin(request);
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }

  const parsed = unlockSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ." },
      { status: 400 }
    );
  }

  const res = unlockEkycCooldown({
    subjectKey: parsed.data.subjectKey,
    adminId: auth.user.id,
    adminEmail: auth.user.email,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: 404 });
  }

  appendAdminAction({
    action: "USER_UNLOCK",
    adminId: auth.user.id,
    adminEmail: auth.user.email,
    targetId: parsed.data.subjectKey,
    targetLabel: parsed.data.subjectKey,
    detail: `Mở khoá tạm thời xác thực eKYC thủ công cho ${parsed.data.subjectKey} lúc ${res.cooldown.unlockedAt}.`,
  });

  return NextResponse.json({ cooldown: res.cooldown });
}
