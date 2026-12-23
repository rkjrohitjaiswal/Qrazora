'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  LogIn,
  Menu,
  QrCode,
  ShieldCheck,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import type { UserRole } from '@/models/User';

interface NavbarProps {
  isAuthenticated: boolean;
  role?: UserRole;
  theme?: 'light' | 'studio';
}

export function Navbar({ isAuthenticated, role, theme = 'light' }: NavbarProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const isStudio = theme === 'studio';

  const headerClass = isStudio
    ? 'border-[#303B4D] bg-[#10141D]/90'
    : 'border-[#E8EDF5] bg-[#FFFFFF]/95';
  const brandTitleClass = isStudio ? 'text-[#F4F7FC]' : 'text-[#17243A]';
  const activeLinkClass = isStudio
    ? 'border border-[#2457D6]/40 bg-[#1B2230] text-[#F4F7FC]'
    : 'border border-[#2457D6]/20 bg-[#2457D6]/10 text-[#2457D6]';
  const idleLinkClass = isStudio
    ? 'text-[#A7B3C5] hover:bg-[#1B2230]/80 hover:text-[#F4F7FC]'
    : 'text-[#66758A] hover:bg-[#F7F8FC] hover:text-[#17243A]';
  const mobileDrawerClass = isStudio
    ? 'border-[#303B4D] bg-[#10141D]'
    : 'border-[#E8EDF5] bg-[#FFFFFF]';
  const mobileToggleClass = isStudio
    ? 'border-[#303B4D] bg-[#1B2230] text-[#F4F7FC]'
    : 'border-[#E8EDF5] bg-[#FFFFFF] text-[#17243A]';

  return (
    <header className={`no-print sticky top-0 z-40 border-b backdrop-blur-md ${headerClass}`}>
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="group flex shrink-0 items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2457D6] text-white shadow-sm transition-transform group-hover:scale-105">
            <QrCode className="h-5 w-5 stroke-[2.2]" />
          </div>
          <div className="flex flex-col">
            <span className={`font-heading text-lg font-bold tracking-tight whitespace-nowrap ${brandTitleClass}`}>
              QRAZORA
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#13A895] whitespace-nowrap">
              QR Studio
            </span>
          </div>
        </Link>

        {/* Desktop & Tablet Navigation */}
        <nav className="hidden items-center gap-2 sm:flex sm:gap-3">
          <Link
            href="/"
            className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
              pathname === '/' ? activeLinkClass : idleLinkClass
            }`}
          >
            <Sparkles className="h-4 w-4 shrink-0 text-[#13A895]" />
            <span>QR Studio</span>
          </Link>

          <Link
            href="/pricing"
            className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
              pathname === '/pricing' ? activeLinkClass : idleLinkClass
            }`}
          >
            <span>Pricing</span>
          </Link>

          {isAuthenticated ? (
            <>
              <Link
                href="/dashboard"
                className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
                  pathname.startsWith('/dashboard') ? activeLinkClass : idleLinkClass
                }`}
              >
                <LayoutDashboard className="h-4 w-4 shrink-0" />
                <span>Dashboard</span>
              </Link>

              {role === 'admin' && (
                <Link
                  href="/admin"
                  className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
                    pathname.startsWith('/admin') ? activeLinkClass : idleLinkClass
                  }`}
                >
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[#13A895]" />
                  <span>Admin</span>
                </Link>
              )}
            </>
          ) : (
            <>
              <Link
                href="/login"
                className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
                  pathname === '/login' ? activeLinkClass : idleLinkClass
                }`}
              >
                <LogIn className="h-4 w-4 shrink-0" />
                <span>Sign In</span>
              </Link>
              <Link
                href="/signup"
                className="saas-btn-primary flex shrink-0 items-center gap-2 whitespace-nowrap px-3.5 py-2 text-sm"
              >
                <UserPlus className="h-4 w-4 shrink-0" />
                <span>Get Started</span>
              </Link>
            </>
          )}
        </nav>

        {/* Mobile Controls (<640px) */}
        <div className="flex items-center gap-2 sm:hidden">
          {!isAuthenticated ? (
            <Link
              href="/signup"
              className="saas-btn-primary inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-1.5 text-xs"
            >
              <span>Get Started</span>
            </Link>
          ) : (
            <Link
              href="/dashboard"
              className="saas-btn-primary inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-1.5 text-xs"
            >
              <span>Dashboard</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${mobileToggleClass}`}
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Navigation */}
      {mobileOpen && (
        <nav
          aria-label="Mobile Navigation"
          className={`border-t px-4 py-3 sm:hidden ${mobileDrawerClass}`}
        >
          <div className="flex flex-col gap-1.5">
            <Link
              href="/"
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-2.5 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                pathname === '/' ? activeLinkClass : idleLinkClass
              }`}
            >
              <Sparkles className="h-4 w-4 shrink-0 text-[#13A895]" />
              <span>QR Studio</span>
            </Link>
            <Link
              href="/pricing"
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-2.5 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                pathname === '/pricing' ? activeLinkClass : idleLinkClass
              }`}
            >
              <span>Pricing</span>
            </Link>
            {isAuthenticated ? (
              <>
                <Link
                  href="/dashboard"
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2.5 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                    pathname.startsWith('/dashboard') ? activeLinkClass : idleLinkClass
                  }`}
                >
                  <LayoutDashboard className="h-4 w-4 shrink-0" />
                  <span>Dashboard</span>
                </Link>
                {role === 'admin' && (
                  <Link
                    href="/admin"
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-2.5 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                      pathname.startsWith('/admin') ? activeLinkClass : idleLinkClass
                    }`}
                  >
                    <ShieldCheck className="h-4 w-4 shrink-0 text-[#13A895]" />
                    <span>Admin Console</span>
                  </Link>
                )}
              </>
            ) : (
              <Link
                href="/login"
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2.5 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                  pathname === '/login' ? activeLinkClass : idleLinkClass
                }`}
              >
                <LogIn className="h-4 w-4 shrink-0" />
                <span>Sign In</span>
              </Link>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
