import { NextRequest, NextResponse } from 'next/server';
import {
  attachSessionCookie,
  createSessionToken,
  hashPassword,
  requireAuthApi,
  verifyPassword,
  type AppSession,
} from '@/lib/auth';
import { recordAuditLog } from '@/lib/audit';
import { verifySameOrigin } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/db';
import { logError } from '@/lib/error-logger';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { updateAccountSchema } from '@/lib/validation';
import { User } from '@/models/User';

export async function PATCH(request: NextRequest) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`api:account:update:${ip}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireAuthApi();
  if (auth.errorResponse) return auth.errorResponse;

  if (auth.session.userId === 'admin') {
    return NextResponse.json(
      { error: 'Environment admin profile is managed via server configuration.' },
      { status: 400 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = updateAccountSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid account update.' },
      { status: 400 }
    );
  }

  try {
    await connectToDatabase();
    const user = await User.findById(auth.session.userId).select('+passwordHash').exec();
    if (!user) {
      return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
    }

    let passwordChanged = false;
    if (parsed.data.newPassword) {
      if (!parsed.data.currentPassword) {
        return NextResponse.json(
          { error: 'Current password is required to set a new password.' },
          { status: 400 }
        );
      }
      const valid = await verifyPassword(parsed.data.currentPassword, user.passwordHash);
      if (!valid) {
        return NextResponse.json(
          { error: 'Current password is incorrect.' },
          { status: 401 }
        );
      }
      user.passwordHash = await hashPassword(parsed.data.newPassword);
      user.tokenVersion += 1;
      passwordChanged = true;
    }

    if (parsed.data.name !== undefined) {
      user.name = parsed.data.name;
    }

    await user.save();

    const updatedSession: AppSession = {
      userId: String(user._id),
      ownerId: String(user._id),
      username: user.name,
      email: user.email,
      role: user.role,
      planId: user.planId,
      tokenVersion: user.tokenVersion,
      emailVerified: user.emailVerified,
    };

    const token = await createSessionToken(updatedSession);
    await recordAuditLog({
      actorId: String(user._id),
      actorRole: user.role,
      action: passwordChanged ? 'user.password_changed' : 'user.profile_updated',
      targetType: 'user',
      targetId: String(user._id),
      ip,
    });

    const response = NextResponse.json({ user: updatedSession });
    attachSessionCookie(response, token);
    return response;
  } catch (err) {
    logError({
      environment: 'server',
      location: 'PATCH /api/account',
      error: err,
    });
    return NextResponse.json(
      { error: 'Unable to update account settings.' },
      { status: 503 }
    );
  }
}
