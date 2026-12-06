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
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const sharedRenderError = new Error('Duplicate render failure');
    const separateError = new Error('Duplicate render failure');

    logError({ environment: 'client', location: '/ (window.error)', error: sharedRenderError });
    logError({ environment: 'client', location: 'React Error Boundary', error: sharedRenderError });
    logError({ environment: 'client', location: '/ (window.error)', error: separateError });

    expect(errorSpy).toHaveBeenCalledTimes(2);
  });

  it('logs controlled client-side uncaught error and unhandledrejection events via console.error', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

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

    expect(errorSpy).toHaveBeenCalledTimes(2);
    const firstLog = String(errorSpy.mock.calls[0]?.[0] ?? '');
    const secondLog = String(errorSpy.mock.calls[1]?.[0] ?? '');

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
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(dbModule, 'connectToDatabase').mockRejectedValueOnce(
      new Error('Controlled DB outage')
    );

    const response = await healthGet();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({ status: 'degraded', database: 'unavailable' });

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const logOutput = String(errorSpy.mock.calls[0]?.[0] ?? '');
    expect(logOutput).toContain('[QRAZORA ERROR]');
    expect(logOutput).toContain('Environment: server');
    expect(logOutput).toContain('Location: GET /api/health');
    expect(logOutput).toContain('Error: Controlled DB outage');
    expect(logOutput).toContain('Stack:');
  });
});
