import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "أمين | المساعد القانوني المصري", template: "%s | أمين" },
  description: "مساعد قانوني رقمي للمحامي المصري: التفنيد والصياغة وإدارة ملفات القضايا.",
  applicationName: "أمين",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "أمين" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#102a43",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
