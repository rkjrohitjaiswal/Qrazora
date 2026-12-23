'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  Lock,
  Mail,
  QrCode,
  ShieldCheck,
} from 'lucide-react';

export default function AdminLoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          (data && typeof data.error === 'string' && data.error) ||
            'Invalid email or password.'
        );
        setLoading(false);
        return;
      }

      window.location.assign('/admin');
    } catch {
      setError('Unable to reach the authentication server. Please try again.');
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F7F8FC] px-4 text-[#17243A]">
      <Link href="/" className="mb-8 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2457D6] text-white shadow-sm">
          <QrCode className="h-5 w-5 stroke-[2.2]" />
        </div>
        <div>
          <div className="font-heading text-xl font-bold tracking-tight text-[#17243A]">
            QRAZORA
          </div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#13A895]">
            Admin Console
          </div>
        </div>
      </Link>

      <div className="saas-card w-full max-w-md rounded-2xl p-8">
        <div className="mb-6 flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5 text-[#2457D6]" />
          <h1 className="font-heading text-xl font-semibold text-[#17243A]">
            Admin Sign In
          </h1>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="admin-email"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#66758A]"
            >
              Administrator Email
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#66758A]" />
              <input
                id="admin-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                placeholder="admin@yourdomain.com"
                className="saas-input w-full py-2.5 pl-10 pr-3.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#66758A]"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#66758A]" />
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                placeholder="••••••••••••"
                className="saas-input w-full py-2.5 pl-10 pr-11 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 flex items-center justify-center px-3 text-[#66758A] transition-colors hover:text-[#2457D6] focus:outline-none focus:text-[#2457D6]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="saas-btn-primary mt-2 flex w-full items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold"
          >
            <Lock className="h-4 w-4" />
            <span>{loading ? 'Signing in...' : 'Sign In to Admin Console'}</span>
          </button>
        </form>

        <div className="mt-6 text-center">
          <Link
            href="/"
            className="text-xs font-medium text-[#66758A] transition-colors hover:text-[#2457D6]"
          >
            &larr; Back to Qrazora Studio
          </Link>
        </div>
      </div>
    </div>
  );
}
