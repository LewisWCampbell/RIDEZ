import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AppShellProvider } from './_providers/AppShell';

export const viewport: Viewport = {
  themeColor: '#0a0a0a',
  /* Required for env(safe-area-inset-*) to return real values on iOS.
   * Without this the browser treats the page as constrained to the
   * safe area and our padding-bottom: env(...) rules resolve to 0,
   * which is why the home-indicator pill kept overlapping the bar. */
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'RIDEZ',
  description: 'Phone-as-rally-navigator',
  manifest: '/manifest.json',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="classic-wrc">
      <body><AppShellProvider>{children}</AppShellProvider></body>
    </html>
  );
}
