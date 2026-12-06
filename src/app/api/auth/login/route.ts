import { NextRequest, NextResponse } from 'next/server';
import {
  attachSessionCookie,
  createSessionToken,
  verifyAdminCredentials,
} from '@/lib/auth';
import { loginSchema } from '@/lib/validation';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { logError } from '@/lib/error-logger';

export async function POST(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const rate = checkRateLimit(`login:${ip}`, 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many login attempts. Please wait a minute and try again.' },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid credentials format.' },
      { status: 400 }
    );
  }

  try {
    const valid = verifyAdminCredentials(parsed.data.username, parsed.data.password);
    if (!valid) {
      return NextResponse.json(
        { error: 'Invalid username or password.' },
        { status: 401 }
      );
    }

    const session = { username: parsed.data.username, ownerId: 'admin' };
    const token = await createSessionToken(session);
    const response = NextResponse.json({ authenticated: true, user: session });
    attachSessionCookie(response, token);
    return response;
  } catch (err) {
    logError({
      environment: 'server',
      location: 'POST /api/auth/login',
      error: err,
    });
    return NextResponse.json(
      { error: 'Authentication service is not configured.' },
      { status: 500 }
    );
  }
}
