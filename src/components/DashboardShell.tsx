'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  CreditCard,
  Folder,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { UserRole } from '@/models/User';

interface DashboardShellProps {
  name: string;
  email: string;
  role: UserRole;
  planLabel: string;
  qrCount: number;
  maxQrCodes: number;
  children: React.ReactNode;
}

export function DashboardShell({
  name,
  email,
  role,
  planLabel,
  qrCount,
  maxQrCodes,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const usagePercent = Math.min(100, Math.round((qrCount / Math.max(1, maxQrCodes)) * 100));

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    window.location.assign('/login');
  }

  const navLinks = [
    {
      href: '/dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      active: pathname === '/dashboard',
    },
    {
      href: '/dashboard#qr-library',
      label: 'My QRs',
      icon: QrCode,
      active: false,
    },
    {
      href: '/dashboard#folders',
      label: 'Folders',
      icon: Folder,
      active: false,
    },
    {
      href: '/dashboard/analytics',
      label: 'Analytics',
      icon: BarChart3,
      active:
        pathname.startsWith('/dashboard/analytics') ||
        pathname.startsWith('/dashboard/qr/'),
    },
    {
      href: '/dashboard/billing',
      label: 'Billing',
      icon: CreditCard,
      active: pathname.startsWith('/dashboard/billing'),
    },
    {
      href: '/dashboard/settings',
      label: 'Settings',
      icon: Settings,
      active: pathname.startsWith('/dashboard/settings'),
    },
    {
      href: '/',
      label: 'QR Studio',
      icon: Sparkles,
      active: pathname === '/',
    },
  ];

  if (role === 'admin') {
    navLinks.push({
      href: '/admin',
      label: 'Admin Console',
      icon: ShieldCheck,
      active: pathname.startsWith('/admin'),
    });
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <Link href="/dashboard" className="mb-7 flex items-center gap-3 px-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2457D6] text-white shadow-sm">
            <QrCode className="h-5 w-5 stroke-[2.2]" />
          </div>
          <div>
            <div className="text-base font-bold tracking-tight text-[#17243A]">
              Qrazora
            </div>
            <div className="text-[11px] font-medium text-[#13A895]">
              Dynamic QR SaaS
            </div>
          </div>
        </Link>

        <nav className="space-y-1" aria-label="Customer Workspace Navigation">
          {navLinks.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href + item.label}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  item.active
                    ? 'bg-[#2457D6]/10 text-[#2457D6]'
                    : 'text-[#17243A]/75 hover:bg-[#F7F8FC] hover:text-[#17243A]'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    item.active ? 'text-[#2457D6]' : 'text-[#17243A]/55'
                  }`}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-4">
        <div className="rounded-xl border border-[#E8EDF5] bg-[#F7F8FC] p-3.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#17243A]">{planLabel} Plan</span>
            <span className="font-mono text-[#17243A]/70">
              {qrCount}/{maxQrCodes} QRs
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E8EDF5]">
            <div
              className="h-full rounded-full bg-[#2457D6] transition-all"
              style={{ width: `${usagePercent}%` }}
            />
          </div>
          <Link
            href="/dashboard/billing"
            className="mt-2.5 block text-[11px] font-semibold text-[#2457D6] hover:underline"
          >
            Manage Plan & Usage &rarr;
          </Link>
        </div>

        <div className="border-t border-[#E8EDF5] pt-3">
          <div className="mb-2 px-2">
            <div className="truncate text-sm font-semibold text-[#17243A]">{name}</div>
            {email && (
              <div className="truncate text-xs text-[#17243A]/60">{email}</div>
            )}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-[#17243A]/75 transition-colors hover:bg-red-50 hover:text-red-600"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F8FC] text-[#17243A] lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-[#E8EDF5] bg-[#FFFFFF] lg:block">
        <div className="sticky top-0 h-screen overflow-y-auto">{sidebarContent}</div>
      </aside>

      {/* Mobile Top Bar */}
      <div className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-[#E8EDF5] bg-[#FFFFFF]/95 px-4 backdrop-blur-md lg:hidden">
        <Link href="/dashboard" className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2457D6] text-white">
            <QrCode className="h-4 w-4 stroke-[2.2]" />
          </div>
          <span className="text-base font-bold tracking-tight text-[#17243A]">
            Qrazora
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation menu"
          className="rounded-lg border border-[#E8EDF5] bg-[#FFFFFF] p-2 text-[#17243A]"
        >
          <Menu className="h-5 w-5" />
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#17243A]/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-72 border-r border-[#E8EDF5] bg-[#FFFFFF] shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-3 rounded-lg p-1.5 text-[#17243A]/60 hover:bg-[#F7F8FC] hover:text-[#17243A]"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
