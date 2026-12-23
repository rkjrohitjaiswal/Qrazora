import { NextRequest, NextResponse } from 'next/server';
import { generateOpaqueToken, hashOpaqueToken } from '@/lib/auth';
import { recordAuditLog } from '@/lib/audit';
import { verifySameOrigin } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/db';
import { getEmailProvider } from '@/lib/email';
import { getCanonicalAppUrl } from '@/lib/env';
import { logError } from '@/lib/error-logger';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { forgotPasswordSchema } from '@/lib/validation';
import { User } from '@/models/User';
import { VerificationToken } from '@/models/VerificationToken';

const RESET_TTL_MS = 60 * 60 * 1000; // 1 hour

export async function POST(request: NextRequest) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`auth:forgot:${ip}`, 5, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a minute and try again.' },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = forgotPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid email address.' },
      { status: 400 }
    );
  }

  try {
    await connectToDatabase();
    const user = await User.findOne({ email: parsed.data.email }).exec();

    if (user && user.status !== 'suspended') {
      await VerificationToken.updateMany(
        { userId: user._id, type: 'password_reset', usedAt: null },
        { $set: { usedAt: new Date() } }
      ).exec();

      const rawToken = generateOpaqueToken();
      await VerificationToken.create({
        userId: user._id,
        email: user.email,
        tokenHash: hashOpaqueToken(rawToken),
        type: 'password_reset',
        expiresAt: new Date(Date.now() + RESET_TTL_MS),
      });

      const baseUrl = getCanonicalAppUrl() || request.nextUrl.origin;
      const resetUrl = `${baseUrl.replace(/\/+$/, '')}/reset-password?token=${rawToken}`;
      const emailResult = await getEmailProvider().sendPasswordResetEmail({
        to: user.email,
        name: user.name,
        resetUrl,
      });

      await recordAuditLog({
        actorId: String(user._id),
        actorRole: user.role,
        action: 'user.password_reset_requested',
        targetType: 'user',
        targetId: String(user._id),
        metadata: { emailSent: emailResult.sent },
        ip,
      });
    }

    // Always return generic success to prevent email enumeration
    return NextResponse.json({
      submitted: true,
      message: 'If an account exists with that email, a password reset link has been sent.',
    });
  } catch (err) {
    logError({
      environment: 'server',
      location: 'POST /api/auth/forgot-password',
      error: err,
    });
    return NextResponse.json(
      { error: 'Unable to process password reset request right now.' },
      { status: 503 }
    );
  }
}
