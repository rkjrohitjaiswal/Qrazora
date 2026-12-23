'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, Mail, QrCode } from 'lucide-react';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          (data && typeof data.error === 'string' && data.error) ||
            'Unable to process request.'
        );
        setLoading(false);
        return;
      }

      setSubmitted(true);
    } catch {
      setError('Network error. Please try again.');
    } finally {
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
            Account Recovery
          </div>
        </div>
      </Link>

      <div className="saas-card w-full max-w-md rounded-2xl p-8">
        <div className="mb-4 flex items-center gap-2.5">
          <Mail className="h-5 w-5 text-[#2457D6]" />
          <h1 className="font-heading text-xl font-semibold text-[#17243A]">
            Reset your password
          </h1>
        </div>

        {submitted ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-[#13A895]/30 bg-[#E6F7EF] p-4 text-sm text-[#17243A]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#13A895]" />
              <span>
                If an account exists for <strong>{email}</strong>, a password reset link has been sent.
                The link expires in 1 hour.
              </span>
            </div>
            <Link
              href="/login"
              className="block text-center text-xs font-semibold text-[#2457D6] hover:underline"
            >
              Return to Sign In
            </Link>
          </div>
        ) : (
          <>
            <p className="mb-5 text-sm text-[#66758A]">
              Enter your account email and we&apos;ll send you a one-time password reset link.
            </p>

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
                  htmlFor="forgot-email"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#66758A]"
                >
                  Email Address
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  placeholder="you@company.com"
                  className="saas-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="saas-btn-primary flex w-full items-center justify-center px-4 py-2.5 text-sm"
              >
                {loading ? 'Sending...' : 'Send Reset Link'}
              </button>
            </form>

            <div className="mt-6 text-center text-xs text-[#66758A]">
              <Link href="/login" className="hover:text-[#2457D6]">
                &larr; Back to Sign In
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
