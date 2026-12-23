import { NextRequest, NextResponse } from 'next/server';
import { requireVerifiedAuthApi } from '@/lib/auth';
import { verifySameOrigin } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/db';
import { deleteFolder, updateFolder } from '@/lib/folder-service';
import { updateFolderSchema } from '@/lib/validation';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { logError } from '@/lib/error-logger';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`api:folders:update:${ip}`, 40, 60_000);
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

  const parsed = updateFolderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid folder update.' },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  try {
    await connectToDatabase();
    const item = await updateFolder(id, auth.session.ownerId, parsed.data);
    if (!item) {
      return NextResponse.json({ error: 'Folder not found.' }, { status: 404 });
    }
    return NextResponse.json({ item });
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
      location: 'PATCH /api/folders/[id]',
      error: err,
    });
    return NextResponse.json(
      { error: 'Unable to update folder.' },
      { status: 503 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`api:folders:delete:${ip}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireVerifiedAuthApi();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  try {
    await connectToDatabase();
    const deleted = await deleteFolder(id, auth.session.ownerId);
    if (!deleted) {
      return NextResponse.json({ error: 'Folder not found.' }, { status: 404 });
    }
    return NextResponse.json({ deleted: true });
  } catch (err) {
    logError({
      environment: 'server',
      location: 'DELETE /api/folders/[id]',
      error: err,
    });
    return NextResponse.json(
      { error: 'Unable to delete folder.' },
      { status: 503 }
    );
  }
}
