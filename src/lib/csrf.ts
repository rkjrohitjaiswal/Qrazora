import { NextRequest, NextResponse } from 'next/server';

/**
 * Validates that browser-originated state-changing requests match the application host.
 * Requests without an Origin header (e.g., server-to-server or Vitest) are permitted.
 */
export function verifySameOrigin(request: NextRequest): NextResponse | null {
  const origin = request.headers.get('origin');
  if (!origin) return null;

  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();

  try {
    const originHost = new URL(origin).host.toLowerCase();
    if (host && originHost === host.toLowerCase()) {
      return null;
    }
    if (appUrl) {
      const configuredHost = new URL(appUrl).host.toLowerCase();
      if (originHost === configuredHost) {
        return null;
      }
    }
  } catch {
    // Malformed origin header
  }

  return NextResponse.json(
    { error: 'Cross-origin request blocked.', code: 'CSRF_ORIGIN_MISMATCH' },
    { status: 403 }
  );
}
