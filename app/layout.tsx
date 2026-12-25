import type { Metadata } from 'next';
import { ToastProvider } from '@/components/ui/toast';
import { TopBar } from '@/components/top-bar';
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
    <html lang="zh-CN">
      <body>
        <ToastProvider>
          <TopBar />
          {children}
        </ToastProvider>
      </body>
    </html>
  );
}
