import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { listServerAudit, verifyServerAuditChain } from "@/lib/server-audit";

export async function GET(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const rl = checkRateLimit(`audit-verify:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Quá nhiều yêu cầu kiểm tra chuỗi." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const report = verifyServerAuditChain();
  const queryHash = request.nextUrl.searchParams.get("hash")?.trim();

  if (!queryHash) {
    return NextResponse.json(report);
  }

  const items = listServerAudit();
  const matched = items.find(
    (item) => item.hashId.toLowerCase() === queryHash.toLowerCase()
  );

  // Return strictly anonymized chain metadata (no personal images/videos/emails)
  return NextResponse.json({
    ...report,
    lookup: matched
      ? {
          found: true,
          seq: matched.seq ?? null,
          type: matched.type,
          status: matched.status,
          timestamp: matched.timestamp,
          hashId: matched.hashId,
          prevHash: matched.prevHash ?? null,
          isSimulated: Boolean(matched.isSimulated),
        }
      : {
          found: false,
          hashId: queryHash,
        },
  });
}
