import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AppShellProvider } from './_providers/AppShell';

export const viewport: Viewport = {
  themeColor: '#0a0a0a',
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
