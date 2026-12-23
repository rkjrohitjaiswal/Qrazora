import { NextRequest, NextResponse } from 'next/server';
import {
  attachSessionCookie,
  createSessionToken,
  generateOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  type AppSession,
} from '@/lib/auth';
import { recordAuditLog } from '@/lib/audit';
import { verifySameOrigin } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/db';
import { getEmailProvider } from '@/lib/email';
import { getCanonicalAppUrl } from '@/lib/env';
import { logError } from '@/lib/error-logger';
import { getPlatformSettings } from '@/lib/platform-settings';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { signupSchema } from '@/lib/validation';
import { User } from '@/models/User';
import { VerificationToken } from '@/models/VerificationToken';

const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export async function POST(request: NextRequest) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`auth:register:${ip}`, 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many signup attempts. Please wait a minute and try again.' },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = signupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid signup data.' },
      { status: 400 }
    );
  }

  try {
    await connectToDatabase();

    const settings = await getPlatformSettings();
    if (!settings.registrationEnabled) {
      return NextResponse.json(
        {
          error: 'New user registrations are temporarily disabled.',
          code: 'REGISTRATION_DISABLED',
        },
        { status: 403 }
      );
    }

    const existing = await User.findOne({ email: parsed.data.email }).select('_id').lean().exec();
    if (existing) {
      return NextResponse.json(
        { error: 'An account with this email already exists.' },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const user = await User.create({
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash,
      role: 'user',
      status: 'active',
      emailVerified: false,
      planId: 'free',
      tokenVersion: 0,
      lastLoginAt: new Date(),
    });

    const rawToken = generateOpaqueToken();
    await VerificationToken.create({
      userId: user._id,
      email: user.email,
      tokenHash: hashOpaqueToken(rawToken),
      type: 'email_verify',
      expiresAt: new Date(Date.now() + EMAIL_VERIFY_TTL_MS),
    });

    const baseUrl = getCanonicalAppUrl() || request.nextUrl.origin;
    const verificationUrl = `${baseUrl.replace(/\/+$/, '')}/verify-email?token=${rawToken}`;
    const emailDelivery = await getEmailProvider().sendVerificationEmail({
      to: user.email,
      name: user.name,
      verificationUrl,
    });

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

    const jwt = await createSessionToken(session);
    await recordAuditLog({
      actorId: String(user._id),
      actorRole: 'user',
      action: 'user.signup',
      targetType: 'user',
      targetId: String(user._id),
      metadata: { emailSent: emailDelivery.sent },
      ip,
    });

    const response = NextResponse.json(
      {
        authenticated: true,
        user: session,
        emailDelivery: { sent: emailDelivery.sent, provider: emailDelivery.provider },
      },
      { status: 201 }
    );
    attachSessionCookie(response, jwt);
    return response;
  } catch (err: unknown) {
    const isDuplicate =
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: number }).code === 11000;
    if (isDuplicate) {
      return NextResponse.json(
        { error: 'An account with this email already exists.' },
        { status: 409 }
      );
    }

    logError({
      environment: 'server',
      location: 'POST /api/auth/register',
      error: err,
    });
    return NextResponse.json(
      { error: 'Unable to create account right now.' },
      { status: 503 }
    );
  }
}
