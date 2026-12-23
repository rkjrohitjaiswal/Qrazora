'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  BarChart3,
  CreditCard,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  Receipt,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';

interface AdminShellProps {
  username: string;
  children: React.ReactNode;
}

export function AdminShell({ username, children }: AdminShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    window.location.assign('/admin/login');
  }

  const navItems = [
    { href: '/admin', label: 'Overview', icon: LayoutDashboard, exact: true },
    { href: '/admin/users', label: 'Users', icon: Users, exact: false },
    { href: '/admin/qrs', label: 'QR Codes', icon: QrCode, exact: false },
    { href: '/admin/subscriptions', label: 'Subscriptions', icon: CreditCard, exact: false },
    { href: '/admin/payments', label: 'Payments', icon: Receipt, exact: false },
    { href: '/admin/analytics', label: 'Analytics', icon: BarChart3, exact: false },
    { href: '/admin/settings', label: 'Platform Settings', icon: Settings, exact: false },
    { href: '/admin/audit-logs', label: 'Audit Logs', icon: FileText, exact: false },
  ];

  const sidebar = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <Link href="/admin" className="mb-6 flex items-center gap-3 px-2 py-1">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2457D6] text-white shadow-sm">
            <ShieldCheck className="h-5 w-5 stroke-[2.2]" />
          </div>
          <div>
            <div className="text-base font-bold tracking-tight text-[#17243A]">QRAZORA</div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#13A895]">
              Control Center
            </div>
          </div>
        </Link>

        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = item.exact
              ? pathname === item.href
              : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'border border-[#2457D6]/20 bg-[#2457D6]/10 text-[#2457D6] font-semibold'
                    : 'text-[#17243A]/70 hover:bg-[#F7F8FC] hover:text-[#17243A]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2 border-t border-[#E8EDF5] pt-4">
        <Link
          href="/dashboard"
          className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#17243A]/70 transition-colors hover:bg-[#F7F8FC] hover:text-[#2457D6]"
        >
          <Activity className="h-3.5 w-3.5" />
          <span>Customer Workspace</span>
        </Link>
        <div className="rounded-xl border border-[#E8EDF5] bg-[#F7F8FC] px-3 py-2 text-xs text-[#17243A]/65">
          Admin: <span className="font-semibold text-[#17243A]">{username}</span>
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
  );

  return (
    <div className="min-h-screen bg-[#F7F8FC] text-[#17243A] lg:flex">
      <aside className="hidden w-64 shrink-0 border-r border-[#E8EDF5] bg-[#FFFFFF] lg:block">
        <div className="sticky top-0 h-screen">{sidebar}</div>
      </aside>

      <div className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-[#E8EDF5] bg-[#FFFFFF]/95 px-4 backdrop-blur-md lg:hidden">
        <Link href="/admin" className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2457D6] text-white">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <span className="font-bold tracking-tight text-[#17243A]">QRAZORA ADMIN</span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open admin menu"
          className="rounded-lg border border-[#E8EDF5] bg-[#FFFFFF] p-2 text-[#17243A] hover:bg-[#F7F8FC]"
        >
          <Menu className="h-5 w-5" />
        </button>
      </div>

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
              aria-label="Close admin menu"
              className="absolute right-3 top-3 rounded-lg p-1.5 text-[#17243A]/60 hover:bg-[#F7F8FC] hover:text-[#17243A]"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebar}
          </div>
        </div>
      )}

      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
