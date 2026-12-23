import { NextRequest, NextResponse } from 'next/server';
import {
  attachSessionCookie,
  createSessionToken,
  verifyAdminCredentials,
  verifyPassword,
  type AppSession,
} from '@/lib/auth';
import { recordAuditLog } from '@/lib/audit';
import { verifySameOrigin } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/db';
import { logError } from '@/lib/error-logger';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { User } from '@/models/User';

export async function POST(request: NextRequest) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`login:${ip}`, 10, 60_000);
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

  const raw = (body ?? {}) as Record<string, unknown>;
  const rawIdentifier =
    typeof raw.email === 'string'
      ? raw.email.trim()
      : typeof raw.username === 'string'
        ? raw.username.trim()
        : '';
  const password = typeof raw.password === 'string' ? raw.password : '';

  if (!rawIdentifier || !password || rawIdentifier.length > 254 || password.length > 200) {
    return NextResponse.json(
      { error: 'Email and password are required.' },
      { status: 400 }
    );
  }

  try {
    // Primary path: database administrator login via email + password
    if (rawIdentifier.includes('@')) {
      const normalizedEmail = rawIdentifier.toLowerCase();
      await connectToDatabase();
      const user = await User.findOne({ email: normalizedEmail })
        .select('+passwordHash')
        .exec();

      if (!user || user.role !== 'admin') {
        return NextResponse.json(
          { error: 'Invalid email or password.' },
          { status: 401 }
        );
      }

      if (user.status === 'suspended') {
        return NextResponse.json(
          { error: 'This administrator account has been suspended.' },
          { status: 403 }
        );
      }

      const valid = await verifyPassword(password, user.passwordHash);
      if (!valid) {
        return NextResponse.json(
          { error: 'Invalid email or password.' },
          { status: 401 }
        );
      }

      user.lastLoginAt = new Date();
      await user.save();

      const session: AppSession = {
        userId: String(user._id),
        ownerId: String(user._id),
        username: user.name,
        email: user.email,
        role: user.role,
        planId: user.planId,
        tokenVersion: user.tokenVersion,
        emailVerified: true,
      };

      const token = await createSessionToken(session);
      await recordAuditLog({
        actorId: String(user._id),
        actorRole: 'admin',
        action: 'admin.login',
        targetType: 'session',
        targetId: String(user._id),
        ip,
      });

      const response = NextResponse.json({ authenticated: true, user: session });
      attachSessionCookie(response, token);
      return response;
    }

    // Backward-compatible legacy environment admin migration path
    if (process.env.ADMIN_LEGACY_LOGIN_ENABLED === 'false') {
      return NextResponse.json(
        { error: 'Please sign in with your administrator email address.' },
        { status: 401 }
      );
    }

    const valid = verifyAdminCredentials(rawIdentifier, password);
    if (!valid) {
      return NextResponse.json(
        { error: 'Invalid email or password.' },
        { status: 401 }
      );
    }

    const session = { username: rawIdentifier, ownerId: 'admin' };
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
