import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const beVietnamPro = localFont({
  src: [
    { path: "../fonts/BeVietnamPro-Regular.ttf", weight: "400", style: "normal" },
    { path: "../fonts/BeVietnamPro-Medium.ttf", weight: "500", style: "normal" },
    { path: "../fonts/BeVietnamPro-SemiBold.ttf", weight: "600", style: "normal" },
    { path: "../fonts/BeVietnamPro-Bold.ttf", weight: "700", style: "normal" },
  ],
  variable: "--font-be-vietnam-pro",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Defend & Shield · Xác thực thực thể sống eKYC & Bảo vệ ảnh FGSM",
  description:
    "Nền tảng bảo vệ dữ liệu hình ảnh người dùng bằng nhiễu đối nghịch FGSM/PGD và xác thực thực thể sống eKYC (chất lượng hình ảnh, chống ảnh in/màn hình, thử thách ngẫu nhiên, đồng nhất danh tính, rPPG).",
};

export const viewport: Viewport = {
  themeColor: "#F6F1E7",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={beVietnamPro.variable}>
      <body className="min-h-screen antialiased selection:bg-[#175A6B]/15 selection:text-[#175A6B]">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[#175A6B] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
        >
          Chuyển đến nội dung chính
        </a>
        {children}
      </body>
    </html>
  );
}
