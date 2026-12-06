import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';
import { GlobalErrorLogger } from '@/components/GlobalErrorLogger';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'Qrazora — Dynamic QR Studio & Redirect Engine',
  description:
    'Production-ready dynamic QR code studio and permanent redirect engine for visiting cards and brand assets.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased dark`}
    >
      <body className="min-h-full flex flex-col bg-[#090A0C] text-[#F3F0ED] selection:bg-[#E87945]/30 selection:text-[#F3F0ED]">
        <GlobalErrorLogger />
        {children}
      </body>
    </html>
  );
}
