import { NextRequest, NextResponse } from 'next/server';
import {
  attachSessionCookie,
  createSessionToken,
  verifyPassword,
  type AppSession,
} from '@/lib/auth';
import { recordAuditLog } from '@/lib/audit';
import { verifySameOrigin } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/db';
import { logError } from '@/lib/error-logger';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { customerLoginSchema } from '@/lib/validation';
import { User } from '@/models/User';

export async function POST(request: NextRequest) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`auth:signin:${ip}`, 10, 60_000);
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

  const parsed = customerLoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid credentials format.' },
      { status: 400 }
    );
  }

  try {
    await connectToDatabase();
    const user = await User.findOne({ email: parsed.data.email })
      .select('+passwordHash')
      .exec();

    if (!user) {
      return NextResponse.json(
        { error: 'Invalid email or password.' },
        { status: 401 }
      );
    }

    if (user.status === 'suspended') {
      return NextResponse.json(
        { error: 'This account has been suspended. Please contact support.' },
        { status: 403 }
      );
    }

    const valid = await verifyPassword(parsed.data.password, user.passwordHash);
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
      emailVerified: user.emailVerified,
    };

    const token = await createSessionToken(session);
    await recordAuditLog({
      actorId: String(user._id),
      actorRole: user.role,
      action: 'user.login',
      targetType: 'session',
      targetId: String(user._id),
      ip,
    });

    const response = NextResponse.json({ authenticated: true, user: session });
    attachSessionCookie(response, token);
    return response;
  } catch (err) {
    logError({
      environment: 'server',
      location: 'POST /api/auth/signin',
      error: err,
    });
    return NextResponse.json(
      { error: 'Unable to sign in right now. Please try again.' },
      { status: 503 }
    );
  }
}
