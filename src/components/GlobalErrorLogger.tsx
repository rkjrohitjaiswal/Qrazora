'use client';

import { useEffect } from 'react';
import { logError } from '@/lib/error-logger';

export function GlobalErrorLogger() {
  useEffect(() => {
    function handleWindowError(event: ErrorEvent) {
      logError({
        environment: 'client',
        location: `${window.location.pathname} (window.error)`,
        error: event.error ?? event.message ?? 'Uncaught window error',
      });
    }

    function handleUnhandledRejection(event: PromiseRejectionEvent) {
      logError({
        environment: 'client',
        location: `${window.location.pathname} (unhandledrejection)`,
        error: event.reason ?? 'Unhandled promise rejection',
      });
    }

    window.addEventListener('error', handleWindowError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);

    return () => {
      window.removeEventListener('error', handleWindowError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, []);

  return null;
}
