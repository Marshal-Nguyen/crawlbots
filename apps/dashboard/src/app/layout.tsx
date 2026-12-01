import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-mono',
  display: 'swap',
});

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Commerce Research Hub — Trung tâm Nghiên cứu Thị trường & Đối thủ E-commerce',
  description: 'Hệ thống nghiên cứu thương mại, crawl đối thủ & phân tích Unit Economics đa thị trường US, UK, Australia và EU.',
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/images/brand-mark.png', type: 'image/png' },
    ],
    apple: '/images/brand-mark.png',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-[var(--crh-canvas)] font-sans text-slate-900 antialiased selection:bg-teal-500/20 selection:text-teal-950">
        {children}
      </body>
    </html>
  );
}
