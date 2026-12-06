'use client';

import { useEffect } from 'react';
import { logError } from '@/lib/error-logger';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    logError({
      environment: 'client',
      location: `Global React Error Boundary${error.digest ? ` (digest:${error.digest})` : ''}`,
      error,
    });
  }, [error]);

  return (
    <html lang="en" className="dark">
      <body className="min-h-screen flex items-center justify-center bg-[#090A0C] px-4 text-[#F3F0ED]">
        <div className="max-w-md w-full rounded-2xl border border-[#E87945]/30 bg-[#151619] p-8 text-center">
          <h1 className="text-xl font-semibold">Application Error</h1>
          <p className="mt-2 text-sm text-[#F3F0ED]/70">
            An unexpected error occurred. Please reload or try again.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-6 rounded-xl bg-[#E87945] px-5 py-2.5 text-sm font-semibold text-[#090A0C]"
          >
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
