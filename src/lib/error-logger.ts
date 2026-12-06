export type LogEnvironment = 'client' | 'server';

export interface LogErrorOptions {
  environment?: LogEnvironment;
  location: string;
  error: unknown;
}

const loggedErrorObjects = new WeakSet<object>();

function sanitizeText(input: string): string {
  return input
    .replace(/mongodb(\+srv)?:\/\/[^\s@]+@/gi, 'mongodb$1://[REDACTED]@')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/\b(authorization|cookie|set-cookie)\s*:\s*([^\r\n|]+)/gi, '$1: [REDACTED]')
    .replace(/"(password|secret|token|cookie)"\s*:\s*"([^"]*)"/gi, '"$1":"[REDACTED]"')
    .replace(/(password|secret|token|cookie)=([^\s&;]+)/gi, '$1=[REDACTED]');
}

function extractErrorDetails(error: unknown): { message: string; stack: string } {
  if (error instanceof Error) {
    return {
      message: sanitizeText(error.message || error.name || 'Unknown Error'),
      stack: error.stack ? sanitizeText(error.stack) : '(no stack trace)',
    };
  }
  if (typeof error === 'string') {
    return {
      message: sanitizeText(error),
      stack: '(no stack trace)',
    };
  }
  try {
    return {
      message: sanitizeText(JSON.stringify(error)),
      stack: '(no stack trace)',
    };
  } catch {
    return {
      message: 'Unserializable error',
      stack: '(no stack trace)',
    };
  }
}

export function formatQrazoraError(options: LogErrorOptions): string {
  const env: LogEnvironment =
    options.environment ?? (typeof window === 'undefined' ? 'server' : 'client');
  const timestamp = new Date().toISOString();
  const { message, stack } = extractErrorDetails(options.error);

  return [
    '[QRAZORA ERROR]',
    `Timestamp: ${timestamp}`,
    `Environment: ${env}`,
    `Location: ${options.location}`,
    `Error: ${message}`,
    `Stack: ${stack}`,
  ].join('\n');
}

export function logError(options: LogErrorOptions): void {
  if (options.error !== null && typeof options.error === 'object') {
    if (loggedErrorObjects.has(options.error)) {
      return;
    }
    loggedErrorObjects.add(options.error);
  }
  console.error(formatQrazoraError(options));
}
