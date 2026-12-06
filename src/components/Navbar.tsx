'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { QrCode, ShieldCheck, Sparkles } from 'lucide-react';

interface NavbarProps {
  isAuthenticated: boolean;
}

export function Navbar({ isAuthenticated }: NavbarProps) {
  const pathname = usePathname();

  return (
    <header className="no-print sticky top-0 z-40 border-b border-[#E87945]/20 bg-[#090A0C]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-3 group">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#E87945] to-[#A84E32] text-[#090A0C] shadow-[0_0_18px_rgba(232,121,69,0.45)] transition-transform group-hover:scale-105">
            <QrCode className="h-5 w-5 stroke-[2.2]" />
          </div>
          <div className="flex flex-col">
            <span className="text-lg font-bold tracking-tight text-[#F3F0ED]">
              QRAZORA
            </span>
            <span className="text-[10px] font-medium uppercase tracking-[0.2em] text-[#E87945]">
              Dynamic QR Studio
            </span>
          </div>
        </Link>

        <nav className="flex items-center gap-2 sm:gap-3">
          <Link
            href="/"
            className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
              pathname === '/'
                ? 'bg-[#151619] text-[#E87945] border border-[#E87945]/35 shadow-[0_0_16px_rgba(232,121,69,0.15)]'
                : 'text-[#F3F0ED]/75 hover:text-[#F3F0ED] hover:bg-[#151619]/70'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            <span>QR Studio</span>
          </Link>

          <Link
            href="/admin"
            className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
              pathname.startsWith('/admin')
                ? 'bg-[#151619] text-[#E87945] border border-[#E87945]/35 shadow-[0_0_16px_rgba(232,121,69,0.15)]'
                : 'text-[#F3F0ED]/75 hover:text-[#F3F0ED] hover:bg-[#151619]/70'
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            <span>{isAuthenticated ? 'Admin Console' : 'Admin Login'}</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
