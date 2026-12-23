import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectToDatabase } from '@/lib/db';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { LogoAsset } from '@/models/LogoAsset';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`api:assets:logo:${ip}`, 120, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }
  const { id } = await context.params;
  if (!mongoose.isValidObjectId(id)) {
    return new NextResponse('Not Found', { status: 404 });
  }

  try {
    await connectToDatabase();
    const asset = await LogoAsset.findById(id).lean().exec();
    if (!asset) {
      return new NextResponse('Not Found', { status: 404 });
    }

    const body = Buffer.isBuffer(asset.data)
      ? asset.data
      : Buffer.from(asset.data as unknown as Uint8Array);

    return new NextResponse(new Uint8Array(body), {
      status: 200,
      headers: {
        'Content-Type': asset.mimeType,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
  } catch {
    return new NextResponse('Unavailable', { status: 503 });
  }
}
