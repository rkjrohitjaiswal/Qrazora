import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import { verifySameOrigin } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/db';
import { logError } from '@/lib/error-logger';
import { getPlatformSettings, updatePlatformSettings } from '@/lib/platform-settings';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { platformSettingsSchema } from '@/lib/validation';

export async function GET(request: NextRequest) {
  const ip = getClientIp(request.headers);
  if (!(await checkDistributedRateLimit(`api:admin:settings:get:${ip}`, 60, 60_000)).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireAdminApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    await connectToDatabase();
    const settings = await getPlatformSettings();
    return NextResponse.json({ settings });
  } catch (err) {
    logError({ environment: 'server', location: 'GET /api/admin/settings', error: err });
    return NextResponse.json({ error: 'Unable to load settings.' }, { status: 503 });
  }
}

export async function PATCH(request: NextRequest) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  if (!(await checkDistributedRateLimit(`api:admin:settings:patch:${ip}`, 20, 60_000)).allowed) {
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

  const parsed = platformSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid platform settings.' },
      { status: 400 }
    );
  }

  try {
    await connectToDatabase();
    const settings = await updatePlatformSettings(
      auth.session.userId,
      parsed.data,
      ip
    );
    return NextResponse.json({ settings });
  } catch (err) {
    logError({ environment: 'server', location: 'PATCH /api/admin/settings', error: err });
    return NextResponse.json({ error: 'Unable to update settings.' }, { status: 503 });
  }
}
