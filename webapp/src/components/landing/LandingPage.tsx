"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  ChevronDown,
  FileCheck2,
  Lock,
  Moon,
  ScanFace,
  Shield,
  Sparkles,
  Sun,
} from "lucide-react";
import { useAppStore } from "@/lib/store";
import { MeMenu } from "@/components/auth/MeMenu";

const FAQS = [
  {
    q: "Shield (FGSM / PGD) có chống được AI nhận diện khuôn mặt nói chung không?",
    a: "Không. Nhiễu đối nghịch tạo từ một kiến trúc (InceptionResnetV1 / VGGFace2) chỉ hiệu quả cao khi mô hình bị tấn công có kiến trúc giống hoặc họ hàng gần (ví dụ CASIA-WebFace cùng họ InceptionResnetV1: cos=0.2009 ở PGD ε=0.03). Khi đo trên các kiến trúc khác hẳn như SFace (cos=0.9599–0.9856) và AuraFace-v1 (cos=0.9141–0.9662), hiệu quả gần như bằng 0. Do đó Shield chỉ giảm khả năng bị nhận diện bởi các mô hình cùng họ kiến trúc đã thử nghiệm.",
  },
  {
    q: "Defend eKYC hoạt động thế nào và cần ghi hình bao lâu?",
    a: "Bạn chọn thời lượng 10–30 giây, nhìn thẳng vào camera và đọc to dãy số thử thách. Máy chủ FastAPI đo nhịp sống vi mạch qua da (rPPG POS/CHROM), kiểm tra tương quan mở môi – sóng âm và phát hiện camera ảo. Nếu tín hiệu yếu hoặc thiếu sáng, hệ thống trả 'Chưa kết luận được'.",
  },
  {
    q: "Dữ liệu khuôn mặt và giọng nói của tôi được lưu ở đâu, bao lâu?",
    a: "Video và âm thanh chỉ được giải mã tạm thời trên máy chủ để phân tích và xoá ngay sau khi trả kết quả (0 giây lưu trữ dài hạn). Chỉ mã băm SHA-256 (hash-chain) và các chỉ số ẩn danh được lưu trong nhật ký kiểm toán phía máy chủ.",
  },
  {
    q: "Trang /verify kiểm tra tính toàn vẹn có làm lộ ảnh hay thông tin cá nhân không?",
    a: "Không. Trang kiểm tra tính toàn vẹn chỉ đối chiếu mã hash SHA-256 và chuỗi prev_hash trên máy chủ, hiển thị loại phiên, thời gian và trạng thái chuỗi hợp lệ/bị sửa đổi, tuyệt đối không công khai ảnh, video hay email người dùng.",
  },
];

