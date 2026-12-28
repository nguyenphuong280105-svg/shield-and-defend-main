import { jsPDF } from "jspdf";
import type { ShieldResult, VerificationResult } from "./types";

function toAsciiSafe(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

export function exportSessionPdfReport(params: {
  verification?: VerificationResult;
  shield?: ShieldResult;
}): void {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const { verification, shield } = params;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("DEFEND & SHIELD - SECURITY REPORT", 16, 20);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(
    `Generated at: ${new Date().toISOString()} (No personal media stored)`,
    16,
    27
  );
  doc.line(16, 30, 194, 30);

  let y = 40;
  const line = (label: string, value: string) => {
    doc.setFont("helvetica", "bold");
    doc.text(`${toAsciiSafe(label)}:`, 16, y);
    doc.setFont("helvetica", "normal");
    const wrapped = doc.splitTextToSize(toAsciiSafe(value), 128);
    doc.text(wrapped, 66, y);
    y += Math.max(7, wrapped.length * 5.5 + 2);
  };

  if (verification) {
    line("Session Type", "eKYC Liveness & Deepfake Verification");
    line("Verdict", verification.verdict);
    line("Simulated Mode", verification.isSimulated ? "YES (Demo)" : "NO (Real AI)");
    line("Challenge Code", verification.challengeCode || "--");
    line(
      "rPPG Score",
      verification.rppgScore != null
        ? `${(verification.rppgScore * 100).toFixed(1)}% (${
            verification.rppgMethod ?? "POS/CHROM"
          })`
        : "Not measured"
    );
    line(
      "Measured Heart Rate",
      verification.measuredBpm != null
        ? `${verification.measuredBpm.toFixed(1)} BPM`
        : "Not measured"
    );
    line(
      "rPPG SNR",
      verification.rppgSnrDb != null
        ? `${verification.rppgSnrDb.toFixed(2)} dB`
        : "Not measured"
    );
    line(
      "A/V Sync Score",
      verification.avSyncScore != null
        ? `${(verification.avSyncScore * 100).toFixed(1)}%`
        : "Not measured"
    );
    line("Virtual Camera", verification.isVirtualCam ? "DETECTED" : "No");
    line("Timestamp", verification.createdAt);
    line("Reason", verification.reason || "--");
    line("Hash-Chain ID", verification.hashId || "--");
  } else if (shield) {
    line("Session Type", "Shield Adversarial Image Protection");
    line("Method", shield.method ?? "FGSM");
    line("Epsilon", shield.epsilon.toFixed(2));
    line("Simulated Mode", shield.isSimulated ? "YES (Demo)" : "NO (Real AI)");
    line(
      "PSNR",
      shield.psnr != null ? `${shield.psnr.toFixed(2)} dB` : "Not measured"
    );
    line(
      "SSIM",
      shield.ssim != null ? shield.ssim.toFixed(4) : "Not measured"
    );
    line(
      "Cross-Model Evasion",
      shield.evasionScore != null
        ? `${(shield.evasionScore * 100).toFixed(2)}%`
        : "Not measured"
    );
    line(
      "After JPEG Q=85",
      shield.jpegEvasionScore != null
        ? `${(shield.jpegEvasionScore * 100).toFixed(2)}%`
        : "Not measured"
    );
    line("Timestamp", shield.createdAt);
    line("Note", shield.note || "--");
    line("Hash-Chain ID", shield.hashId || "--");
  }

  y += 6;
  doc.line(16, y, 194, y);
  y += 8;
  doc.setFontSize(9.5);
  const hash = verification?.hashId || shield?.hashId || "";
  doc.text(
    `Verify integrity publicly at: /verify?hash=${hash}`,
    16,
    y
  );

  const fileTag = hash ? hash.slice(2, 10) : Date.now().toString();
  doc.save(`defend_shield_report_${fileTag}.pdf`);
}
