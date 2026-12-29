import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-auth";
import { appendAdminAction, appendAdminReview, listAdminReviews } from "@/lib/admin-store";
import { listServerAudit } from "@/lib/server-audit";

const createReviewSchema = z.object({
  caseAuditId: z.string().min(1, "Thiếu mã ca cần kiểm tra lại."),
  decision: z.enum(["PASS", "FAKE", "INCONCLUSIVE"]),
  note: z
    .string()
    .trim()
    .min(3, "Ghi chú cần tối thiểu 3 ký tự.")
    .max(500, "Ghi chú tối đa 500 ký tự."),
});

export async function GET(request: NextRequest) {
  const auth = requireAdmin(request);
  if (auth.error) return auth.error;
  return NextResponse.json({ reviews: listAdminReviews() });
}

export async function POST(request: NextRequest) {
  const auth = requireAdmin(request);
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }

  const parsed = createReviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ." },
      { status: 400 }
    );
  }

  const auditItems = listServerAudit("ekyc");
  const target = auditItems.find(
    (item) => item.id === parsed.data.caseAuditId || item.hashId === parsed.data.caseAuditId
  );
  if (!target) {
    return NextResponse.json(
      { error: "Không tìm thấy ca eKYC tương ứng." },
      { status: 404 }
    );
  }

  const review = appendAdminReview({
    caseAuditId: target.id,
    caseHashId: target.hashId,
    decision: parsed.data.decision,
    note: parsed.data.note,
    adminId: auth.user.id,
    adminEmail: auth.user.email,
  });

  const decisionLabel =
    review.decision === "PASS"
      ? "Đạt"
      : review.decision === "FAKE"
      ? "Không đạt"
      : "Cần kiểm tra lại";

  appendAdminAction({
    action: "CASE_REVIEW_ADDED",
    adminId: auth.user.id,
    adminEmail: auth.user.email,
    targetId: target.id,
    targetLabel: `Ca eKYC #${target.seq ?? "—"}`,
    detail: `Kết luận mới (không sửa kết quả gốc): ${decisionLabel}. Ghi chú: ${review.note}`,
  });

  return NextResponse.json({ review }, { status: 201 });
}

function immutableResponse() {
  return NextResponse.json(
    { error: "Bản ghi kết luận và nhật ký không thể sửa hoặc xoá từ web." },
    { status: 405 }
  );
}

export const PUT = immutableResponse;
export const PATCH = immutableResponse;
export const DELETE = immutableResponse;
