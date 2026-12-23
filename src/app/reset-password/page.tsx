'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  QrCode,
} from 'lucide-react';

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!token) {
      setError('Reset token is missing from the URL.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          (data && typeof data.error === 'string' && data.error) ||
            'Unable to reset password.'
        );
        setLoading(false);
        return;
      }

      setDone(true);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="saas-card w-full max-w-md rounded-2xl p-8">
      <div className="mb-4 flex items-center gap-2.5">
        <KeyRound className="h-5 w-5 text-[#2457D6]" />
        <h1 className="font-heading text-xl font-semibold text-[#17243A]">
          Set a new password
        </h1>
      </div>

      {done ? (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-[#13A895]/30 bg-[#E6F7EF] p-4 text-sm text-[#17243A]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#13A895]" />
            <span>
              Your password has been updated and all previous sessions have been signed out.
            </span>
          </div>
          <Link
            href="/login"
            className="saas-btn-primary flex w-full items-center justify-center px-4 py-2.5 text-sm"
          >
            Sign In with New Password
          </Link>
        </div>
      ) : (
        <>
          {error && (
            <div
              role="alert"
              className="mb-4 flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="reset-password"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#66758A]"
              >
                New Password
              </label>
              <div className="relative">
                <input
                  id="reset-password"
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

            <div>
              <label
                htmlFor="reset-confirm"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#66758A]"
              >
                Confirm Password
              </label>
              <input
                id="reset-confirm"
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={8}
                autoComplete="new-password"
                className="saas-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="saas-btn-primary flex w-full items-center justify-center px-4 py-2.5 text-sm"
            >
              {loading ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </>
      )}
    </div>
  );
}

export default function ResetPasswordPage() {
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
            Account Recovery
          </div>
        </div>
      </Link>
      <Suspense
        fallback={
          <div className="saas-card w-full max-w-md rounded-2xl p-8 text-center text-sm text-[#66758A]">
            Loading...
          </div>
        }
      >
        <ResetPasswordForm />
      </Suspense>
    </div>
  );
}
