import { NextRequest, NextResponse } from 'next/server';
import { hashOpaqueToken } from '@/lib/auth';
import { recordAuditLog } from '@/lib/audit';
import { verifySameOrigin } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/db';
import { logError } from '@/lib/error-logger';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { verifyEmailSchema } from '@/lib/validation';
import { User } from '@/models/User';
import { VerificationToken } from '@/models/VerificationToken';

export async function POST(request: NextRequest) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`auth:verify-email:${ip}`, 15, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = verifyEmailSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid verification token.' },
      { status: 400 }
    );
  }

  try {
    await connectToDatabase();
    const tokenHash = hashOpaqueToken(parsed.data.token);
    const record = await VerificationToken.findOneAndUpdate(
      {
        tokenHash,
        type: 'email_verify',
        usedAt: null,
        expiresAt: { $gt: new Date() },
      },
      { $set: { usedAt: new Date() } },
      { returnDocument: 'after' }
    ).exec();

    if (!record) {
      return NextResponse.json(
        { error: 'Verification link is invalid or has expired.' },
        { status: 400 }
      );
    }

    await User.updateOne(
      { _id: record.userId },
      { $set: { emailVerified: true, emailVerifiedAt: new Date() } }
    ).exec();

    await recordAuditLog({
      actorId: String(record.userId),
      actorRole: 'user',
      action: 'user.email_verified',
      targetType: 'user',
      targetId: String(record.userId),
      ip,
    });

    return NextResponse.json({ verified: true });
  } catch (err) {
    logError({
      environment: 'server',
      location: 'POST /api/auth/verify-email',
      error: err,
    });
    return NextResponse.json(
      { error: 'Unable to verify email right now.' },
      { status: 503 }
    );
  }
}
