import type { Metadata } from 'next';
import { ToastProvider } from '@/components/ui/toast';
import { DevPresence } from '@/components/dev-presence';
import './globals.css';

export const metadata: Metadata = {
  title: 'Mini Mall 微型商城',
  description: '把日常好物，装进生活里 —— Mini Mall 微型电商',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body>
        <ToastProvider>{children}</ToastProvider>
        {process.env.NODE_ENV === 'development' ? <DevPresence /> : null}
      </body>
    </html>
  );
}
