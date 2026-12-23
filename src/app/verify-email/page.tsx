'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AlertTriangle, CheckCircle2, QrCode, RefreshCw } from 'lucide-react';

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    token ? 'loading' : 'error'
  );
  const [message, setMessage] = useState(
    token ? 'Verifying your email address...' : 'Verification token is missing.'
  );

  useEffect(() => {
    if (!token) return;
    let active = true;

    async function verify() {
      try {
        const res = await fetch('/api/auth/verify-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        });
        const data = await res.json().catch(() => null);
        if (!active) return;

        if (res.ok) {
          setStatus('success');
          setMessage('Your email address has been verified.');
        } else {
          setStatus('error');
          setMessage(
            (data && typeof data.error === 'string' && data.error) ||
              'Verification link is invalid or has expired.'
          );
        }
      } catch {
        if (!active) return;
        setStatus('error');
        setMessage('Unable to verify email right now.');
      }
    }

    verify();
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <div className="saas-card w-full max-w-md rounded-2xl p-8 text-center">
      {status === 'loading' && (
        <div className="flex flex-col items-center gap-3">
          <RefreshCw className="h-8 w-8 animate-spin text-[#2457D6]" />
          <h1 className="font-heading text-xl font-semibold text-[#17243A]">
            Verifying Email
          </h1>
          <p className="text-sm text-[#66758A]">{message}</p>
        </div>
      )}

      {status === 'success' && (
        <div className="flex flex-col items-center gap-4">
          <CheckCircle2 className="h-10 w-10 text-[#13A895]" />
          <h1 className="font-heading text-xl font-semibold text-[#17243A]">
            Email Verified
          </h1>
          <p className="text-sm text-[#66758A]">{message}</p>
          <Link
            href="/dashboard"
            className="saas-btn-primary mt-2 w-full px-4 py-2.5 text-sm"
          >
            Go to Dashboard
          </Link>
        </div>
      )}

      {status === 'error' && (
        <div className="flex flex-col items-center gap-4">
          <AlertTriangle className="h-10 w-10 text-red-600" />
          <h1 className="font-heading text-xl font-semibold text-[#17243A]">
            Verification Failed
          </h1>
          <p className="text-sm text-[#66758A]">{message}</p>
          <Link
            href="/dashboard"
            className="saas-btn-secondary px-4 py-2.5 text-sm text-[#2457D6]"
          >
            Go to Dashboard
          </Link>
        </div>
      )}
    </div>
  );
}

export default function VerifyEmailPage() {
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
            Email Verification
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
        <VerifyEmailContent />
      </Suspense>
    </div>
  );
}
