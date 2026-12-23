import { NextRequest, NextResponse } from 'next/server';
import {
  clearSessionCookie,
  getAppSession,
} from '@/lib/auth';
import { recordAuditLog } from '@/lib/audit';
import { verifySameOrigin } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/db';
import { getClientIp } from '@/lib/rate-limit';
import { User } from '@/models/User';

export async function POST(request: NextRequest) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  let revokeAll = false;
  try {
    const body = (await request.json()) as { allDevices?: boolean } | null;
    revokeAll = Boolean(body?.allDevices);
  } catch {
    // Empty body is valid for standard logout
  }

  const session = await getAppSession({ verifyDb: false });
  if (session && session.userId !== 'admin') {
    try {
      await connectToDatabase();
      if (revokeAll) {
        await User.updateOne(
          { _id: session.userId },
          { $inc: { tokenVersion: 1 } }
        ).exec();
      }
      await recordAuditLog({
        actorId: session.userId,
        actorRole: session.role,
        action: revokeAll ? 'user.logout_all' : 'user.logout',
        targetType: 'session',
        targetId: session.userId,
        ip: getClientIp(request.headers),
      });
    } catch {
      // Never block cookie clearing on logout
    }
  }

  const response = NextResponse.json({ authenticated: false });
  clearSessionCookie(response);
  return response;
}
