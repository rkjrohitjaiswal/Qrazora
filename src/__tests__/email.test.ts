import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getEmailProvider, setEmailProviderForTests } from '@/lib/email';

describe('Resend EmailProvider Reliability', () => {
  const origKey = process.env.RESEND_API_KEY;
  const origFrom = process.env.EMAIL_FROM;

  beforeEach(() => {
    setEmailProviderForTests(null);
    process.env.RESEND_API_KEY = 're_test_mock_key_12345';
    process.env.EMAIL_FROM = 'Qrazora <noreply@qrazora.rohitkumarjaiswal.in>';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (origKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = origKey;
    if (origFrom === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = origFrom;
  });

  it('sends verification email successfully with 8s AbortSignal timeout and EMAIL_FROM', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'email_123' }), { status: 200 }));

    const result = await getEmailProvider().sendVerificationEmail({
      to: 'user@example.com',
      name: 'Alice',
      verificationUrl: 'https://qrazora.rohitkumarjaiswal.in/verify-email?token=tok123',
    });

    expect(result).toEqual({ sent: true, provider: 'resend' });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe('https://api.resend.com/emails');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    const parsedBody = JSON.parse(String(init?.body));
    expect(parsedBody.from).toBe('Qrazora <noreply@qrazora.rohitkumarjaiswal.in>');
    expect(parsedBody.to).toEqual(['user@example.com']);
  });

  it('returns safe failure on HTTP error without leaking provider response body', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'sensitive internal detail' }), { status: 500 })
    );

    const result = await getEmailProvider().sendPasswordResetEmail({
      to: 'user@example.com',
      name: 'Alice',
      resetUrl: 'https://qrazora.rohitkumarjaiswal.in/reset-password?token=secret_tok',
    });

    expect(result).toEqual({
      sent: false,
      provider: 'resend',
      reason: 'Provider returned HTTP 500.',
    });
    expect(JSON.stringify(result)).not.toContain('sensitive internal detail');
    expect(JSON.stringify(result)).not.toContain('secret_tok');
    expect(JSON.stringify(result)).not.toContain('re_test_mock_key_12345');
  });

  it('catches network errors safely without throwing', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('fetch failed'));

    const result = await getEmailProvider().sendVerificationEmail({
      to: 'user@example.com',
      name: 'Alice',
      verificationUrl: 'https://qrazora.rohitkumarjaiswal.in/verify-email?token=secret_tok',
    });

    expect(result).toEqual({
      sent: false,
      provider: 'resend',
      reason: 'Email provider request failed.',
    });
  });

  it('catches timeout errors safely without throwing', async () => {
    const timeoutErr = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(timeoutErr);

    const result = await getEmailProvider().sendPasswordResetEmail({
      to: 'user@example.com',
      name: 'Alice',
      resetUrl: 'https://qrazora.rohitkumarjaiswal.in/reset-password?token=secret_tok',
    });

    expect(result).toEqual({
      sent: false,
      provider: 'resend',
      reason: 'Email provider request timed out.',
    });
  });
});
