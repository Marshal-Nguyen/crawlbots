import type { Metadata } from 'next';
import { headers } from 'next/headers';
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
  description:
    'Hệ thống nghiên cứu thương mại, crawl đối thủ & phân tích Unit Economics đa thị trường US, UK, Australia và EU.',
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/images/brand-mark.png', type: 'image/png' },
    ],
    apple: '/images/brand-mark.png',
  },
};

const themeInitScript = `(function(){try{var t=localStorage.getItem('crh-theme');if(t==='dark'||t==='light'){document.documentElement.dataset.theme=t;}}catch(e){}})();`;

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const nonce = (await headers()).get('x-nonce') || undefined;
  return (
    <html lang="vi" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`} suppressHydrationWarning>
      <head>
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen bg-[var(--crh-canvas)] font-sans text-[var(--crh-ink)] antialiased selection:bg-coral-500/15 selection:text-coral-900">
        {children}
      </body>
    </html>
  );
}
