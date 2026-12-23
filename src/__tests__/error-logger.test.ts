import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatQrazoraError, logError } from '@/lib/error-logger';
import { GET as healthGet } from '@/app/api/health/route';
import * as dbModule from '@/lib/db';

describe('Qrazora Centralized Error Logging', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('formats errors with the exact [QRAZORA ERROR] template and redacts all secret formats', () => {
    const err = new Error(
      [
        'URI mongodb+srv://admin:supersecret@cluster.mongodb.net/qrazora',
        'Header Authorization: Basic dXNlcjpwYXNz',
        'Header Cookie: qrazora_session=rawcookievalue123',
        'Bearer abc123token',
        'JSON {"password":"my-json-pass","secret":"my-json-sec","token":"my-json-tok","cookie":"my-json-cook"}',
        'Query password=querypass&token=querytok&secret=querysec&cookie=querycook',
      ].join(' | ')
    );
    const formatted = formatQrazoraError({
      environment: 'server',
      location: 'GET /api/health',
      error: err,
    });

    expect(formatted).toContain('[QRAZORA ERROR]');
    expect(formatted).toContain('Timestamp:');
    expect(formatted).toContain('Environment: server');
    expect(formatted).toContain('Location: GET /api/health');
    expect(formatted).toContain('mongodb+srv://[REDACTED]@cluster.mongodb.net/qrazora');
    expect(formatted).toContain('Authorization: [REDACTED]');
    expect(formatted).toContain('Cookie: [REDACTED]');
    expect(formatted).toContain('Bearer [REDACTED]');
    expect(formatted).toContain('"password":"[REDACTED]"');
    expect(formatted).toContain('"secret":"[REDACTED]"');
    expect(formatted).toContain('"token":"[REDACTED]"');
    expect(formatted).toContain('"cookie":"[REDACTED]"');
    expect(formatted).toContain('password=[REDACTED]');
    expect(formatted).toContain('token=[REDACTED]');
    expect(formatted).toContain('secret=[REDACTED]');
    expect(formatted).toContain('cookie=[REDACTED]');
    expect(formatted).toContain('Stack:');

    for (const secret of [
      'supersecret',
      'dXNlcjpwYXNz',
      'rawcookievalue123',
      'abc123token',
      'my-json-pass',
      'my-json-sec',
      'my-json-tok',
      'my-json-cook',
      'querypass',
      'querytok',
      'querysec',
      'querycook',
    ]) {
      expect(formatted).not.toContain(secret);
    }
  });

  it('deduplicates the same Error instance without suppressing distinct errors', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const sharedRenderError = new Error('Duplicate render failure');
    const separateError = new Error('Duplicate render failure');

    logError({ environment: 'client', location: '/ (window.error)', error: sharedRenderError });
    logError({ environment: 'client', location: 'React Error Boundary', error: sharedRenderError });
    logError({ environment: 'client', location: '/ (window.error)', error: separateError });

    expect(warnSpy).toHaveBeenCalledTimes(2);
  });

  it('logs controlled client-side uncaught error and unhandledrejection events as primitive strings via console.warn', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    // Simulate client window error handler behavior
    const clientErr = new Error('Controlled client render failure');
    logError({
      environment: 'client',
      location: '/ (window.error)',
      error: clientErr,
    });

    // Simulate unhandledrejection handler behavior
    const promiseErr = new Error('Controlled unhandled promise rejection');
    logError({
      environment: 'client',
      location: '/admin (unhandledrejection)',
      error: promiseErr,
    });

    expect(warnSpy).toHaveBeenCalledTimes(2);
    const firstLog = warnSpy.mock.calls[0]?.[0];
    const secondLog = warnSpy.mock.calls[1]?.[0];
    expect(typeof firstLog).toBe('string');
    expect(typeof secondLog).toBe('string');

    expect(firstLog).toContain('[QRAZORA ERROR]');
    expect(firstLog).toContain('Environment: client');
    expect(firstLog).toContain('Location: / (window.error)');
    expect(firstLog).toContain('Error: Controlled client render failure');

    expect(secondLog).toContain('[QRAZORA ERROR]');
    expect(secondLog).toContain('Environment: client');
    expect(secondLog).toContain('Location: /admin (unhandledrejection)');
    expect(secondLog).toContain('Error: Controlled unhandled promise rejection');
  });

  it('logs unexpected API route errors while preserving status codes and response format', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(dbModule, 'connectToDatabase').mockRejectedValueOnce(
      new Error('Controlled DB outage')
    );

    const response = await healthGet();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({ status: 'degraded', database: 'unavailable' });

    expect(warnSpy).toHaveBeenCalledTimes(1);
    const logOutput = String(warnSpy.mock.calls[0]?.[0] ?? '');
    expect(logOutput).toContain('[QRAZORA ERROR]');
    expect(logOutput).toContain('Environment: server');
    expect(logOutput).toContain('Location: GET /api/health');
    expect(logOutput).toContain('Error: Controlled DB outage');
    expect(logOutput).toContain('Stack:');
  });

  it('prevents infinite recursion when console.warn triggers logError re-entrancy', () => {
    let calls = 0;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {
      calls += 1;
      // Simulate a patched console method synchronously dispatching another error event
      logError({
        environment: 'client',
        location: '/dashboard (window.error)',
        error: new Error(`Nested error #${calls}`),
      });
    });

    expect(() =>
      logError({
        environment: 'client',
        location: '/dashboard',
        error: new Error('Original dashboard error'),
      })
    ).not.toThrow();

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(String(warnSpy.mock.calls[0]?.[0] ?? '')).toContain('Original dashboard error');
  });

  it('uses safe primitive fallback logger when console.warn or error getters throw', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {
      throw new Error('Patched console.warn failure');
    });
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    const throwingError = new Error('Initial');
    Object.defineProperty(throwingError, 'message', {
      get() {
        throw new Error('Getter explosion');
      },
    });

    expect(() =>
      logError({
        environment: 'server',
        location: '/dashboard',
        error: throwingError,
      })
    ).not.toThrow();

    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(typeof logSpy.mock.calls[0]?.[0]).toBe('string');
    expect(String(logSpy.mock.calls[0]?.[0] ?? '')).toContain('[QRAZORA ERROR]');
  });
});
