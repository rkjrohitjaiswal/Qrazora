import type { Instrumentation } from 'next';
import { logError } from '@/lib/error-logger';

export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
  context
) => {
  logError({
    environment: 'server',
    location: `${request.method} ${request.path} (${context.routerKind}:${context.routeType})`,
    error: err,
  });
};
