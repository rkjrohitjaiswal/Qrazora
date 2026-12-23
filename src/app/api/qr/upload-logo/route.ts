import { NextRequest, NextResponse } from 'next/server';
import { requireVerifiedAuthApi } from '@/lib/auth';
import { verifySameOrigin } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/db';
import { logError } from '@/lib/error-logger';
import { getPlatformSettingsSafe } from '@/lib/platform-settings';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { validateAndSanitizeLogo } from '@/lib/svg-sanitizer';
import { LogoAsset } from '@/models/LogoAsset';

export async function POST(request: NextRequest) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`api:qr:upload-logo:${ip}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireVerifiedAuthApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const formData = await request.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Logo file is required.' }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const rawBuffer = Buffer.from(arrayBuffer);
    await connectToDatabase();
    const settings = await getPlatformSettingsSafe();
    const validated = validateAndSanitizeLogo(
      rawBuffer,
      file.type,
      settings.maxLogoSizeKb * 1024
    );

    const asset = await LogoAsset.create({
      ownerId: auth.session.ownerId,
      mimeType: validated.mimeType,
      data: validated.buffer,
      sizeBytes: validated.buffer.length,
    });

    return NextResponse.json(
      {
        logoUrl: `/api/assets/logo/${String(asset._id)}`,
        mimeType: validated.mimeType,
        sizeBytes: validated.buffer.length,
      },
      { status: 201 }
    );
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Logo') ||
        err.message.includes('Invalid') ||
        err.message.includes('SVG') ||
        err.message.includes('Unsupported'))
    ) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }

    logError({
      environment: 'server',
      location: 'POST /api/qr/upload-logo',
      error: err,
    });
    return NextResponse.json(
      { error: 'Unable to upload logo right now.' },
      { status: 503 }
    );
  }
}
