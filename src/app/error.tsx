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
    <div className="min-h-screen flex items-center justify-center bg-[#090A0C] px-4 text-[#F3F0ED]">
      <div className="copper-panel max-w-md w-full rounded-2xl p-8 text-center">
        <div className="mb-3 inline-block rounded-full border border-[#E87945]/40 bg-[#E87945]/10 px-3 py-1 text-xs font-medium uppercase tracking-wider text-[#E87945]">
          Qrazora
        </div>
        <h1 className="text-xl font-semibold">Something went wrong</h1>
        <p className="mt-2 text-sm text-[#F3F0ED]/70">
          An unexpected rendering error occurred. Please try again.
        </p>
        <button
          type="button"
          onClick={reset}
          className="copper-btn mt-6 rounded-xl px-5 py-2.5 text-sm"
        >
          Try Again
        </button>
      </div>
    </div>
  );
}
