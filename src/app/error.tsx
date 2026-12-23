'use client';

import { useEffect } from 'react';
import { logError } from '@/lib/error-logger';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    logError({
      environment: 'client',
      location: `React Error Boundary${error.digest ? ` (digest:${error.digest})` : ''}`,
      error,
    });
  }, [error]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F7F8FC] px-4 text-[#17243A]">
      <div className="saas-card max-w-md w-full rounded-2xl p-8 text-center">
        <div className="mb-3 inline-block rounded-full border border-[#E8EDF5] bg-[#2457D6]/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#2457D6]">
          Qrazora
        </div>
        <h1 className="font-heading text-xl font-semibold text-[#17243A]">
          Something went wrong
        </h1>
        <p className="mt-2 text-sm text-[#66758A]">
          An unexpected rendering error occurred. Please try again.
        </p>
        <button
          type="button"
          onClick={reset}
          className="saas-btn-primary mt-6 rounded-xl px-5 py-2.5 text-sm"
        >
          Try Again
        </button>
      </div>
    </div>
  );
}
