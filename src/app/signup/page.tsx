'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  QrCode,
  UserPlus,
} from 'lucide-react';

export default function SignupPage() {
  const [name, setName] = useState('');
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
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          (data && typeof data.error === 'string' && data.error) ||
            'Could not create account.'
        );
        setLoading(false);
        return;
      }

      window.location.assign('/dashboard');
    } catch {
      setError('Unable to reach the server. Please try again.');
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F7F8FC] px-4 py-12 text-[#17243A]">
      <Link href="/" className="mb-8 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2457D6] text-white shadow-sm">
          <QrCode className="h-5 w-5 stroke-[2.2]" />
        </div>
        <div>
          <div className="font-heading text-xl font-bold tracking-tight text-[#17243A]">
            QRAZORA
          </div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#13A895]">
            Make Every Scan Count
          </div>
        </div>
      </Link>

      <div className="saas-card w-full max-w-md rounded-2xl p-8">
        <div className="mb-6 flex items-center gap-2.5">
          <UserPlus className="h-5 w-5 text-[#2457D6]" />
          <h1 className="font-heading text-xl font-semibold text-[#17243A]">
            Create your account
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
              htmlFor="signup-name"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#66758A]"
            >
              Full Name
            </label>
            <input
              id="signup-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={2}
              autoComplete="name"
              placeholder="Rohit Jaiswal"
              className="saas-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="signup-email"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#66758A]"
            >
              Email Address
            </label>
            <input
              id="signup-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              placeholder="you@company.com"
              className="saas-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="signup-password"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#66758A]"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="signup-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Min 8 chars, upper, lower & digit"
                className="saas-input w-full py-2.5 pl-3.5 pr-11 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 flex items-center justify-center px-3 text-[#66758A] hover:text-[#2457D6]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="saas-btn-primary mt-2 flex w-full items-center justify-center gap-2 px-4 py-2.5 text-sm"
          >
            <UserPlus className="h-4 w-4" />
            <span>{loading ? 'Creating account...' : 'Create Free Account'}</span>
          </button>
        </form>

        <div className="mt-6 space-y-2 text-center text-xs text-[#66758A]">
          <div>
            Already have an account?{' '}
            <Link href="/login" className="font-semibold text-[#2457D6] hover:underline">
              Sign in
            </Link>
          </div>
          <div>
            <Link href="/" className="hover:text-[#2457D6]">
              &larr; Back to QR Studio
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
