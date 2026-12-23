import { NextRequest, NextResponse } from 'next/server';
import { hashOpaqueToken, hashPassword } from '@/lib/auth';
import { recordAuditLog } from '@/lib/audit';
import { verifySameOrigin } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/db';
import { logError } from '@/lib/error-logger';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { resetPasswordSchema } from '@/lib/validation';
import { User } from '@/models/User';
import { VerificationToken } from '@/models/VerificationToken';

export async function POST(request: NextRequest) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`auth:reset:${ip}`, 10, 60_000);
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

  const parsed = resetPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid reset payload.' },
      { status: 400 }
    );
  }

  try {
    await connectToDatabase();
    const tokenHash = hashOpaqueToken(parsed.data.token);
    const record = await VerificationToken.findOneAndUpdate(
      {
        tokenHash,
        type: 'password_reset',
        usedAt: null,
        expiresAt: { $gt: new Date() },
      },
      { $set: { usedAt: new Date() } },
      { returnDocument: 'after' }
    ).exec();

    if (!record) {
      return NextResponse.json(
        { error: 'Password reset link is invalid or has expired.' },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(parsed.data.password);
    await User.updateOne(
      { _id: record.userId },
      {
        $set: { passwordHash },
        $inc: { tokenVersion: 1 }, // Revoke all active sessions on password reset
      }
    ).exec();

    await recordAuditLog({
      actorId: String(record.userId),
      actorRole: 'user',
      action: 'user.password_reset',
      targetType: 'user',
      targetId: String(record.userId),
      ip,
    });

    return NextResponse.json({ reset: true });
  } catch (err) {
    logError({
      environment: 'server',
      location: 'POST /api/auth/reset-password',
      error: err,
    });
    return NextResponse.json(
      { error: 'Unable to reset password right now.' },
      { status: 503 }
    );
  }
}