export function LandingPage() {
  const { theme, toggleTheme } = useAppStore();
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="min-h-screen bg-[var(--bg-paper)] text-[var(--text-primary)]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--surface-card)]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 sm:gap-4 px-3 py-3 sm:px-6 sm:py-3.5">
          <Link href="/" className="flex min-w-0 items-center gap-2 sm:gap-3">
            <span className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-none bg-[var(--primary-accent)] text-white">
              <Shield className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <span className="block truncate text-[15px] sm:text-[17px] font-bold leading-tight">
                Defend &amp; Shield
              </span>
              <span className="hidden sm:block text-[11.5px] text-[var(--text-secondary)]">
                Bảo vệ ảnh &amp; xác thực thực thể sống eKYC
              </span>
            </div>
          </Link>

          <nav
            aria-label="Điều hướng trang giới thiệu"
            className="hidden md:flex items-center gap-6 text-[13.5px] font-semibold text-[var(--text-secondary)]"
          >
            <a href="#loi-ich" className="hover:text-[var(--primary-accent)]">
              Lợi ích
            </a>
            <a href="#cach-hoat-dong" className="hover:text-[var(--primary-accent)]">
              Cách hoạt động
            </a>
            <a href="#demo" className="hover:text-[var(--primary-accent)]">
              Demo thực tế
            </a>
            <a href="#faq" className="hover:text-[var(--primary-accent)]">
              Hỏi đáp
            </a>
            <Link href="/verify" className="hover:text-[var(--primary-accent)]">
              Kiểm tra Hash
            </Link>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Đổi giao diện Sáng / Tối"
              className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-none border border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
            <Link
              href="/app"
              className="inline-flex h-9 sm:h-10 shrink-0 whitespace-nowrap items-center gap-1.5 sm:gap-2 rounded-none bg-[var(--primary-accent)] px-2.5 sm:px-4 text-[12.5px] sm:text-[13.5px] font-semibold text-white transition-colors hover:bg-[var(--primary-pressed)]"
            >
              <span>Mở ứng dụng</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <MeMenu />
          </div>
        </div>
      </header>

      <main id="main-content">
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-7 space-y-5">
              <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl lg:text-[42px] lg:leading-[1.18]">
                Bảo vệ ảnh chân dung &amp; xác thực thực thể sống eKYC
              </h1>
              <p className="max-w-2xl text-[15.5px] leading-relaxed text-[var(--text-secondary)]">
                Kết hợp hai lớp phòng thủ minh bạch: chèn nhiễu đối nghịch{" "}
                <strong className="text-[var(--text-primary)]">FGSM / PGD</strong>{" "}
                để giảm khả năng bị nhận diện bởi các mô hình cùng họ kiến trúc
                đã thử nghiệm (không chống được AI nói chung; trên kiến trúc khác
                hẳn như SFace/AuraFace, hiệu quả gần như bằng 0), và xác thực{" "}
                <strong className="text-[var(--text-primary)]">
                  eKYC rPPG (POS/CHROM) + đồng bộ khẩu hình
                </strong>{" "}
                kèm nhật ký Hash-chain chống sửa đổi phía máy chủ.
              </p>

              <div className="flex flex-wrap gap-3 pt-1">
                <Link
                  href="/app"
                  className="inline-flex h-12 items-center gap-2 rounded-none bg-[var(--primary-accent)] px-6 text-[15px] font-semibold text-white transition-colors hover:bg-[var(--primary-pressed)]"
                >
                  <span>Vào khu ứng dụng</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/verify"
                  className="inline-flex h-12 items-center gap-2 rounded-none border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-5 text-[15px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-sunken)]"
                >
                  <FileCheck2 className="h-4 w-4 text-[var(--primary-accent)]" aria-hidden="true" />
                  <span>Kiểm tra tính toàn vẹn</span>
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-2.5">
              <div className="text-[12.5px] font-bold uppercase tracking-wider text-[var(--primary-accent)]">
                Thông số đo kiểm thực tế
              </div>
              <table className="w-full border-collapse border border-[var(--border-strong)] bg-[var(--surface-card)] text-left text-[13px]">
                <tbody>
                  <tr className="border-b border-[var(--border-subtle)]">
                    <th className="border-r border-[var(--border-subtle)] px-3.5 py-2.5 font-semibold text-[var(--text-secondary)]">
                      PGD-10 (ε=0.03)
                    </th>
                    <td className="font-mono-code px-3.5 py-2.5 font-bold text-[var(--text-primary)]">
                      cos 0.20
                    </td>
                    <td className="px-3.5 py-2.5 text-[12px] text-[var(--text-muted)]">
                      Cùng họ kiến trúc (CASIA)
                    </td>
                  </tr>
                  <tr className="border-b border-[var(--border-subtle)]">
                    <th className="border-r border-[var(--border-subtle)] px-3.5 py-2.5 font-semibold text-[var(--text-secondary)]">
                      Khác kiến trúc
                    </th>
                    <td className="font-mono-code px-3.5 py-2.5 font-bold text-[var(--text-primary)]">
                      cos 0.92–0.96
                    </td>
                    <td className="px-3.5 py-2.5 text-[12px] text-[var(--text-muted)]">
                      SFace (0.96) · AuraFace (0.92)
                    </td>
                  </tr>
                  <tr className="border-b border-[var(--border-subtle)]">
                    <th className="border-r border-[var(--border-subtle)] px-3.5 py-2.5 font-semibold text-[var(--text-secondary)]">
                      PSNR / SSIM
                    </th>
                    <td className="font-mono-code px-3.5 py-2.5 font-bold text-[var(--text-primary)]">
                      38.94 dB
                    </td>
                    <td className="px-3.5 py-2.5 text-[12px] text-[var(--text-muted)]">
                      SSIM 0.9438 đo thật
                    </td>
                  </tr>
                  <tr className="border-b border-[var(--border-subtle)]">
                    <th className="border-r border-[var(--border-subtle)] px-3.5 py-2.5 font-semibold text-[var(--text-secondary)]">
                      rPPG POS/CHROM
                    </th>
                    <td className="font-mono-code px-3.5 py-2.5 font-bold text-[var(--text-primary)]">
                      20–30s
                    </td>
                    <td className="px-3.5 py-2.5 text-[12px] text-[var(--text-muted)]">
                      APCER 0% (mẫu thử)
                    </td>
                  </tr>
                  <tr>
                    <th className="border-r border-[var(--border-subtle)] px-3.5 py-2.5 font-semibold text-[var(--text-secondary)]">
                      Hash-chain
                    </th>
                    <td className="font-mono-code px-3.5 py-2.5 font-bold text-[var(--text-primary)]">
                      SHA-256
                    </td>
                    <td className="px-3.5 py-2.5 text-[12px] text-[var(--text-muted)]">
                      Chỉ ghi từ máy chủ
                    </td>
                  </tr>
                </tbody>
              </table>
              <p className="text-[12px] leading-relaxed text-[var(--text-muted)]">
                Số liệu trích trực tiếp từ <code className="font-mono-code">EVALUATION.md</code>.
                Khi thiếu tín hiệu hoặc máy chủ lỗi, hệ thống trả{" "}
                <em>&ldquo;Chưa kết luận được&rdquo;</em> /{" "}
                <em>&ldquo;Không xác thực được&rdquo;</em>.
              </p>
            </div>
          </div>
        </section>

        {/* Benefits */}
        <section
          id="loi-ich"
          className="border-t border-[var(--border-subtle)] bg-[var(--surface-card)]/60 py-12"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-2xl font-bold">Lợi ích cốt lõi</h2>
            <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
              Thiết kế hướng tới sự minh bạch, kiểm chứng được và bảo vệ quyền riêng tư.
            </p>
            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
              <BenefitCard
                icon={<Sparkles className="h-5 w-5" />}
                title="Bảo vệ ảnh chủ động (Shield)"
                desc="Xử lý hàng loạt nhiều ảnh bằng FGSM/PGD, phóng to so sánh trước/sau, xem bản đồ nhiễu, tải gói ZIP và thử độ bền sau nén JPEG."
              />
              <BenefitCard
                icon={<Activity className="h-5 w-5" />}
                title="Xác thực đa lớp (Defend)"
                desc="Cảnh báo thiếu sáng hoặc nhiều người ngay khi chuẩn bị quay, đo rPPG 10–30s, khớp khẩu hình – giọng đọc và giải thích chi tiết từng tiêu chí."
              />
              <BenefitCard
                icon={<Lock className="h-5 w-5" />}
                title="Kiểm toán & Quyền riêng tư"
                desc="Không lưu video dài hạn, hỗ trợ xuất báo cáo PDF, CSV, kiểm tra tính toàn vẹn chuỗi hash công khai tại /verify và phân quyền quản trị."
              />
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="cach-hoat-dong" className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <h2 className="text-2xl font-bold">Cách hoạt động</h2>
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-4">
            {[
              {
                step: "01",
                title: "Chọn lớp bảo vệ",
                desc: "Vào Shield để bảo vệ ảnh chân dung hoặc Defend để xác thực người thật.",
              },
              {
                step: "02",
                title: "Tiền kiểm tra & Đồng ý",
                desc: "Xin đồng ý thu dữ liệu, kiểm tra ánh sáng và số khuôn mặt trước khi ghi.",
              },
              {
                step: "03",
                title: "Phân tích trên máy chủ AI",
                desc: "FastAPI chạy PyTorch FaceNet (Shield) hoặc MediaPipe + POS/CHROM + FFmpeg (Defend).",
              },
              {
                step: "04",
                title: "Niêm phong & Báo cáo",
                desc: "Ghi hash-chain SHA-256, xuất PDF/CSV và đối chiếu công khai qua mã hash.",
              },
            ].map((item) => (
              <div key={item.step} className="paper-card p-5">
                <span className="font-mono-code text-[12px] font-bold text-[var(--primary-accent)]">
                  BƯỚC {item.step}
                </span>
                <h3 className="mt-2 text-[15.5px] font-bold">{item.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Interactive Demo Preview */}
        <section
          id="demo"
          className="border-t border-[var(--border-subtle)] bg-[var(--surface-card)]/60 py-12"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="paper-card p-6 flex flex-col justify-between">
                <div>
                  <span className="text-[12px] font-bold uppercase tracking-wider text-[var(--primary-accent)]">
                    Demo 1 · Shield
                  </span>
                  <h3 className="mt-1 text-xl font-bold">
                    Xử lý ảnh FGSM / PGD hàng loạt
                  </h3>
                <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                    Tải lên nhiều ảnh cùng lúc, điều chỉnh ε từ 0.01 đến 0.05,
                    kéo thanh trượt phóng to và bật bản đồ nhiễu để quan sát
                    vùng biến đổi. Phạm vi: giảm khả năng bị nhận diện bởi các
                    mô hình cùng họ kiến trúc đã thử nghiệm.
                  </p>
                </div>
                <div className="mt-5">
                  <Link
                    href="/app#shield"
                    className="inline-flex items-center gap-2 rounded-none bg-[var(--primary-accent)] px-4 py-2.5 text-[13.5px] font-semibold text-white hover:bg-[var(--primary-pressed)]"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>Thử Shield ngay</span>
                  </Link>
                </div>
              </div>

              <div className="paper-card p-6 flex flex-col justify-between">
                <div>
                  <span className="text-[12px] font-bold uppercase tracking-wider text-[var(--secondary-accent)]">
                    Demo 2 · Defend eKYC
                  </span>
                  <h3 className="mt-1 text-xl font-bold">
                    Kiểm tra người thật &amp; đọc mã thử thách
                  </h3>
                  <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                    Ghi hình 10–30 giây với cảnh báo thiếu sáng, nhiều khuôn mặt
                    và giải thích rõ từng lớp điểm rPPG, A/V Sync, camera ảo.
                  </p>
                </div>
                <div className="mt-5">
                  <Link
                    href="/app#defend"
                    className="inline-flex items-center gap-2 rounded-none bg-[var(--secondary-accent)] px-4 py-2.5 text-[13.5px] font-semibold text-white hover:opacity-90"
                  >
                    <ScanFace className="h-4 w-4" />
                    <span>Thử Defend eKYC</span>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
          <h2 className="text-2xl font-bold text-center">Câu hỏi thường gặp</h2>
          <div className="mt-6 space-y-3">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="paper-card overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-[14.5px] font-semibold"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 transition-transform ${
                        isOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="border-t border-[var(--border-subtle)] px-5 py-3.5 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border-subtle)] py-6 text-center text-[12.5px] text-[var(--text-muted)]">
        Defend &amp; Shield · Bảo vệ ảnh chân dung &amp; xác thực thực thể sống eKYC (lớp phát hiện deepfake AI hiện đang tắt mặc định).
      </footer>
    </div>
  );
}

function BenefitCard({
  icon,
  title,
  desc,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
}) {
  return (
    <div className="paper-card p-5">
      <div className="flex h-10 w-10 items-center justify-center rounded-none bg-[var(--primary-accent)]/12 text-[var(--primary-accent)]">
        {icon}
      </div>
      <h3 className="mt-3.5 text-[16px] font-bold">{title}</h3>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
        {desc}
      </p>
    </div>
  );
}
