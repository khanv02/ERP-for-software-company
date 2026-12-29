import type { Metadata } from 'next';
import { Poppins } from 'next/font/google';
import { AppProviders } from '@/lib/app-providers';
import './globals.css';

const poppins = Poppins({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-poppins',
});

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('erp-theme');document.documentElement.dataset.theme=(t==='dark-indigo'||t==='classic-light')?t:'classic-light';}catch(e){document.documentElement.dataset.theme='classic-light';}})();`;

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
    <html lang="vi" data-theme="classic-light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className={poppins.variable}>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
