import type { ReactNode } from 'react';
import '../public/styles/concept-c.css';

export const metadata = {
  title: 'frens. — Your people. Your vibe.',
  description:
    'Friendship-first real-time private messaging, spontaneous camera Drops, and 24-hour Moments without social popularity pressure.',
  manifest: '/manifest.webmanifest',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
