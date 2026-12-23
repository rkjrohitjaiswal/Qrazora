import type { Metadata } from 'next';
import { Geist_Mono, Inter, Space_Grotesk } from 'next/font/google';
import './globals.css';
import { GlobalErrorLogger } from '@/components/GlobalErrorLogger';

const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
});

const spaceGrotesk = Space_Grotesk({
  variable: '--font-space-grotesk',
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
      className={`${inter.variable} ${spaceGrotesk.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#F7F8FC] text-[#17243A] selection:bg-[#2457D6]/15 selection:text-[#17243A]">
        <GlobalErrorLogger />
        {children}
      </body>
    </html>
  );
}
