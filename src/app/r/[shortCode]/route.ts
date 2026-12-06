import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/db';
import { resolveAndTrackRedirect } from '@/lib/qr-service';
import { isSafeDestinationUrl, shortCodeSchema } from '@/lib/validation';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { logError } from '@/lib/error-logger';

function renderStatusHtml(title: string, heading: string, message: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title} — Qrazora</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #090A0C; color: #F3F0ED; font-family: system-ui, -apple-system, sans-serif; padding: 24px; }
    .card { max-width: 440px; width: 100%; background: #151619; border: 1px solid rgba(232,121,69,0.35); border-radius: 16px; padding: 32px; box-shadow: 0 0 32px rgba(232,121,69,0.12); text-align: center; }
    .badge { display: inline-block; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #E87945; border: 1px solid rgba(232,121,69,0.4); border-radius: 999px; padding: 4px 12px; margin-bottom: 16px; }
    h1 { margin: 0 0 12px; font-size: 22px; font-weight: 600; }
    p { margin: 0; color: rgba(243,240,237,0.72); font-size: 14px; line-height: 1.6; }
  </style>
</head>
<body>
  <main class="card">
    <div class="badge">Qrazora Dynamic QR</div>
    <h1>${heading}</h1>
    <p>${message}</p>
  </main>
</body>
</html>`;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ shortCode: string }> }
) {
  const ip = getClientIp(request.headers);
  const rate = checkRateLimit(`redirect:${ip}`, 120, 60_000);
  if (!rate.allowed) {
    return new NextResponse(
      renderStatusHtml('Too Many Requests', 'Slow Down', 'Too many scan requests. Please try again shortly.'),
      {
        status: 429,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      }
    );
  }

  const { shortCode } = await context.params;
  const parsedCode = shortCodeSchema.safeParse(shortCode);
  if (!parsedCode.success) {
    return new NextResponse(
      renderStatusHtml('Invalid QR', 'Invalid QR Code', 'This Qrazora link is malformed or invalid.'),
      {
        status: 404,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      }
    );
  }

  try {
    await connectToDatabase();
    const resolution = await resolveAndTrackRedirect(parsedCode.data, {
      userAgent: request.headers.get('user-agent') ?? '',
      referer: request.headers.get('referer') ?? '',
      ip,
    });

    if (resolution.status === 'not_found') {
      return new NextResponse(
        renderStatusHtml('Not Found', 'QR Code Not Found', 'This dynamic QR code does not exist or has been removed.'),
        {
          status: 404,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        }
      );
    }

    if (resolution.status === 'paused') {
      return new NextResponse(
        renderStatusHtml('Paused', 'QR Code Temporarily Paused', 'The owner has temporarily paused this QR code. Please check back later.'),
        {
          status: 503,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        }
      );
    }

    if (!isSafeDestinationUrl(resolution.destinationUrl)) {
      return new NextResponse(
        renderStatusHtml('Blocked', 'Unsafe Destination Blocked', 'The destination URL failed security validation.'),
        {
          status: 400,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        }
      );
    }

    return NextResponse.redirect(resolution.destinationUrl, {
      status: 302,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        Pragma: 'no-cache',
        Expires: '0',
      },
    });
  } catch (err) {
    logError({
      environment: 'server',
      location: 'GET /r/[shortCode]',
      error: err,
    });
    return new NextResponse(
      renderStatusHtml('Unavailable', 'Service Temporarily Unavailable', 'Unable to resolve this QR code right now. Please try again in a moment.'),
      {
        status: 503,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      }
    );
  }
}
