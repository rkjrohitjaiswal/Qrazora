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
    <html lang="en">
      <body className="min-h-screen flex items-center justify-center bg-[#F7F8FC] px-4 text-[#17243A]">
        <div className="max-w-md w-full rounded-2xl border border-[#E8EDF5] bg-[#FFFFFF] p-8 text-center shadow-sm">
          <h1 className="text-xl font-semibold text-[#17243A]">Application Error</h1>
          <p className="mt-2 text-sm text-[#66758A]">
            An unexpected error occurred. Please reload or try again.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-6 rounded-xl bg-[#2457D6] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1D46B0]"
          >
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
