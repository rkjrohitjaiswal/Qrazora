export type LogEnvironment = 'client' | 'server';

export interface LogErrorOptions {
  environment?: LogEnvironment;
  location: string;
  error: unknown;
}

const loggedErrorObjects = new WeakSet<object>();
let isLogging = false;

function sanitizeText(input: string): string {
  return input
    .replace(/mongodb(\+srv)?:\/\/[^\s@]+@/gi, 'mongodb$1://[REDACTED]@')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/\b(authorization|cookie|set-cookie)\s*:\s*([^\r\n|]+)/gi, '$1: [REDACTED]')
    .replace(/"(password|secret|token|cookie)"\s*:\s*"([^"]*)"/gi, '"$1":"[REDACTED]"')
    .replace(/(password|secret|token|cookie)=([^\s&;]+)/gi, '$1=[REDACTED]');
}

function safeReadStringProp(obj: object, key: string): string | undefined {
  try {
    const val = (obj as Record<string, unknown>)[key];
    return typeof val === 'string' ? val : undefined;
  } catch {
    return undefined;
  }
}

function extractErrorDetails(error: unknown): { message: string; stack: string } {
  if (error instanceof Error) {
    const rawMessage = safeReadStringProp(error, 'message') || safeReadStringProp(error, 'name') || 'Unknown Error';
    const rawStack = safeReadStringProp(error, 'stack');
    return {
      message: sanitizeText(rawMessage),
      stack: rawStack ? sanitizeText(rawStack) : '(no stack trace)',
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
      message: sanitizeText(JSON.stringify(error) ?? String(error)),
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

function writeFallbackError(formatted: string): void {
  try {
    if (typeof console !== 'undefined' && typeof console.log === 'function') {
      console.log(formatted);
    }
  } catch {
    // Never allow fallback logging to throw and crash the application
  }
}

export function logError(options: LogErrorOptions): void {
  if (isLogging) {
    return;
  }

  if (options.error !== null && typeof options.error === 'object') {
    if (loggedErrorObjects.has(options.error)) {
      return;
    }
    loggedErrorObjects.add(options.error);
  }

  const isServer =
    (options.environment ?? (typeof window === 'undefined' ? 'server' : 'client')) === 'server';

  isLogging = true;
  try {
    let formatted: string;
    try {
      formatted = formatQrazoraError(options);
    } catch {
      formatted = `[QRAZORA ERROR]\nEnvironment: ${isServer ? 'server' : 'client'}\nLocation: ${String(options.location)}\nError: [Error formatting failed]`;
    }

    try {
      if (typeof console !== 'undefined' && typeof console.warn === 'function') {
        console.warn(formatted);
      } else {
        writeFallbackError(formatted);
      }
    } catch {
      writeFallbackError(formatted);
    }
  } finally {
    isLogging = false;
  }
}
