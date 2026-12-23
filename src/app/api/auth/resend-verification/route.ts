import { NextRequest, NextResponse } from 'next/server';
import {
  generateOpaqueToken,
  hashOpaqueToken,
  requireAuthApi,
} from '@/lib/auth';
import { verifySameOrigin } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/db';
import { getEmailProvider } from '@/lib/email';
import { getCanonicalAppUrl } from '@/lib/env';
import { logError } from '@/lib/error-logger';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { User } from '@/models/User';
import { VerificationToken } from '@/models/VerificationToken';

const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000;

export async function POST(request: NextRequest) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`auth:resend-verify:${ip}`, 5, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  }

  const auth = await requireAuthApi();
  if (auth.errorResponse) return auth.errorResponse;

  if (auth.session.userId === 'admin') {
    return NextResponse.json({ sent: false, reason: 'Admin account does not require email verification.' });
  }

  try {
    await connectToDatabase();
    const user = await User.findById(auth.session.userId).exec();
    if (!user) {
      return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
    }
    if (user.emailVerified) {
      return NextResponse.json({ alreadyVerified: true });
    }

    await VerificationToken.updateMany(
      { userId: user._id, type: 'email_verify', usedAt: null },
      { $set: { usedAt: new Date() } }
    ).exec();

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
    const result = await getEmailProvider().sendVerificationEmail({
      to: user.email,
      name: user.name,
      verificationUrl,
    });

    return NextResponse.json({
      sent: result.sent,
      provider: result.provider,
    });
  } catch (err) {
    logError({
      environment: 'server',
      location: 'POST /api/auth/resend-verification',
      error: err,
    });
    return NextResponse.json(
      { error: 'Unable to send verification email right now.' },
      { status: 503 }
    );
  }
}
