import './globals.css';
import type { ReactNode } from 'react';
import type { Viewport } from 'next';

// the page reaches under the rounded corners and the home bar of a phone; the screens keep their buttons clear of them
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };
export const metadata = { title: 'SunCraft3D', description: 'Solar plant layout planner' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
