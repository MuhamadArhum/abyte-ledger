import { SessionGuard } from '@/components/access';
import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'Abyte Ledger',
    template: '%s · Abyte Ledger',
  },
  description: 'Simple party-based accounting and ledger management by AbyteSol.',
  applicationName: 'Abyte Ledger',
  authors: [{ name: 'AbyteSol' }],
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f8fafc' },
    { media: '(prefers-color-scheme: dark)', color: '#0f172a' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <SessionGuard />
        {children}
      </body>
    </html>
  );
}
