import { NextRequest, NextResponse } from 'next/server';
import { requireVerifiedAuthApi } from '@/lib/auth';
import { verifySameOrigin } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/db';
import { createFolder, listFolders } from '@/lib/folder-service';
import { createFolderSchema } from '@/lib/validation';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { logError } from '@/lib/error-logger';

export async function GET(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`api:folders:list:${ip}`, 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireVerifiedAuthApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    await connectToDatabase();
    const items = await listFolders(auth.session.ownerId);
    return NextResponse.json({ items });
  } catch (err) {
    logError({
      environment: 'server',
      location: 'GET /api/folders',
      error: err,
    });
    return NextResponse.json(
      { error: 'Unable to load folders.' },
      { status: 503 }
    );
  }
}

export async function POST(request: NextRequest) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`api:folders:create:${ip}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireVerifiedAuthApi();
  if (auth.errorResponse) return auth.errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = createFolderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid folder data.' },
      { status: 400 }
    );
  }

  try {
    await connectToDatabase();
    const item = await createFolder(auth.session.ownerId, parsed.data);
    return NextResponse.json({ item }, { status: 201 });
  } catch (err: unknown) {
    const isDuplicate =
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: number }).code === 11000;
    if (isDuplicate) {
      return NextResponse.json(
        { error: 'A folder with this name already exists.' },
        { status: 409 }
      );
    }

    logError({
      environment: 'server',
      location: 'POST /api/folders',
      error: err,
    });
    return NextResponse.json(
      { error: 'Unable to create folder.' },
      { status: 503 }
    );
  }
}
