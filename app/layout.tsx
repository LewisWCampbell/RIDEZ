import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'RIDEZ',
  description: 'Phone-as-rally-navigator',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="classic-wrc">
      <body>{children}</body>
    </html>
  );
}
