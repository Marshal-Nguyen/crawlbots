import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Commerce Research Hub — Trung tâm Nghiên cứu Thị trường & Đối thủ E-commerce',
  description: 'Hệ thống nghiên cứu thương mại đa thị trường US, UK, Australia và EU cho doanh nghiệp',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased selection:bg-teal-100 selection:text-teal-900">
        {children}
      </body>
    </html>
  );
}

