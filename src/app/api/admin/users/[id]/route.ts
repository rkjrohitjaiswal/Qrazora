import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import { getAdminUserDetail, updateAdminUser } from '@/lib/admin-service';
import { verifySameOrigin } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/db';
import { logError } from '@/lib/error-logger';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { adminUserUpdateSchema } from '@/lib/validation';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ip = getClientIp(request.headers);
  if (!(await checkDistributedRateLimit(`api:admin:user:get:${ip}`, 60, 60_000)).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireAdminApi();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  try {
    await connectToDatabase();
    const detail = await getAdminUserDetail(id);
    if (!detail) {
      return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    }
    return NextResponse.json(detail);
  } catch (err) {
    logError({ environment: 'server', location: 'GET /api/admin/users/[id]', error: err });
    return NextResponse.json({ error: 'Unable to load user details.' }, { status: 503 });
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  if (!(await checkDistributedRateLimit(`api:admin:user:patch:${ip}`, 30, 60_000)).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireAdminApi();
  if (auth.errorResponse) return auth.errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = adminUserUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid update payload.' },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  try {
    await connectToDatabase();
    const user = await updateAdminUser(
      auth.session.userId,
      id,
      parsed.data,
      ip
    );
    return NextResponse.json({ user });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'NOT_FOUND') {
        return NextResponse.json({ error: 'User not found.' }, { status: 404 });
      }
      if (err.message.startsWith('SELF_PROTECTION:')) {
        return NextResponse.json(
          {
            error: err.message.slice('SELF_PROTECTION:'.length),
            code: 'ADMIN_SELF_PROTECTION',
          },
          { status: 400 }
        );
      }
    }
    logError({ environment: 'server', location: 'PATCH /api/admin/users/[id]', error: err });
    return NextResponse.json({ error: 'Unable to update user.' }, { status: 503 });
  }
}
