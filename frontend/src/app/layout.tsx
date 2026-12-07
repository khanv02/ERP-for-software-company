import type { Metadata } from 'next';
import { Poppins } from 'next/font/google';
import { AppProviders } from '@/lib/app-providers';
import './globals.css';

const poppins = Poppins({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-poppins',
});

export const metadata: Metadata = {
  title: {
    default: 'ERP System',
    template: '%s | ERP System',
  },
  description: 'Connected ERP for software companies',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi">
      <body className={poppins.variable}>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
